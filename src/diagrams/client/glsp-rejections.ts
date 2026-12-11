import {
  configureActionHandler,
  DiagramLoader,
  FeatureModule,
  GLSPActionDispatcher,
  RejectAction,
  RequestAction,
  RequestModelAction,
  type ResolvedDiagramLoadingOptions,
  type ResponseAction,
  StatusAction,
} from "@eclipse-glsp/client";
import { injectable } from "inversify";
import { logClientError } from "./request-errors.js";

export function describeGlspRejection(action: Pick<RejectAction, "message" | "detail">): string {
  const message = action.message.trim() || "The diagram request failed.";
  const detail = typeof action.detail === "string" ? action.detail.trim() : "";
  if (!detail || message.includes(detail)) return message;
  return detail.includes(message) ? detail : `${message}\n${detail}`;
}

export class GlspRequestError extends Error {
  readonly responseId: string;
  readonly detail?: string;
  constructor(action: RejectAction) {
    super(describeGlspRejection(action));
    this.name = "GlspRequestError";
    this.responseId = action.responseId;
    this.detail = action.detail;
  }
}

@injectable()
export class WorkspaceActionDispatcher extends GLSPActionDispatcher {
  protected override async handleResponseAction(action: ResponseAction): Promise<void> {
    if (!RejectAction.is(action)) return super.handleResponseAction(action);
    const timeout = this.timeouts.get(action.responseId);
    if (timeout !== undefined) {
      clearTimeout(timeout);
      this.timeouts.delete(action.responseId);
    }
    const request = this.requests.get(action.responseId);
    if (!request) {
      // Preserve the original response identity for the explicit late/orphan
      // handler. A rejection is not a model update and must not mutate the canvas.
      return this.doHandleAction(action);
    }
    this.requests.delete(action.responseId);
    const error = new GlspRequestError(action);
    logClientError(error, `GLSP request ${action.responseId}`);
    request.reject(error);
  }

  cancelPending(error: Error): void {
    for (const timeout of this.timeouts.values()) clearTimeout(timeout);
    this.timeouts.clear();
    const pending = [...this.requests.values()];
    this.requests.clear();
    for (const request of pending) request.reject(error);
  }
}

@injectable()
export class WorkspaceDiagramLoader extends DiagramLoader {
  protected override async initialize(options: ResolvedDiagramLoadingOptions): Promise<void> {
    if (options.enableNotifications)
      await this.actionDispatcher.dispatch(
        StatusAction.create("Initializing...", { severity: "INFO" }),
      );
    const client = await this.options.glspClientProvider();
    await client.start();
    if (!client.initializeResult) await client.initializeServer(options.initializeParameters);
    // The SDK's default loader does not await client-session configuration.
    // Reject a failed session before sending any model request into that session.
    await this.modelSource.configure(client);
    if (options.enableNotifications)
      await this.actionDispatcher.dispatch(StatusAction.create("", { severity: "NONE" }));
  }

  protected override async requestModel(options: ResolvedDiagramLoadingOptions): Promise<void> {
    const response = await this.actionDispatcher.request(
      RequestModelAction.create({
        options: options.requestModelOptions,
        requestId: RequestAction.generateRequestId(),
      }),
    );
    // request() consumes the response to settle its promise. Successful model
    // responses still need their normal render command, on the original packet.
    await this.actionDispatcher.dispatch(response);
  }
}

export function glspRejectionModule(report: (error: GlspRequestError) => void): FeatureModule {
  @injectable()
  class RejectedRequestHandler {
    handle(action: RejectAction): void {
      report(new GlspRequestError(action));
    }
  }
  return new FeatureModule(
    (bind, _unbind, isBound, rebind) => {
      configureActionHandler({ bind, isBound }, RejectAction.KIND, RejectedRequestHandler);
      rebind(GLSPActionDispatcher).to(WorkspaceActionDispatcher).inSingletonScope();
      rebind(DiagramLoader).to(WorkspaceDiagramLoader).inSingletonScope();
    },
    { featureId: Symbol("workspaceRequestRejections") },
  );
}
