import "./routing.css";
import "./sync-state.css";
import "./slot-presentation.css";
import "./embedded-memory.css";
import {
  type ActionMessage,
  type Args,
  BaseJsonrpcGLSPClient,
  baseViewModule,
  bindAsService,
  ChangeBoundsManager,
  ChangeBoundsOperation,
  CheckEdgeResultAction,
  Command,
  type CommandExecutionContext,
  type CommandReturn,
  CompoundOperation,
  CreateEdgeOperation,
  CreateNodeOperation,
  changeBoundsToolModule,
  configureActionHandler,
  configureCommand,
  configureModelElement,
  createDiagramOptionsModule,
  DeleteElementOperation,
  DiagramLoader,
  EditorContextService,
  EnableDefaultToolsAction,
  edgeIntersectionModule,
  FeatureModule,
  FeedbackAwareSetModelCommand,
  FeedbackAwareUpdateModelCommand,
  FitToScreenAction,
  FitToScreenCommand,
  GEdge,
  type GGraph,
  GLSPWebSocketProvider,
  type GModelRoot,
  type IActionDispatcher,
  type IContextMenuService,
  initializeDiagramContainer,
  MessageAction,
  ModelViewer,
  Operation,
  type Point,
  popupFeature,
  RequestAction,
  RequestCheckEdgeAction,
  RequestModelAction,
  SelectAction,
  SelectionService,
  type SetModelAction,
  SetModelCommand,
  SetViewportAction,
  STANDALONE_MODULE_CONFIG,
  statusModule,
  TriggerEdgeCreationAction,
  TriggerNodeCreationAction,
  TYPES,
  TypeHintProvider,
  toolPaletteModule,
  type UpdateModelAction,
  ZoomMouseListener,
} from "@eclipse-glsp/client";
import type { GModelRootSchema } from "@eclipse-glsp/protocol";
import { Container, inject, injectable } from "inversify";
import type {
  Operation as DomainOperation,
  EdgeRouting,
  EdgeType,
  ModelSnapshot,
  Profile,
  SlotDisplay,
} from "../contracts.js";
import {
  DIAGRAM_TYPE,
  decodeEndpointKey,
  edgeType,
  nodeKey,
  nodeSize,
  nodeType,
  PORT_TYPE,
} from "../glsp/wire.js";
import { createGraphDelta, GRAPH_DELTA_KIND, type GraphDelta } from "../graph-delta.js";
import { ALL_VIEW_ID } from "../packs/view-types.js";
import { applySnapshotDelta, type SnapshotReceipt } from "../snapshot-delta.js";
import { snapshotPublicationKey, snapshotVersion } from "../snapshot-order.js";
import { prepareViewReference } from "../view-references.js";
import { nodeTypeForView } from "../view-representation.js";
import { type DisplayedVersion, guardedArgs } from "./bend-gesture.js";
import { CanvasVisibility } from "./canvas-filter.js";
import {
  type CanvasContextTarget,
  type CanvasGestureState,
  type ConnectedNodeRequest,
  canvasPosition,
  installCanvasGestures,
} from "./canvas-gesture.js";
import { translateCanvasOperation } from "./canvas-operations.js";
import { type AutoConnectionRequest, connectionEndpoint } from "./connection-gesture.js";
import { containerMovementSelection } from "./container-layers.js";
import { createCreationOverlay } from "./creation-overlay.js";
import {
  type CreationCounts,
  type CreationPreviewHandle,
  creationNodes,
} from "./creation-preview.js";
import { createDeletionOverlay } from "./deletion-overlay.js";
import { edgeRouting, WorkspaceEdgeRouter } from "./edge-router.js";
import {
  type EmbeddedContentReader,
  EmbeddedMemoryPreviews,
  type MemoryMarkdownReader,
} from "./embedded-memory.js";
import {
  type WorkspaceFitToScreenAction,
  WorkspaceFitToScreenCommand,
} from "./fit-to-screen-command.js";
import { GEOMETRY_RENDER_KIND, GeometryModelViewer } from "./geometry-viewer.js";
import { glspRejectionModule, type WorkspaceActionDispatcher } from "./glsp-rejections.js";
import { type GridSettings, snapNodePosition } from "./grid.js";
import { createUuid } from "./id.js";
import { markdownElement } from "./markdown-ui.js";
import type { OptimisticWorkingState } from "./optimistic-edits.js";
import { type GeometryElement, OptimisticGeometry } from "./optimistic-geometry.js";
import { getDisplayOptions } from "./presentation-state.js";
import {
  WorkspaceEdgeView,
  WorkspaceNode,
  WorkspaceNodeView,
  WorkspacePort,
  WorkspacePortView,
} from "./profile-views.js";
import type { RenderedSvgScope } from "./rendered-svg-export.js";
import { ApiError, logClientError } from "./request-errors.js";
import { type RouteSegment, routePoint, routeSegments } from "./routing.js";
import { installSlotToggles } from "./slot-toggle.js";
import { statusNotificationsModule } from "./status-notifications.js";
import { checkWorkingConnection } from "./working-connections.js";
import { WorkingGraph } from "./working-graph.js";
import { WorkspaceZoomMouseListener } from "./zoom-mouse-listener.js";

const renderGeometryKind = GEOMETRY_RENDER_KIND;
// Large imported views can span tens of thousands of units. GLSP computes a
// fitted scroll offset before clamping zoom; a 10% floor leaves those views
// offscreen. Keep the wheel and button limits low enough for their actual fit.
const minimumCanvasZoom = 0.0001;
const geometryRoot = (root: GModelRoot): GeometryElement => root as unknown as GeometryElement;

function modelViews(
  profile: Profile,
  toolReset: () => void,
  geometry: OptimisticGeometry,
  transient: (root: GModelRoot, replace?: boolean) => void,
  resync: () => void,
  fullChildren: (root: GModelRoot) => readonly GModelRoot["children"][number][],
  managed: () => boolean,
  memoryPreviews: EmbeddedMemoryPreviews,
): FeatureModule {
  @injectable()
  class ToolResetHandler {
    handle(): void {
      toolReset();
    }
  }
  @injectable()
  class OperationNoticeHandler {
    handle(): void {}
  }
  @injectable()
  class GeometryRenderCommand extends Command {
    static readonly KIND = renderGeometryKind;
    constructor(
      @inject(TYPES.Action)
      private readonly action: {
        kind: string;
        transientOnly?: boolean;
        releaseTransientCache?: boolean;
      },
    ) {
      super();
    }
    execute(context: CommandExecutionContext): CommandReturn {
      // Managed canvases already contain the current working projection. Their
      // legacy GLSP cache can still describe the initial model and must never
      // repaint old coordinates when a live overlay is released.
      if (!this.action.transientOnly && !managed()) geometry.render(geometryRoot(context.root));
      transient(context.root);
      // A cause makes ViewerCache flush synchronously. The gesture can remove
      // its SVG preview when dispatch resolves, without an intervening old frame.
      return { model: context.root, modelChanged: true, cause: this.action };
    }
    undo(context: CommandExecutionContext): CommandReturn {
      return context.root;
    }
    redo(context: CommandExecutionContext): CommandReturn {
      return this.execute(context);
    }
  }
  @injectable()
  class GeometrySetModelCommand extends FeedbackAwareSetModelCommand {
    constructor(@inject(TYPES.Action) action: SetModelAction) {
      super(action);
    }
    override execute(context: CommandExecutionContext): GModelRoot {
      const local = (this.action as SetModelAction & { localProjection?: boolean }).localProjection;
      if (managed() && !local) return context.root;
      const root = super.execute(context);
      if (!local && !geometry.receiveModel(geometryRoot(root), this.action)) return context.root;
      transient(root);
      return root;
    }
  }
  @injectable()
  class GeometryUpdateModelCommand extends FeedbackAwareUpdateModelCommand {
    // GLSP's parent constructor clones the action to supply animate:true. Keep
    // the original packet identity so wire ordering survives delayed execution.
    constructor(@inject(TYPES.Action) private readonly receivedAction: UpdateModelAction) {
      super(receivedAction);
    }
    protected override performUpdate(
      oldRoot: GModelRoot,
      newRoot: GModelRoot,
      context: CommandExecutionContext,
    ): CommandReturn {
      const local = (this.receivedAction as UpdateModelAction & { localProjection?: boolean })
        .localProjection;
      if (managed() && !local) return oldRoot;
      if (!local && !geometry.receiveModel(geometryRoot(newRoot), this.receivedAction))
        return oldRoot;
      transient(newRoot);
      return super.performUpdate(oldRoot, newRoot, context);
    }
  }
  @injectable()
  class IncrementalGraphCommand extends FeedbackAwareUpdateModelCommand {
    constructor(@inject(TYPES.Action) private readonly delta: GraphDelta) {
      super({ kind: "updateModel", newRoot: delta.root, animate: false } as UpdateModelAction);
    }
    override execute(context: CommandExecutionContext): CommandReturn {
      const root = context.root as GGraph,
        delta = this.delta;
      const local = (delta as GraphDelta & { localProjection?: boolean }).localProjection;
      if (managed() && !local) return root;
      if (
        delta.version !== 1 ||
        root.id !== delta.baseId ||
        (root.revision ?? 0) !== delta.baseRevision ||
        root.args?.checksum !== delta.baseChecksum ||
        delta.root.id !== root.id ||
        delta.root.type !== root.type
      ) {
        queueMicrotask(resync);
        return root;
      }
      // Build/validate replacements before touching the live tree. Unchanged runtime
      // elements keep selection, geometry overlays and their cached SVG objects.
      const removeIds = new Set([
        ...delta.removed,
        ...delta.changed.map((item) => item.element.id),
      ]);
      const original = fullChildren(root),
        byId = new Map(original.map((child) => [child.id, child]));
      const children = original.filter((child) => !removeIds.has(child.id));
      const replacements = delta.changed.map((item) => ({
        index: item.index,
        element: context.modelFactory.createElement(item.element),
      }));
      for (const item of replacements.sort((a, b) => a.index - b.index)) {
        if (item.index < 0 || item.index > children.length) {
          queueMicrotask(resync);
          return root;
        }
        const previous = byId.get(item.element.id);
        if (previous)
          for (const key of ["selected", "hoverFeedback", "opacity"] as const)
            if (key in previous) Reflect.set(item.element, key, Reflect.get(previous, key));
        children.splice(item.index, 0, item.element);
      }
      if (new Set(children.map((child) => child.id)).size !== children.length) {
        queueMicrotask(resync);
        return root;
      }
      if (delta.order) {
        const byId = new Map(children.map((child) => [child.id, child]));
        if (
          delta.order.length !== children.length ||
          new Set(delta.order).size !== children.length ||
          delta.order.some((id) => !byId.has(id))
        ) {
          queueMicrotask(resync);
          return root;
        }
        children.splice(0, children.length, ...delta.order.map((id) => byId.get(id)!));
      }
      const previousChildren = [...root.children],
        previousArgs = root.args,
        previousRevision = root.revision;
      const desired = new Set(children);
      for (const child of previousChildren) if (!desired.has(child)) root.remove(child);
      for (const child of children) if (root.index.getById(child.id) !== child) root.add(child);
      // Reorder the array directly: index entries and parent ownership are already valid.
      (root.children as typeof children).splice(0, root.children.length, ...children);
      root.args = (delta.root as unknown as { args: Args }).args;
      root.revision = delta.root.revision;
      const changedGeometry = new Set<string>();
      const changedSubtree = (element: GeometryElement): void => {
        changedGeometry.add(element.id);
        element.children?.forEach(changedSubtree);
      };
      for (const item of replacements) changedSubtree(item.element as unknown as GeometryElement);
      if (!local && !geometry.receiveModel(geometryRoot(root), delta, changedGeometry)) {
        root.removeAll();
        for (const child of previousChildren) root.add(child);
        root.args = previousArgs;
        root.revision = previousRevision;
        queueMicrotask(resync);
        return root;
      }
      transient(root, true);
      return { model: root, modelChanged: true, cause: delta };
    }
  }
  return new FeatureModule(
    (bind, unbind, isBound, rebind) => {
      const context = { bind, unbind, isBound, rebind };
      bind(EmbeddedMemoryPreviews).toConstantValue(memoryPreviews);
      configureActionHandler(context, EnableDefaultToolsAction.KIND, ToolResetHandler);
      configureActionHandler(context, "platformOperationApplied", OperationNoticeHandler);
      configureActionHandler(context, "platformOperationRejected", OperationNoticeHandler);
      configureCommand(context, GeometryRenderCommand);
      // Keep UpdateModelCommand inheritance so GLSP's model-change/selection
      // services observe this command, but register the negotiated wire kind.
      bind(TYPES.CommandRegistration).toConstantValue({
        kind: GRAPH_DELTA_KIND,
        factory: (action: GraphDelta) => new IncrementalGraphCommand(action),
      });
      rebind(ModelViewer).to(GeometryModelViewer).inSingletonScope();
      rebind(ZoomMouseListener).to(WorkspaceZoomMouseListener).inSingletonScope();
      rebind(FitToScreenCommand).to(WorkspaceFitToScreenCommand);
      rebind(SetModelCommand).to(GeometrySetModelCommand);
      rebind(FeedbackAwareUpdateModelCommand).to(GeometryUpdateModelCommand);
      bind<IContextMenuService>(TYPES.IContextMenuService).toConstantValue({
        show: () => undefined,
      });
      bindAsService(context, TYPES.IChangeBoundsManager, ChangeBoundsManager);
      bindAsService(context, TYPES.IEdgeRouter, WorkspaceEdgeRouter);
      configureModelElement(context, PORT_TYPE, WorkspacePort, WorkspacePortView, {
        disable: [popupFeature],
      });
      for (const type of profile.nodeTypes) {
        configureModelElement(context, nodeType(type.id), WorkspaceNode, WorkspaceNodeView, {
          disable: [popupFeature],
        });
      }
      for (const type of profile.edgeTypes)
        configureModelElement(context, edgeType(type.id), GEdge, WorkspaceEdgeView, {
          disable: [popupFeature],
        });
    },
    { featureId: Symbol("workspaceViews") },
  );
}

class WorkspaceClient extends BaseJsonrpcGLSPClient {
  displayedVersion?: DisplayedVersion;
  operationStarted?: CanvasCallbacks["operationStarted"];
  versionForGuards?: (revision: number, checksum: string) => DisplayedVersion;
  prepareCreation?: (operation: CreateNodeOperation) => CreateNodeOperation;
  prepareOperation?: (operation: Operation) => Args | undefined;
  localOperation?: (operation: Operation) => Promise<void>;
  localEdgeCheck?: (action: RequestCheckEdgeAction) => void;
  operationGate?: (operation: Operation) => Promise<Operation | undefined>;
  operationGateError?: (error: unknown) => void;
  creationStarted?: (operation: CreateNodeOperation, requestId: string) => CreateNodeOperation;
  deletionStarted?: (operation: DeleteElementOperation, requestId: string) => void;
  receiptBase?: () => string | undefined;
  operationSendFailed?: (requestId: string, error: unknown) => void;
  operationNotSent?: (requestId: string, error?: unknown) => void;
  readonly outstanding = new Set<string>();

  override sendActionMessage(message: ActionMessage): void {
    if (RequestCheckEdgeAction.is(message.action) && this.localEdgeCheck) {
      this.localEdgeCheck(message.action);
      return;
    }
    if (Operation.is(message.action) && this.localOperation) {
      let operation = {
        ...message.action,
        args: { ...this.prepareOperation?.(message.action), ...message.action.args },
      } as Operation;
      if (CreateNodeOperation.is(operation))
        operation = this.prepareCreation?.(operation) ?? operation;
      void this.localOperation(operation).catch((error) => this.operationGateError?.(error));
      return;
    }
    if (
      Operation.is(message.action) &&
      typeof message.action.args?.clientMutationId !== "string" &&
      this.operationGate
    ) {
      const action = message.action;
      let prepared = {
        ...action,
        args: {
          ...(this.displayedVersion ? guardedArgs(this.displayedVersion) : {}),
          ...this.prepareOperation?.(action),
          ...action.args,
        },
      } as Operation;
      const requestId = createUuid();
      if (CreateNodeOperation.is(prepared)) {
        const creation = this.prepareCreation?.(prepared) ?? prepared;
        prepared = this.creationStarted?.(creation, requestId) ?? creation;
      }
      if (DeleteElementOperation.is(prepared)) this.deletionStarted?.(prepared, requestId);
      prepared = { ...prepared, args: { ...prepared.args, clientMutationId: requestId } };
      void this.operationGate(prepared)
        .then((next) => {
          if (next) this.sendPrepared({ ...message, action: next });
          else this.operationNotSent?.(requestId);
        })
        .catch((error) => {
          this.operationNotSent?.(requestId, error);
          this.operationGateError?.(error);
        });
      return;
    }
    this.sendPrepared(message);
  }

  private sendPrepared(message: ActionMessage): void {
    let action = message.action;
    if (CreateNodeOperation.is(action)) action = this.prepareCreation?.(action) ?? action;
    if (action !== message.action) message = { ...message, action };
    if (Operation.is(action) && this.displayedVersion) {
      const requestId =
        typeof action.args?.clientMutationId === "string"
          ? action.args.clientMutationId
          : createUuid();
      const operation =
        CreateNodeOperation.is(action) && typeof action.args?.clientEntityId !== "string"
          ? (this.creationStarted?.(action, requestId) ?? action)
          : action;
      const receiptBase = this.receiptBase?.();
      const args: Args = {
        ...guardedArgs(this.displayedVersion),
        ...this.prepareOperation?.(operation),
        ...operation.args,
        clientMutationId: requestId,
        ...(receiptBase === undefined ? {} : { clientSnapshotBase: receiptBase }),
      };
      if (DeleteElementOperation.is(operation))
        this.deletionStarted?.({ ...operation, args }, requestId);
      message = { ...message, action: { ...operation, args } as Operation };
      this.outstanding.add(requestId);
      const revision = Number(args.expectedRevision),
        checksum = String(args.expectedChecksum);
      this.operationStarted?.(
        requestId,
        this.versionForGuards?.(revision, checksum) ?? { revision, checksum },
      );
    }
    try {
      super.sendActionMessage(message);
    } catch (error) {
      const requestId =
        Operation.is(message.action) && typeof message.action.args?.clientMutationId === "string"
          ? message.action.args.clientMutationId
          : undefined;
      if (requestId) this.operationSendFailed?.(requestId, error);
      throw error;
    }
  }
}

class WorkspaceSocketProvider extends GLSPWebSocketProvider {
  connect() {
    const opening = this.listen({});
    return new Promise<Awaited<typeof opening>>((resolve, reject) => {
      let settled = false;
      const finish = (settle: () => void) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        this.webSocket.removeEventListener("error", fail);
        this.webSocket.removeEventListener("close", fail);
        settle();
      };
      const fail = () =>
        finish(() => reject(new Error("Could not connect to the local GLSP server.")));
      const timeout = window.setTimeout(() => {
        this.close();
        fail();
      }, 6000);
      this.webSocket.addEventListener("error", fail, { once: true });
      this.webSocket.addEventListener("close", fail, { once: true });
      // Keep rejection handling on this chain; an ignored finally() promise
      // would produce a second, unhandled rejection on connection failures.
      opening.then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      );
    });
  }

  onClose(callback: () => void): void {
    this.webSocket.addEventListener("close", callback, { once: true });
  }
  close(): void {
    this.webSocket?.close();
  }
}

export interface CanvasCallbacks {
  selection(ids: string[]): void;
  rendered(
    revision: number,
    checksum: string,
    projectionGeneration?: number,
    projectionEpoch?: string,
  ): void;
  message(text: string, severity: string): void;
  zoom(value: number): void;
  disconnected(): void;
  toolReset(): void;
  contextMenu?(event: MouseEvent, target: CanvasContextTarget): void;
  openReference?(key: string): void;
  readMarkdownBody?: MemoryMarkdownReader;
  readEmbeddedContent?: EmbeddedContentReader;
  connectionType?(): string | undefined;
  connectionProperties?(type: EdgeType): Promise<Args | undefined>;
  createConnectedNode?(request: ConnectedNodeRequest): Promise<boolean>;
  autoConnection?(request: AutoConnectionRequest): Promise<boolean>;
  grid?(): GridSettings;
  orthogonal?(): boolean;
  connectionShape?(): EdgeRouting;
  gestureChanged?(state: CanvasGestureState): void;
  operationStarted?(requestId: string, version: DisplayedVersion): void;
  operationApplied?(requestId: string, beforeChecksum: string, snapshot: ModelSnapshot): void;
  operationRejected?(requestId: string): void;
  geometryPending?(count: number): void;
  geometryEdited?(operation: Operation): void;
  geometryRejected?(): void;
  creationChanged?(counts: CreationCounts): void;
  deletionChanged?(counts: CreationCounts): void;
  getSnapshot?(): ModelSnapshot | undefined;
  submit?(operations: DomainOperation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  remoteChanged?(checksum: string): void;
  beforeMutation?(): Promise<boolean>;
  refreshRequested?(): Promise<void>;
  toggleSlots?(occurrenceId: string, display: SlotDisplay): void;
}
export { AUTO_CONNECTION_TYPE } from "./connection-gesture.js";
export { snapPoint } from "./grid.js";
export type {
  AutoConnectionRequest,
  CanvasContextTarget,
  CanvasGestureState,
  ConnectedNodeRequest,
  DisplayedVersion,
  GridSettings,
};
export interface LayoutPosition {
  occurrenceId: string;
  x: number;
  y: number;
}
export interface DiagramCanvas {
  update?(snapshot: ModelSnapshot, profile: Profile): void;
  setPendingEdits?(state: Pick<OptimisticWorkingState, "generation" | "marks" | "pending">): void;
  load(): Promise<void>;
  dispatch: IActionDispatcher["dispatch"];
  select(
    ids: string[],
    options?: { center?: boolean; animate?: boolean; highlightIds?: string[] },
  ): Promise<void>;
  /** Includes visible nested group members in a rigid move without changing the selection. */
  movementSelection?(ids: readonly string[]): string[];
  setHighlights(ids: string[]): void;
  setVisibility(ids: readonly string[] | undefined): Promise<void>;
  zoom(multiplier: number): void;
  fit(animate?: boolean): void;
  center(): Point | undefined;
  position(event: Pick<MouseEvent, "clientX" | "clientY">): Point | undefined;
  /** Camera in saved occurrence coordinates; derived table/timeline renderers omit this. */
  viewport?():
    | { bounds: { x: number; y: number; width: number; height: number }; zoom: number }
    | undefined;
  previewLink(sourceEndpointId: string, targetEndpointId: string, checksum: string): RouteSegment[];
  gestureState(): CanvasGestureState;
  cancelGesture(): boolean;
  startAutoConnect(): boolean;
  refreshGrid(): void;
  refreshDetails(): Promise<void>;
  refreshPresentation?(): Promise<void>;
  deleteSelectedBend(): boolean;
  previewLayout(positions: readonly LayoutPosition[]): Promise<void>;
  bufferLayout(positions: readonly LayoutPosition[]): Promise<void>;
  clearLayoutPreview(): Promise<void>;
  flushGeometry(): Promise<boolean>;
  /** A detached, styled copy of the logical graph, independent of viewport culling. */
  captureSvg?(scope: RenderedSvgScope): Promise<SVGSVGElement>;
  geometryVersion(version: DisplayedVersion): DisplayedVersion;
  beginCreation?(
    operations: readonly DomainOperation[],
    base: ModelSnapshot,
  ): CreationPreviewHandle | undefined;
  observeCreations?(snapshot: ModelSnapshot): void;
  beginDeletion?(
    operations: readonly DomainOperation[],
    base: ModelSnapshot,
  ): CreationPreviewHandle | undefined;
  observeDeletions?(snapshot: ModelSnapshot): void;
  dispose(): Promise<void>;
}

export function createCanvas(
  baseDiv: string,
  modelId: string,
  viewId: string,
  profile: Profile,
  callbacks: CanvasCallbacks,
): DiagramCanvas {
  const memoryPreviews = new EmbeddedMemoryPreviews(
    callbacks.readEmbeddedContent ?? callbacks.readMarkdownBody,
    markdownElement,
  );
  const clientId = `editor-${createUuid()}`;
  const socket = new WorkspaceSocketProvider(`ws://${location.host}/glsp`, { reconnecting: false });
  const connection = socket.connect();
  const client = new WorkspaceClient({ id: clientId, connectionProvider: () => connection });
  let disposed = false;
  let loaded = false;
  let workingSnapshot: ModelSnapshot | undefined;
  let workingProfile = profile;
  let syncState: Pick<OptimisticWorkingState, "generation" | "marks"> | undefined;
  const workingGraph = new WorkingGraph(viewId);
  let renderedSchema: GModelRootSchema | undefined;
  let renderingWorking = false;
  let workingScheduled = false;
  let workingDirty = false;
  let forceWorkingProjection = false;
  let renderedWorkingGeneration = -1;
  let displayedWorkingGeneration: number | undefined;
  const workingWaiters = new Set<{ generation: number; resolve(): void }>();
  let presentationGeneration = 0,
    renderedPresentationGeneration = -1;
  const presentationWaiters = new Set<{ generation: number; resolve(): void }>();
  const settleWorking = () => {
    for (const waiter of workingWaiters)
      if (disposed || waiter.generation <= renderedWorkingGeneration) {
        workingWaiters.delete(waiter);
        waiter.resolve();
      }
    for (const waiter of presentationWaiters)
      if (disposed || waiter.generation <= renderedPresentationGeneration) {
        presentationWaiters.delete(waiter);
        waiter.resolve();
      }
  };
  const afterWorkingRender = (): Promise<void> => {
    const generation = syncState?.generation ?? 0;
    if (!callbacks.submit || !loaded || disposed || generation <= renderedWorkingGeneration)
      return Promise.resolve();
    return new Promise<void>((resolve) => workingWaiters.add({ generation, resolve }));
  };
  let disconnected = false;
  let geometryTimer: number | undefined;
  let geometryReady = false;
  let flushRequested = false;
  let flushFailed = false;
  let geometryWasPending = false;
  let geometrySettlementPending = false;
  let creationOverlay: ReturnType<typeof createCreationOverlay> | undefined;
  let deletionOverlay: ReturnType<typeof createDeletionOverlay> | undefined;
  let disposeSlotToggles: (() => void) | undefined;
  const mutationPreviews = new Map<string, CreationPreviewHandle>();
  const operationBases = new Map<string, ModelSnapshot>();
  const flushWaiters = new Set<(success: boolean) => void>();
  const livePositions = new Map<
    string,
    { entityId: unknown; type: string; x: number; y: number }
  >();
  const visibility = new CanvasVisibility<GModelRoot["children"][number]>();
  const lastBuffered = new Map<string, Point>();
  const geometry = new OptimisticGeometry(
    modelId,
    viewId,
    (count) => {
      callbacks.geometryPending?.(count);
      if (count) {
        geometryWasPending = true;
        return;
      }
      geometrySettlementPending ||= geometryWasPending;
      geometryWasPending = false;
      if (geometryTimer !== undefined) window.clearTimeout(geometryTimer);
      geometryTimer = undefined;
      geometryReady = false;
    },
    () => {
      // A publication repair invalidates absolute positions based on the failed
      // state, including any live layout preview layered over those positions.
      flushFailed = true;
      lastBuffered.clear();
      livePositions.clear();
      gestures?.cancelGesture();
      callbacks.geometryRejected?.();
      // A late receipt can reveal the repair after its model has already rendered.
      queueMicrotask(() => {
        const redraw = { kind: renderGeometryKind, releaseTransientCache: true };
        if (!disposed && !disconnected) void send(redraw).catch(() => undefined);
      });
    },
  );
  const settleGeometry = (success: boolean): void => {
    geometrySettlementPending = false;
    flushRequested = false;
    for (const resolve of flushWaiters) resolve(success);
    flushWaiters.clear();
    flushFailed = false;
  };
  const applyTransient = (root: GModelRoot, replace = false): void => {
    for (const [id, position] of livePositions) {
      const node = root.index.getById(id);
      if (
        node instanceof WorkspaceNode &&
        node.type === position.type &&
        node.args?.entityId === position.entityId
      ) {
        node.position = { x: position.x, y: position.y };
      }
    }
    visibility.apply(root, replace);
  };
  client.operationStarted = (id, version) => {
    const base = callbacks.getSnapshot?.();
    if (base && base.checksum === version.checksum && base.document.revision === version.revision)
      operationBases.set(id, base);
    callbacks.operationStarted?.(id, version);
  };
  client.receiptBase = () => {
    const snapshot = callbacks.getSnapshot?.();
    return snapshot && snapshotPublicationKey(snapshot);
  };
  client.versionForGuards = (revision, checksum) => geometry.versionForGuards(revision, checksum);
  client.prepareCreation = (operation) => {
    const grid = callbacks.grid?.();
    // A gated operation already owns the coordinates shown in its preview.
    if (!grid?.enabled || operation.args?.gridSnap === true) return operation;
    const type = workingProfile.nodeTypes.find(
      (type) => nodeType(type.id) === operation.elementTypeId,
    );
    if (!type) return operation;
    let properties = Object.fromEntries(
      Object.entries(type.properties ?? {}).flatMap(([key, spec]) =>
        spec.default === undefined ? [] : [[key, spec.default]],
      ),
    );
    try {
      if (typeof operation.args?.properties === "string")
        properties = { ...properties, ...JSON.parse(operation.args.properties) };
    } catch {
      /* Translation validates properties. */
    }
    const appearance = nodeTypeForView(type, getDisplayOptions(modelId), { properties });
    const location = snapNodePosition(
      operation.location ?? { x: 72, y: 72 },
      nodeSize(appearance.shape, appearance),
      grid,
    );
    return { ...operation, location, args: { ...operation.args, gridSnap: true } };
  };
  const rejectOutstanding = () => {
    for (const id of client.outstanding) callbacks.operationRejected?.(id);
    client.outstanding.clear();
  };
  const notices = client.onActionMessage((message) => {
    const action = message.action;
    if (
      action.kind === "setModel" ||
      action.kind === "updateModel" ||
      action.kind === GRAPH_DELTA_KIND
    ) {
      if (!callbacks.submit || !loaded) geometry.received(action);
      else {
        const packet = action as typeof action & {
          newRoot?: { args?: Args };
          root?: { args?: Args };
        };
        const args = packet.newRoot?.args ?? packet.root?.args;
        if (
          typeof args?.checksum === "string" &&
          args.checksum !== callbacks.getSnapshot?.()?.checksum
        )
          callbacks.remoteChanged?.(args.checksum);
      }
    }
    if (MessageAction.is(action)) {
      const { message: title, details, severity } = action;
      callbacks.message(details ? `${title} ${details}` : title, severity);
    } else if (action.kind === "platformOperationApplied") {
      const {
        requestId,
        beforeChecksum,
        snapshot: receipt,
      } = action as typeof action & {
        requestId: string;
        beforeChecksum: string;
        snapshot: SnapshotReceipt;
      };
      const snapshot = applySnapshotDelta(
        operationBases.get(requestId) ?? callbacks.getSnapshot?.(),
        receipt,
      );
      operationBases.delete(requestId);
      if (!snapshot) {
        mutationPreviews
          .get(requestId)
          ?.fail(new Error("The mutation receipt needs a fresh model."), true);
        mutationPreviews.delete(requestId);
        if (client.outstanding.delete(requestId)) callbacks.operationRejected?.(requestId);
        void callbacks.refreshRequested?.().finally(resyncGraph);
        resyncGraph();
        return;
      }
      if (client.outstanding.delete(requestId))
        callbacks.operationApplied?.(requestId, beforeChecksum, snapshot);
      mutationPreviews.get(requestId)?.confirm(snapshot);
      mutationPreviews.delete(requestId);
      if (geometry.applied(requestId, beforeChecksum, snapshotVersion(snapshot))) pumpGeometry();
    } else if (action.kind === "platformOperationRejected") {
      const { requestId, error } = action as typeof action & {
        requestId: string;
        error?: { status: number; code: string; message: string };
      };
      operationBases.delete(requestId);
      if (client.outstanding.delete(requestId)) callbacks.operationRejected?.(requestId);
      const failure =
        error &&
        new ApiError(error.message, [], error.status, error.code, {
          method: "GLSP",
          path: action.kind,
          requestId,
        });
      mutationPreviews.get(requestId)?.fail(failure, true);
      mutationPreviews.delete(requestId);
      if (geometry.rejected(requestId)) {
        flushFailed = true;
        lastBuffered.clear();
        callbacks.geometryRejected?.();
      }
    }
  }, clientId);
  let creating = false;
  let startingEdgeTool = false;
  let paletteVersion: DisplayedVersion | undefined;
  let gestures: ReturnType<typeof installCanvasGestures> | undefined;
  // The custom edge view draws explicit smooth/polyline paths, without bridge
  // jumps or intersection gaps. Its routes do not consume intersection metadata.
  const container = initializeDiagramContainer(
    new Container(),
    STANDALONE_MODULE_CONFIG,
    { remove: [toolPaletteModule, changeBoundsToolModule, edgeIntersectionModule, statusModule] },
    baseViewModule,
    statusNotificationsModule((message, severity) => {
      if (!disposed && !disconnected) callbacks.message(message, severity);
    }),
    glspRejectionModule((error) => {
      if (!disposed && !disconnected) callbacks.message(error.message, "ERROR");
    }),
    modelViews(
      profile,
      () => {
        creating = false;
        paletteVersion = undefined;
        document.getElementById(baseDiv)?.removeAttribute("data-palette-tool");
        if (!startingEdgeTool) callbacks.toolReset();
      },
      geometry,
      applyTransient,
      () => resyncGraph(),
      (root) => visibility.children(root),
      () => !!callbacks.submit && loaded,
      memoryPreviews,
    ),
    createDiagramOptionsModule(
      {
        clientId,
        diagramType: DIAGRAM_TYPE,
        sourceUri: modelId,
        glspClientProvider: async () => client,
      },
      { baseDiv, hiddenDiv: `${baseDiv}-hidden`, zoomLimits: { min: minimumCanvasZoom, max: 20 } },
    ),
  );
  const dispatcher = container.get<WorkspaceActionDispatcher>(TYPES.IActionDispatcher);
  const editor = container.get(EditorContextService);
  const selectionService = container.get(SelectionService);
  const router = container.get(WorkspaceEdgeRouter);
  client.prepareOperation = (operation) => {
    if (!creating || !CreateEdgeOperation.is(operation)) return undefined;
    const args: Args = paletteVersion ? guardedArgs(paletteVersion) : {};
    args.routeMode = "auto";
    return args;
  };
  const send = dispatcher.dispatch.bind(dispatcher);
  async function submitOperation(operation: Operation): Promise<void> {
    const base = callbacks.getSnapshot?.();
    if (!base || !callbacks.submit || disposed) return;
    const operations = translateCanvasOperation(operation, base, workingProfile, viewId);
    if (!operations.length) return;
    const accepted = await callbacks.submit(operations, base);
    if (!accepted) throw new Error("The change could not be added to the local edit queue.");
    await afterWorkingRender();
  }
  if (callbacks.submit) {
    client.localOperation = submitOperation;
    client.localEdgeCheck = (action) => {
      const base = callbacks.getSnapshot?.();
      const type = workingProfile.edgeTypes.find((type) => edgeType(type.id) === action.edgeType);
      const source = connectionEndpoint(editor.modelRoot.index.getById(action.sourceElementId));
      const target = action.targetElementId
        ? connectionEndpoint(editor.modelRoot.index.getById(action.targetElementId))
        : undefined;
      let isValid =
        !!base &&
        !!type &&
        !!source &&
        type.sources.some((id) => nodeType(id) === source.node.type) &&
        source.direction !== "in" &&
        (source.edgeTypes === undefined || source.edgeTypes.includes(type.id));
      if (isValid && action.targetElementId) {
        try {
          isValid =
            !!target &&
            !!base &&
            !!type &&
            !!source &&
            checkWorkingConnection(base.document, workingProfile, {
              viewId,
              edgeTypeId: type.id,
              sourceId: source.entityId,
              targetId: target.entityId,
              sourcePortId: source.portId,
              targetPortId: target.portId,
            }).allowed;
        } catch {
          isValid = false;
        }
      }
      void send(
        CheckEdgeResultAction.create({
          isValid,
          edgeType: action.edgeType,
          sourceElementId: action.sourceElementId,
          ...(action.targetElementId ? { targetElementId: action.targetElementId } : {}),
          responseId: action.requestId,
        }),
      ).catch((error) => callbacks.message(String(error), "ERROR"));
    };
  }

  // Coalesce status changes within one event turn. Independent edits are applied
  // to the working graph before the next frame, without waiting for a receipt.
  function scheduleWorking(): void {
    workingDirty = true;
    if (workingScheduled || renderingWorking || !loaded || disposed || !workingSnapshot) return;
    workingScheduled = true;
    queueMicrotask(() => {
      workingScheduled = false;
      if (!loaded || disposed || !workingSnapshot || !workingDirty) return;
      renderingWorking = true;
      workingDirty = false;
      const generation = syncState?.generation ?? 0;
      const presentation = presentationGeneration;
      const settled = () => {
        renderedWorkingGeneration = generation;
        renderedPresentationGeneration = presentation;
        settleWorking();
      };
      let next: GModelRootSchema;
      try {
        next = workingGraph.project(workingSnapshot, workingProfile, syncState);
      } catch (error) {
        renderingWorking = false;
        settled();
        callbacks.message(String(error), "ERROR");
        return;
      }
      const delta = forceWorkingProjection ? undefined : createGraphDelta(renderedSchema, next);
      forceWorkingProjection = false;
      const action = delta
        ? { ...delta, localProjection: true }
        : { kind: "updateModel", newRoot: next, animate: false, localProjection: true };
      void send(action)
        .then(() => {
          renderedSchema = next;
          settled();
        })
        .catch((error) => {
          renderedSchema = undefined;
          settled();
          callbacks.message(String(error), "ERROR");
        })
        .finally(() => {
          renderingWorking = false;
          if (workingDirty) scheduleWorking();
        });
    });
  }
  let resyncing = false;
  const modelRequestOptions = (): Args =>
    ({
      sourceUri: modelId,
      viewId,
      compactUpdates: true,
      // The workspace protocol accepts validated JSON display options; upstream
      // GLSP types restrict custom options to primitives.
      display: getDisplayOptions(modelId),
    }) as unknown as Args;
  const requestModel = () =>
    dispatcher.request(
      RequestModelAction.create({
        options: modelRequestOptions(),
        requestId: RequestAction.generateRequestId(),
      }),
    );
  function resyncGraph(): void {
    if (callbacks.submit && loaded) {
      renderedSchema = undefined;
      scheduleWorking();
      return;
    }
    if (resyncing || disposed || disconnected) return;
    resyncing = true;
    void requestModel()
      .then((response) => send(response))
      .catch((error) => callbacks.message(String(error), "ERROR"))
      .finally(() => {
        resyncing = false;
      });
  }
  client.creationStarted = (operation, requestId) => {
    const type = profile.nodeTypes.find((type) => nodeType(type.id) === operation.elementTypeId);
    if (!type) return operation;
    let properties = Object.fromEntries(
      Object.entries(type.properties ?? {}).flatMap(([key, spec]) =>
        spec.default === undefined ? [] : [[key, spec.default]],
      ),
    );
    try {
      if (typeof operation.args?.properties === "string")
        properties = { ...properties, ...JSON.parse(operation.args.properties) };
    } catch {
      /* Server validation reports invalid input. */
    }
    const document = callbacks.getSnapshot?.()?.document;
    // Standalone GLSP hosts may omit a local snapshot; let the server resolve the shared pointer.
    if (type.special === "view" && !document) return operation;
    const reference =
      type.special === "view" && document
        ? prepareViewReference(document, profile, properties)
        : undefined;
    if (reference) properties = { ...reference.address };
    const entityId = reference?.id ?? `entity-${createUuid()}`,
      occurrenceId = viewId === ALL_VIEW_ID ? entityId : `node-${createUuid()}`;
    const appearance = nodeTypeForView(type, getDisplayOptions(modelId), { properties });
    const preview =
      !reference?.existing &&
      creationOverlay?.begin([
        {
          entity: { id: entityId, type: type.id, label: type.label, properties },
          occurrenceId,
          bounds: {
            ...nodeSize(appearance.shape, appearance),
            ...(operation.location ?? { x: 72, y: 72 }),
          },
        },
      ]);
    if (preview) mutationPreviews.set(requestId, preview);
    return {
      ...operation,
      args: {
        ...operation.args,
        clientEntityId: entityId,
        clientOccurrenceId: occurrenceId,
        ...(reference ? { properties: JSON.stringify(properties) } : {}),
      },
    };
  };
  client.deletionStarted = (operation, requestId) => {
    if (mutationPreviews.has(requestId) || viewId === ALL_VIEW_ID) return;
    const base = callbacks.getSnapshot?.(),
      view = base?.document.views[viewId];
    if (
      !base ||
      !view ||
      operation.args?.expectedRevision !== base.document.revision ||
      operation.args.expectedChecksum !== base.checksum
    )
      return;
    const operations: DomainOperation[] = [];
    for (const key of new Set(operation.elementIds)) {
      const id = key.slice(key.indexOf(":") + 1);
      if (
        key.startsWith("node:") ? !view.nodes[id] : key.startsWith("edge:") ? !view.edges[id] : true
      )
        return;
      operations.push({ kind: "removeOccurrence", viewId, occurrenceId: id });
    }
    const preview = deletionOverlay?.begin(operations, base);
    if (preview) mutationPreviews.set(requestId, preview);
  };
  client.operationSendFailed = (requestId, error) => {
    operationBases.delete(requestId);
    mutationPreviews.get(requestId)?.fail(error, true);
    mutationPreviews.delete(requestId);
    if (client.outstanding.delete(requestId)) callbacks.operationRejected?.(requestId);
  };
  client.operationNotSent = (requestId, error) => {
    mutationPreviews
      .get(requestId)
      ?.fail(
        error ?? new Error("Pending layout could not be saved; the edit was not sent."),
        false,
      );
    mutationPreviews.delete(requestId);
    operationBases.delete(requestId);
  };
  function pumpGeometry(): void {
    if (!geometryReady && !flushRequested) return;
    const next = geometry.next();
    if (!next) return;
    geometryReady = false;
    void send(next.operation).catch((error) => {
      if (client.outstanding.delete(next.id)) callbacks.operationRejected?.(next.id);
      flushFailed = true;
      lastBuffered.clear();
      geometry.failed(next.id);
      settleGeometry(false);
      void send({ kind: renderGeometryKind }).catch(() => undefined);
      callbacks.message(
        error instanceof Error ? error.message : "The layout edit could not be sent.",
        "ERROR",
      );
    });
  }
  function scheduleGeometry(): void {
    if (flushRequested) {
      pumpGeometry();
      return;
    }
    // A fixed deadline from the first change bounds memory-only time even when
    // a live simulation keeps producing new positions.
    geometryTimer ??= window.setTimeout(() => {
      geometryTimer = undefined;
      geometryReady = true;
      pumpGeometry();
    }, 500);
  }
  function flushGeometry(): Promise<boolean> {
    if (callbacks.submit) return afterWorkingRender().then(() => !disposed);
    if (!geometry.count && !geometrySettlementPending) return Promise.resolve(true);
    if (disconnected || disposed) return Promise.resolve(false);
    if (geometryTimer !== undefined) window.clearTimeout(geometryTimer);
    geometryTimer = undefined;
    flushRequested = true;
    const result = new Promise<boolean>((resolve) => flushWaiters.add(resolve));
    pumpGeometry();
    return result;
  }
  function followManualGeometry(operation: Operation): void {
    if (CompoundOperation.is(operation)) operation.operationList.forEach(followManualGeometry);
    else if (ChangeBoundsOperation.is(operation))
      for (const bounds of operation.newBounds) {
        const live = livePositions.get(bounds.elementId);
        if (live && bounds.newPosition) {
          live.x = bounds.newPosition.x;
          live.y = bounds.newPosition.y;
        }
      }
  }
  async function dispatchGeometry(operation: Operation, manual = true): Promise<void> {
    if (callbacks.submit) {
      if (manual) {
        followManualGeometry(operation);
        callbacks.geometryEdited?.(operation);
      }
      await submitOperation(operation);
      return;
    }
    const id = geometry.enqueue(createUuid(), operation, geometryRoot(editor.modelRoot));
    if (manual) {
      followManualGeometry(operation);
      callbacks.geometryEdited?.(operation);
    }
    try {
      await send({ kind: renderGeometryKind });
      scheduleGeometry();
    } catch (error) {
      flushFailed = true;
      geometry.failed(id);
      settleGeometry(false);
      throw error;
    }
  }
  client.operationGate = async (operation) => {
    if (disconnected || disposed) return;
    if (callbacks.beforeMutation && !(await callbacks.beforeMutation())) return;
    // Capture the publication before waiting: a repair can restore the same
    // domain guards while the outstanding geometry request is being flushed.
    const args = operation.args ?? {};
    const before =
      typeof args.expectedRevision === "number" && typeof args.expectedChecksum === "string"
        ? geometry.versionForGuards(args.expectedRevision, args.expectedChecksum)
        : client.displayedVersion;
    if (!(await flushGeometry())) return;
    if (disconnected || disposed) return;
    return before
      ? { ...operation, args: { ...args, ...guardedArgs(geometry.rebaseVersion(before)) } }
      : operation;
  };
  client.operationGateError = (error) =>
    callbacks.message(
      error instanceof Error
        ? error.message
        : "The operation could not start because its pending layout could not be saved.",
      "ERROR",
    );
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (!geometry.count) return;
    void flushGeometry();
    event.preventDefault();
    event.returnValue = "";
  };
  window.addEventListener("beforeunload", beforeUnload);
  const selection = selectionService.onSelectionChanged(() => {
    const ids = selectionService.getSelectedElementIDs().map((id) => {
      const element = editor.modelRoot.index.getById(id);
      const occurrenceId =
        element instanceof WorkspacePort ? element.args?.occurrenceId : undefined;
      return typeof occurrenceId === "string" ? nodeKey(occurrenceId) : id;
    });
    const unique = [...new Set(ids)].filter((id) => !!editor.modelRoot.index.getById(id));
    gestures?.selectionChanged(unique);
    callbacks.selection(unique);
  });
  let viewTypeId: string | undefined;
  const root = editor.onModelRootChanged((model) => {
    // A rollback redraw after socket closure must not restore a writable
    // version or replace the shell's disconnected status.
    if (disposed || disconnected) return;
    const args = (model as GGraph).args;
    if (
      args?.modelId !== modelId ||
      args?.viewId !== viewId ||
      typeof args.domainRevision !== "number" ||
      typeof args.checksum !== "string"
    )
      return;
    const version: DisplayedVersion = {
      revision: args.domainRevision,
      checksum: args.checksum,
      ...(typeof args.projectionGeneration === "number"
        ? { projectionGeneration: args.projectionGeneration }
        : {}),
      ...(typeof args.projectionEpoch === "string"
        ? { projectionEpoch: args.projectionEpoch }
        : {}),
    };
    const localGeneration =
      typeof args.localGeneration === "number" ? args.localGeneration : undefined;
    const changed =
      client.displayedVersion?.checksum !== version.checksum ||
      client.displayedVersion?.revision !== version.revision ||
      client.displayedVersion?.projectionGeneration !== version.projectionGeneration ||
      client.displayedVersion?.projectionEpoch !== version.projectionEpoch ||
      localGeneration !== displayedWorkingGeneration;
    displayedWorkingGeneration = localGeneration;
    client.displayedVersion = version;
    if (typeof args.viewTypeId === "string" && viewTypeId !== args.viewTypeId) {
      viewTypeId = args.viewTypeId;
      if (loaded)
        queueMicrotask(() => {
          if (!disposed && !disconnected)
            void container
              .get(TypeHintProvider)
              .postRequestModel()
              .catch(() => undefined);
        });
    }
    gestures?.rendered(client.displayedVersion);
    creationOverlay?.refresh();
    deletionOverlay?.refresh();
    // Physics frames and local pointer feedback do not change source state.
    // Rebuilding every palette/inspector on those frames wastes most UI time.
    if (changed)
      callbacks.rendered(
        version.revision,
        version.checksum,
        version.projectionGeneration,
        version.projectionEpoch,
      );
    if (!geometry.count) settleGeometry(!flushFailed);
    pumpGeometry();
  });
  const viewport = editor.onViewportChanged(({ newViewport }) => {
    gestures?.refreshGrid();
    creationOverlay?.refresh();
    deletionOverlay?.refresh();
    callbacks.zoom(newViewport.zoom);
  });
  let highlightObserver: MutationObserver | undefined;
  let highlights = new Set<string>();
  const renderHighlights = () => {
    const mount = document.getElementById(baseDiv);
    for (const element of mount?.querySelectorAll<SVGGElement>("[data-node-id], [data-edge-id]") ??
      []) {
      const id = element.dataset.nodeId ?? element.dataset.edgeId;
      element.classList.toggle("find-highlight", id !== undefined && highlights.has(id));
    }
  };
  const setHighlights = (ids: string[]) => {
    highlights = new Set(ids);
    const changed = container.get<GeometryModelViewer>(ModelViewer).setDetailHighlights(ids);
    renderHighlights();
    if (changed && loaded && !disposed) {
      const redraw = { kind: renderGeometryKind, transientOnly: true };
      void send(redraw).catch((error) => {
        if (!disposed && !disconnected) logClientError(error, "Update search details");
      });
    }
  };
  socket.onClose(() => {
    if (disposed) return;
    if (callbacks.submit && loaded) {
      // Editing uses the HTTP mutation lane; losing the optional graph stream
      // does not disable local work or discard queued edits. SSE still observes
      // source changes, and a read repairs a missed publication.
      void callbacks
        .refreshRequested?.()
        .catch((error) => callbacks.message(String(error), "WARNING"));
      return;
    }
    disconnected = true;
    dispatcher.cancelPending(
      new Error("The local GLSP connection closed before the request completed."),
    );
    if (!loaded) return;
    flushFailed = true;
    livePositions.clear();
    rejectOutstanding();
    creationOverlay?.disconnect();
    deletionOverlay?.disconnect();
    mutationPreviews.clear();
    operationBases.clear();
    geometry.disconnect();
    settleGeometry(false);
    void send({ kind: renderGeometryKind }).catch(() => undefined);
    client.displayedVersion = undefined;
    gestures?.cancelGesture();
    callbacks.disconnected();
  });

  return {
    setPendingEdits(state) {
      syncState = state;
    },
    update(next, nextProfile) {
      workingSnapshot = next;
      workingProfile = nextProfile;
      if (callbacks.submit) scheduleWorking();
    },
    flushGeometry,
    async captureSvg(scope) {
      const ensureSettledGeometry = () => {
        if (disposed || disconnected || !loaded)
          throw new Error(
            "The diagram changed before SVG export finished. Reopen the view and export again.",
          );
        if (livePositions.size)
          throw new Error("Finish or cancel the layout preview before exporting SVG.");
        if (gestures && !["idle", "pan"].includes(gestures.gestureState()))
          throw new Error("Finish the current canvas gesture before exporting SVG.");
      };
      // Transient layout/gesture geometry has no working-snapshot metadata.
      // Reject it rather than labelling a temporary pose as confirmed content.
      ensureSettledGeometry();
      await afterWorkingRender();
      const presentation = presentationGeneration;
      if (callbacks.submit && loaded && !disposed && presentation > renderedPresentationGeneration)
        await new Promise<void>((resolve) =>
          presentationWaiters.add({ generation: presentation, resolve }),
        );
      await memoryPreviews.whenSettled();
      await document.fonts.ready;
      ensureSettledGeometry();
      return container.get<GeometryModelViewer>(ModelViewer).captureSvg(scope);
    },
    geometryVersion: (version) => geometry.rebaseVersion(version),
    beginCreation: (operations, base) =>
      creationOverlay?.begin(creationNodes(operations, base, profile, viewId)),
    observeCreations: (next) => creationOverlay?.observe(next),
    beginDeletion: (operations, base) => deletionOverlay?.begin(operations, base),
    observeDeletions: (next) => deletionOverlay?.observe(next),
    async previewLayout(positions) {
      if (disposed || disconnected || !loaded) return;
      if (gestures && !["idle", "pan"].includes(gestures.gestureState())) return;
      livePositions.clear();
      for (const position of positions) {
        if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) continue;
        const id = nodeKey(position.occurrenceId);
        const node = editor.modelRoot.index.getById(id);
        if (!(node instanceof WorkspaceNode)) continue;
        livePositions.set(id, {
          entityId: node.args?.entityId,
          type: node.type,
          x: Math.max(-1_000_000, Math.min(1_000_000, position.x)),
          y: Math.max(-1_000_000, Math.min(1_000_000, position.y)),
        });
      }
      const redraw = { kind: renderGeometryKind, transientOnly: true };
      await send(redraw);
    },
    async bufferLayout(positions) {
      const version = client.displayedVersion;
      if (disposed || disconnected || !version)
        throw new Error("The canvas is not ready to save layout positions.");
      const changes = positions.flatMap((position) => {
        if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return [];
        const node = editor.modelRoot.index.getById(nodeKey(position.occurrenceId));
        if (!(node instanceof WorkspaceNode)) return [];
        const point = {
          x: Math.round(Math.max(-1_000_000, Math.min(1_000_000, position.x)) * 100) / 100,
          y: Math.round(Math.max(-1_000_000, Math.min(1_000_000, position.y)) * 100) / 100,
        };
        const previous = lastBuffered.get(node.id);
        // The managed working document is the deduplication authority. A prior
        // queued value may have failed or been cancelled since lastBuffered.
        if (!callbacks.submit && previous?.x === point.x && previous.y === point.y) return [];
        return [{ elementId: node.id, newPosition: point, newSize: { ...node.size } }];
      });
      if (!changes.length) return;
      const operation = ChangeBoundsOperation.create(changes);
      operation.args = { ...guardedArgs(version), gridSnap: true };
      await dispatchGeometry(operation, false);
      for (const change of changes) lastBuffered.set(change.elementId, change.newPosition);
    },
    async clearLayoutPreview() {
      livePositions.clear();
      lastBuffered.clear();
      if (callbacks.submit && workingSnapshot && !disposed && !disconnected && loaded) {
        // An incremental diff compares saved schemas, not the transient runtime
        // coordinates. Force one complete projection so every released node
        // comes from the latest working model, even when no saved value changed.
        const generation = ++presentationGeneration;
        const refreshed = new Promise<void>((resolve) =>
          presentationWaiters.add({ generation, resolve }),
        );
        forceWorkingProjection = true;
        scheduleWorking();
        await refreshed;
      }
      const redraw = { kind: renderGeometryKind, releaseTransientCache: true };
      if (!disposed && loaded) await send(redraw);
    },
    async load() {
      let timer = 0;
      try {
        await connection;
        await Promise.race([
          container
            .get(DiagramLoader)
            .load({ requestModelOptions: modelRequestOptions(), enableNotifications: false }),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(
              () => reject(new Error("The local GLSP server did not return the diagram.")),
              20000,
            );
          }),
        ]);
        if (disposed) return;
        loaded = true;
        if (callbacks.submit) scheduleWorking();
        const mount = document.getElementById(baseDiv);
        if (mount) {
          disposeSlotToggles = installSlotToggles(mount, {
            enabled: () => !disposed && !editor.isReadonly && !!callbacks.toggleSlots,
            toggle: (occurrenceId, display) => {
              gestures?.cancelGesture();
              callbacks.toggleSlots?.(occurrenceId, display);
            },
          });
          deletionOverlay = createDeletionOverlay(mount, viewId, {
            changed: (counts) => callbacks.deletionChanged?.(counts),
            check: async () => {
              await callbacks.refreshRequested?.();
              resyncGraph();
            },
          });
          creationOverlay = createCreationOverlay(mount, viewId, profile, {
            viewport: () => editor.viewport,
            rendered: (id, entityId) => {
              const node = editor.modelRoot.index.getById(nodeKey(id));
              return (
                node instanceof WorkspaceNode &&
                node.args?.entityId === entityId &&
                !!mount.querySelector(
                  `[data-node-id="${CSS.escape(nodeKey(id))}"][data-entity-id="${CSS.escape(entityId)}"]`,
                )
              );
            },
            changed: (counts) => callbacks.creationChanged?.(counts),
            check: async () => {
              try {
                await callbacks.refreshRequested?.();
                if (!disposed && !disconnected) {
                  const response = await requestModel();
                  await send(response);
                }
              } catch (error) {
                callbacks.message(
                  error instanceof Error
                    ? error.message
                    : "The creation status could not be checked.",
                  "ERROR",
                );
              }
            },
          });
          highlightObserver = new MutationObserver(() => {
            if (highlights.size) renderHighlights();
            creationOverlay?.refresh();
            deletionOverlay?.refresh();
          });
          highlightObserver.observe(mount, { childList: true, subtree: true });
          renderHighlights();
          gestures = installCanvasGestures({
            mount,
            router,
            modelId,
            viewId,
            profile,
            dispatch: send,
            dispatchGeometry,
            getSnapshot: callbacks.getSnapshot,
            get: (id) => editor.modelRoot.index.getById(id),
            model: () =>
              editor.modelRoot.children.filter(
                (item): item is WorkspaceNode | GEdge =>
                  item instanceof WorkspaceNode || item instanceof GEdge,
              ),
            selected: () => selectionService.getSelectedElementIDs(),
            version: () => client.displayedVersion,
            viewType: () => viewTypeId,
            viewport: () => editor.viewport,
            paletteActive: () => creating,
            readOnly: () => editor.isReadonly,
            contextMenu: callbacks.contextMenu,
            openReference: callbacks.openReference,
            connectionType: callbacks.connectionType,
            connectionProperties: callbacks.connectionProperties,
            createConnectedNode: callbacks.createConnectedNode,
            autoConnection: callbacks.autoConnection,
            grid: callbacks.grid,
            orthogonal: callbacks.orthogonal,
            connectionShape: callbacks.connectionShape,
            gestureChanged: callbacks.gestureChanged,
            report: (message, severity = "ERROR") => callbacks.message(message, severity),
          });
        }
      } catch (error) {
        disconnected = true;
        const failure =
          error instanceof Error
            ? error
            : new Error(typeof error === "string" ? error : "The diagram could not be loaded.");
        dispatcher.cancelPending(failure);
        logClientError(failure, "GLSP diagram load");
        socket.close();
        throw failure;
      } finally {
        window.clearTimeout(timer);
      }
    },
    async dispatch(action) {
      if (TriggerEdgeCreationAction.is(action)) {
        const type = workingProfile.edgeTypes.find(
          (type) => edgeType(type.id) === action.elementTypeId,
        );
        if (!type) throw new Error("This relationship type is unavailable in the active view.");
        gestures?.cancelGesture();
        // The stock tool hit-tests nodes only. Use the same source/target
        // gesture for explicit relationship tools and label join handles.
        startingEdgeTool = true;
        try {
          await send(EnableDefaultToolsAction.create());
        } finally {
          startingEdgeTool = false;
        }
        if (!gestures?.startEdgeConnect(type, action.args))
          throw new Error("The canvas is not ready to create this relationship.");
        return;
      }
      if (TriggerNodeCreationAction.is(action)) {
        gestures?.cancelGesture();
        creating = true;
        paletteVersion = client.displayedVersion;
        document.getElementById(baseDiv)?.setAttribute("data-palette-tool", "");
      }
      if (EnableDefaultToolsAction.is(action)) gestures?.cancelGesture();
      return send(action);
    },
    async select(ids, options) {
      await afterWorkingRender();
      if (disposed) return;
      if (options?.highlightIds) setHighlights(options.highlightIds);
      const elements = ids
        .map((id) => editor.modelRoot.index.getById(id))
        .filter((element) => element instanceof WorkspaceNode || element instanceof GEdge);
      await send(SelectAction.setSelection(elements.map((element) => element.id)));
      const current = editor.viewport;
      const mount = document.getElementById(baseDiv);
      if (!options?.center || !current || !mount) return;
      const points = elements.flatMap((element) => {
        if (element instanceof GEdge) {
          const segments = routeSegments(router.route(element), edgeRouting(element));
          const middle = segments[Math.floor((segments.length - 1) / 2)];
          return middle ? [routePoint(middle, 0.5)] : [];
        }
        const { x, y, width, height } = element.bounds;
        return [{ x: x + width / 2, y: y + height / 2 }];
      });
      if (!points.length) return;
      const extent = (coordinate: "x" | "y") => {
        const values = points.map((point) => point[coordinate]);
        return (Math.min(...values) + Math.max(...values)) / 2;
      };
      await send(
        SetViewportAction.create(
          current.id,
          {
            zoom: current.zoom,
            scroll: {
              x: extent("x") - mount.clientWidth / (2 * current.zoom),
              y: extent("y") - mount.clientHeight / (2 * current.zoom),
            },
          },
          { animate: options?.animate !== false },
        ),
      );
    },
    setHighlights,
    async setVisibility(ids) {
      visibility.set(ids);
      if (disposed || disconnected || !loaded) return;
      gestures?.cancelGesture();
      visibility.apply(editor.modelRoot);
      const selected = selectionService
        .getSelectedElementIDs()
        .filter((id) => !!editor.modelRoot.index.getById(id));
      await send(SelectAction.setSelection(selected));
      const redraw = { kind: renderGeometryKind, releaseTransientCache: true };
      await send(redraw);
    },
    position(event) {
      const mount = document.getElementById(baseDiv);
      return mount ? canvasPosition(mount, event) : undefined;
    },
    viewport() {
      const mount = document.getElementById(baseDiv),
        current = editor.viewport;
      if (
        disposed ||
        disconnected ||
        !loaded ||
        !mount ||
        !current ||
        current.zoom <= 0 ||
        mount.clientWidth <= 0 ||
        mount.clientHeight <= 0
      )
        return;
      return {
        bounds: {
          x: current.scroll.x,
          y: current.scroll.y,
          width: mount.clientWidth / current.zoom,
          height: mount.clientHeight / current.zoom,
        },
        zoom: current.zoom,
      };
    },
    previewLink(sourceId, targetId, checksum) {
      if (client.displayedVersion?.checksum !== checksum) return [];
      const displayedEndpoint = (id: string): string => {
        if (editor.modelRoot.index.getById(id)) return id;
        const endpoint = decodeEndpointKey(id);
        if (!endpoint?.portId) return id;
        const node = editor.modelRoot.index.getById(nodeKey(endpoint.occurrenceId));
        const entityId = node instanceof WorkspaceNode && node.args?.entityId;
        const entity =
          typeof entityId === "string"
            ? callbacks.getSnapshot?.()?.document.entities[entityId]
            : undefined;
        return node instanceof WorkspaceNode &&
          node.args?.slotDisplay === "collapsed" &&
          entity?.ports?.some((port) => port.id === endpoint.portId)
          ? node.id
          : id;
      };
      sourceId = displayedEndpoint(sourceId);
      targetId = displayedEndpoint(targetId);
      if (!editor.modelRoot.index.getById(sourceId) || !editor.modelRoot.index.getById(targetId))
        return [];
      const guide = Object.assign(new GEdge(), { parent: editor.modelRoot, sourceId, targetId });
      return routeSegments(router.route(guide), true);
    },
    gestureState: () => gestures?.gestureState() ?? "idle",
    cancelGesture: () => gestures?.cancelGesture() ?? false,
    startAutoConnect: () => gestures?.startAutoConnect() ?? false,
    refreshGrid: () => gestures?.refreshGrid(),
    refreshDetails: () => {
      const redraw = { kind: renderGeometryKind, transientOnly: true };
      return disposed ? Promise.resolve() : send(redraw);
    },
    refreshPresentation: () => {
      if (disposed || disconnected || !loaded) return Promise.resolve();
      if (!callbacks.submit)
        return requestModel().then((response) => {
          if (!disposed) return send(response);
        });
      if (!workingSnapshot) return Promise.resolve();
      const generation = ++presentationGeneration;
      const result = new Promise<void>((resolve) =>
        presentationWaiters.add({ generation, resolve }),
      );
      scheduleWorking();
      return result;
    },
    deleteSelectedBend: () => gestures?.deleteSelectedBend() ?? false,
    center() {
      const viewport = editor.viewport;
      const host = document.getElementById(baseDiv);
      if (!viewport || !host) return undefined;
      return {
        x: viewport.scroll.x + host.clientWidth / (2 * viewport.zoom),
        y: viewport.scroll.y + host.clientHeight / (2 * viewport.zoom),
      };
    },
    movementSelection(ids) {
      return containerMovementSelection(ids, editor.modelRoot.children);
    },
    fit(animate = true) {
      const ids = editor.modelRoot.children.flatMap((child) =>
        child instanceof WorkspaceNode
          ? [
              child.id,
              ...child.children
                .filter((item) => item instanceof WorkspacePort)
                .map((item) => item.id),
            ]
          : [],
      );
      if (ids.length) {
        const action: WorkspaceFitToScreenAction = FitToScreenAction.create(ids, {
          padding: 52,
          maxZoom: 1.0,
          animate,
        });
        const host = document.getElementById(baseDiv)?.getBoundingClientRect();
        const panel = document.getElementById("dynamic-layout-panel")?.getBoundingClientRect();
        if (host && panel && panel.width > 0 && panel.height > 0)
          action.obstruction = {
            x: panel.x - host.x,
            y: panel.y - host.y,
            width: panel.width,
            height: panel.height,
          };
        void send(action);
      }
    },
    zoom(multiplier) {
      const current = editor.viewport;
      if (!current) return;
      const zoom = Math.min(4, Math.max(minimumCanvasZoom, current.zoom * multiplier));
      const host = document.getElementById(baseDiv);
      const size = { width: host?.clientWidth ?? 0, height: host?.clientHeight ?? 0 };
      return void send(
        SetViewportAction.create(
          current.id,
          {
            zoom,
            scroll: {
              x: current.scroll.x + (size.width / 2) * (1 / current.zoom - 1 / zoom),
              y: current.scroll.y + (size.height / 2) * (1 / current.zoom - 1 / zoom),
            },
          },
          { animate: false },
        ),
      );
    },
    async dispose() {
      if (disposed) return;
      if (!disconnected && geometry.count) await flushGeometry();
      disposed = true;
      memoryPreviews.dispose();
      settleWorking();
      dispatcher.cancelPending(new Error("The diagram canvas was closed."));
      window.removeEventListener("beforeunload", beforeUnload);
      if (geometryTimer !== undefined) window.clearTimeout(geometryTimer);
      livePositions.clear();
      flushFailed = true;
      rejectOutstanding();
      geometry.disconnect();
      settleGeometry(false);
      gestures?.dispose();
      disposeSlotToggles?.();
      creationOverlay?.dispose();
      deletionOverlay?.dispose();
      mutationPreviews.clear();
      operationBases.clear();
      highlightObserver?.disconnect();
      container.get<GeometryModelViewer>(ModelViewer).dispose();
      notices.dispose();
      root.dispose();
      viewport.dispose();
      selection.dispose();
      if (client.isConnectionActive()) {
        await client.disposeClientSession({ clientSessionId: clientId }).catch(() => undefined);
        await client.stop().catch(() => undefined);
      }
      socket.close();
    },
  };
}

export const canvasActions = {
  select: () => EnableDefaultToolsAction.create(),
  node: (type: string, args?: Args) => TriggerNodeCreationAction.create(nodeType(type), { args }),
  edge: (type: string, args?: Args) => TriggerEdgeCreationAction.create(edgeType(type), { args }),
};
