import "reflect-metadata";
import { AsyncResource } from "node:async_hooks";
import type { Server } from "node:http";
import {
  type Action,
  CheckEdgeResultAction,
  createWebSocketConnection,
  Disposable,
  GLSPClientProxy,
  type GLSPServerInitializer,
  type InitializeClientSessionParameters,
  JsonrpcGLSPClient,
  MessageAction,
  RequestCheckEdgeAction,
} from "@eclipse-glsp/protocol";
import {
  type ActionHandler,
  type ActionHandlerConstructor,
  type ClientSession,
  ClientSessionManager,
  type Command,
  ComputedBoundsActionHandler,
  DefaultClientSessionFactory,
  DefaultCommandStack,
  DiagramModule,
  type InstanceMultiBinding,
  LogLevel,
  ModelSubmissionHandler,
  type MultiBinding,
  type OperationHandlerConstructor,
  RequestCheckEdgeActionHandler,
  ServerModule,
  UndoRedoActionHandler,
} from "@eclipse-glsp/server";
import {
  createAppModule,
  JsonRpcGLSPServerLauncher,
  wrapWebSocket,
} from "@eclipse-glsp/server/node.js";
import { Container, ContainerModule, inject, injectable } from "inversify";
import { WebSocketServer } from "ws";
import { DomainError, type ModelSnapshot, type PlatformService } from "../contracts.js";
import { logServerError, logServerMessage } from "../server/errors.js";
import { validateServerRequest } from "../server/network.js";
import { isOlderSnapshot, snapshotPublicationKey } from "../snapshot-order.js";
import { glspLoggingModule } from "./logging.js";
import {
  DiagramGraphFactory,
  DiagramState,
  DiagramStorage,
  PLATFORM,
  ProfileConfiguration,
  ProfilePalette,
} from "./model.js";
import {
  BoundsHandler,
  CompoundHandler,
  CreateEdgeHandler,
  CreateNodeHandler,
  DeleteHandler,
  LabelHandler,
  PlatformOperationHandlerRegistry,
  ReconnectHandler,
  RoutingHandler,
} from "./operations.js";
import { IncrementalModelSubmission } from "./submission.js";
import { DIAGRAM_TYPE, edgeType, externalUpdateKind } from "./wire.js";

const externalSnapshot = Symbol("ExternalSnapshot");
type SnapshotAction = Action & { [externalSnapshot]?: ModelSnapshot };

@injectable()
class UpdateSnapshotHandler implements ActionHandler {
  readonly actionKinds = [externalUpdateKind];
  @inject(DiagramState) private state!: DiagramState;
  @inject(ModelSubmissionHandler) private submission!: ModelSubmissionHandler;

  execute(action: SnapshotAction) {
    const next = action[externalSnapshot];
    const previous = this.state.snapshot;
    if (
      !next ||
      !previous ||
      next.document.id !== previous.document.id ||
      isOlderSnapshot(next, previous)
    )
      return [];
    this.state.snapshot = next;
    if (snapshotPublicationKey(next) === snapshotPublicationKey(previous)) return [];
    return this.submission.submitModel();
  }
}

@injectable()
class RelationshipCheckHandler implements ActionHandler {
  readonly actionKinds = [RequestCheckEdgeAction.KIND];
  @inject(DiagramState) private state!: DiagramState;
  @inject(PLATFORM) private service!: PlatformService;

  async execute(action: RequestCheckEdgeAction): Promise<Action[]> {
    const { sourceElementId, targetElementId } = action;
    const result = (isValid: boolean) =>
      CheckEdgeResultAction.create({
        edgeType: action.edgeType,
        sourceElementId,
        targetElementId,
        isValid,
      });
    const snapshot = this.state.snapshot;
    const type = this.state.activeEdgeTypes.find((spec) => edgeType(spec.id) === action.edgeType);
    const source = this.state.endpoint(sourceElementId);
    if (!snapshot || !type || !source || !type.sources.includes(source.entity.type))
      return [result(false)];
    if (
      source.port?.direction === "in" ||
      (source.port?.edgeTypes && !source.port.edgeTypes.includes(type.id))
    ) {
      return [result(false)];
    }
    if (!targetElementId) return [result(true)];

    const target = this.state.endpoint(targetElementId);
    if (!target) return [result(false)];
    try {
      const check = await this.service.checkRelationship(
        snapshot.document.id,
        type.id,
        source.entity.id,
        target.entity.id,
        { sourcePortId: source.port?.id, targetPortId: target.port?.id },
      );
      if (check.allowed) return [result(true)];
      const reason =
        check.reason ?? "This relationship is not allowed between the selected endpoints.";
      return [result(false), MessageAction.create(reason, { severity: "WARNING" })];
    } catch (error) {
      logServerError(error, `GLSP relationship check for ${snapshot.document.id}`);
      return [result(false)];
    }
  }
}

@injectable()
class PersistedCommandStack extends DefaultCommandStack {
  override async execute(command: Command): Promise<void> {
    await super.execute(command);
    this.flush();
  }
}

class PlatformDiagramModule extends DiagramModule {
  readonly diagramType = DIAGRAM_TYPE;
  protected override bindSourceModelStorage() {
    return DiagramStorage;
  }
  protected override bindModelState() {
    return { service: DiagramState };
  }
  protected override bindDiagramConfiguration() {
    return ProfileConfiguration;
  }
  protected override bindGModelFactory() {
    return DiagramGraphFactory;
  }
  protected override bindModelSubmissionHandler() {
    return IncrementalModelSubmission;
  }
  protected override bindToolPaletteItemProvider() {
    return ProfilePalette;
  }
  protected override bindCommandStack() {
    return PersistedCommandStack;
  }
  protected override bindOperationHandlerRegistry() {
    return PlatformOperationHandlerRegistry;
  }
  protected override configureOperationHandlers(
    binding: InstanceMultiBinding<OperationHandlerConstructor>,
  ): void {
    for (const handler of [
      CreateNodeHandler,
      CreateEdgeHandler,
      ReconnectHandler,
      BoundsHandler,
      RoutingHandler,
      LabelHandler,
      DeleteHandler,
      CompoundHandler,
    ]) {
      binding.add(handler);
    }
  }
  protected override configureActionHandlers(
    binding: InstanceMultiBinding<ActionHandlerConstructor>,
  ): void {
    super.configureActionHandlers(binding);
    binding.remove(ComputedBoundsActionHandler);
    binding.remove(UndoRedoActionHandler);
    binding.add(UpdateSnapshotHandler);
    binding.rebind(RequestCheckEdgeActionHandler, RelationshipCheckHandler);
  }
}

@injectable()
class PlatformSessionFactory extends DefaultClientSessionFactory {
  override create(params: InitializeClientSessionParameters): ClientSession {
    const required = [
      "status",
      "startProgress",
      "updateProgress",
      "endProgress",
      "message",
      "setModel",
      "updateModel",
      "setDirtyState",
      "setTypeHints",
      "checkEdgeTargetResult",
      "setContextActions",
    ];
    const declared = Array.isArray(params.clientActionKinds) ? params.clientActionKinds : [];
    return super.create({ ...params, clientActionKinds: [...new Set([...declared, ...required])] });
  }
}

class PlatformServerModule extends ServerModule {
  constructor(private readonly sessions: Set<ClientSession>) {
    super();
  }

  protected override bindClientSessionFactory() {
    return PlatformSessionFactory;
  }

  protected override configureGLSPServerInitializers(
    binding: MultiBinding<GLSPServerInitializer>,
  ): void {
    super.configureGLSPServerInitializers(binding);
    binding.add({
      dynamicValue: (ctx) => {
        const manager = ctx.container.get<ClientSessionManager>(ClientSessionManager);
        return {
          initializeServer: (_server, _params, result) => {
            manager.addListener({
              sessionCreated: (session) => {
                this.sessions.add(session);
              },
              sessionDisposed: (session) => {
                this.sessions.delete(session);
              },
            });
            return result;
          },
        };
      },
    });
  }
}

@injectable()
class SharedHttpLauncher extends JsonRpcGLSPServerLauncher<{
  server: Server;
  sessions: Set<ClientSession>;
  host?: string;
}> {
  protected override createJsonRpcModule(
    connection: ReturnType<typeof createWebSocketConnection>,
  ): ContainerModule {
    let connected = true;
    const disconnected = () => {
      connected = false;
    };
    connection.onClose(disconnected);
    connection.onDispose(disconnected);
    const failed = (error: unknown) => {
      if (connected)
        this.logger.error("Could not deliver GLSP notification to the connected client.", error);
    };
    const proxy: GLSPClientProxy = {
      process: (message) => {
        if (MessageAction.is(message.action)) {
          const { message: title, severity, details } = message.action;
          logServerMessage(title, severity, `GLSP client ${message.clientId}`, details);
        }
        // Session disposal must not cancel a source write already accepted by
        // the service. Its late acknowledgement/model update has no recipient.
        // The upstream proxy neither checks disposal nor observes this promise;
        // a failed send can otherwise make its error-reporting send reject too.
        if (!connected) return;
        try {
          void connection
            .sendNotification(JsonrpcGLSPClient.ActionMessageNotification, message)
            .catch(failed);
        } catch (error) {
          failed(error);
        }
      },
    };
    return new ContainerModule((bind) => {
      bind<GLSPClientProxy>(GLSPClientProxy).toConstantValue(proxy);
    });
  }

  protected override run({
    server,
    sessions,
    host,
  }: {
    server: Server;
    sessions: Set<ClientSession>;
    host?: string;
  }): void {
    const address = server.address();
    if (!address || typeof address === "string") {
      this.failToListen("GLSP requires a bound TCP HTTP server.");
      return;
    }
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
    const upgrade = (
      request: import("node:http").IncomingMessage,
      socket: import("node:stream").Duplex,
      head: Buffer,
    ) => {
      try {
        validateServerRequest(request, server, host, true);
        if (request.url !== "/glsp")
          throw new DomainError(
            "INVALID_WEBSOCKET_PATH",
            "The diagram WebSocket endpoint is /glsp.",
            [],
            403,
          );
      } catch (error) {
        logServerError(error, "GLSP WebSocket upgrade");
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      sockets.handleUpgrade(request, socket, head, (webSocket) => {
        this.createServerInstance(createWebSocketConnection(wrapWebSocket(webSocket)));
      });
    };
    server.on("upgrade", upgrade);
    this.toDispose.push(
      Disposable.create(() => {
        server.off("upgrade", upgrade);
        for (const socket of sockets.clients) socket.terminate();
        sockets.close();
        sessions.clear();
      }),
    );
    this.settleListening(server);
  }
}

export async function attachGlsp(
  server: Server,
  service: PlatformService,
  options: { host?: string } = {},
): Promise<{ dispose(): Promise<void> }> {
  const sessions = new Set<ClientSession>();
  const container = new Container();
  container.load(
    createAppModule({ consoleLog: false, fileLog: false, logLevel: LogLevel.warn }),
    glspLoggingModule(),
  );
  const launcher = container.resolve(SharedHttpLauncher);
  const module = new PlatformServerModule(sessions).configureDiagramModule(
    new PlatformDiagramModule(),
  );
  launcher.configure(
    module,
    new ContainerModule((bind) => {
      bind(PLATFORM).toConstantValue(service);
    }),
  );
  await launcher.start({ server, sessions, host: options.host });
  await launcher.listening;
  const dispatchScope = new AsyncResource("PlatformModelChanges");
  const unsubscribe = service.subscribe((modelId, snapshot) => {
    dispatchScope.runInAsyncScope(() => {
      for (const session of sessions) {
        if (session.container.get(DiagramState).sourceUri !== modelId) continue;
        const action: SnapshotAction = { kind: externalUpdateKind, [externalSnapshot]: snapshot };
        void session.actionDispatcher
          .dispatch(action)
          .catch((error) => logServerError(error, "GLSP update"));
      }
    });
  });
  return {
    async dispose() {
      unsubscribe();
      dispatchScope.emitDestroy();
      await launcher.shutdown();
    },
  };
}
