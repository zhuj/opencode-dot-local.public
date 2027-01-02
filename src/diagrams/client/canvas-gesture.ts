import {
  type Args,
  ChangeBoundsOperation,
  ChangeRoutingPointsOperation,
  CompoundOperation,
  CreateEdgeOperation,
  GEdge,
  type IActionDispatcher,
  type Operation,
  ReconnectEdgeOperation,
  SelectAction,
  SetViewportAction,
  type Viewport,
} from "@eclipse-glsp/client";
import { bodiesOverlap, isContainedMembershipEdge } from "../container-presentation.js";
import type {
  Bounds,
  EdgeLabelPlacement,
  EdgeRouting,
  EdgeType,
  ModelDocument,
  ModelSnapshot,
  Point,
  Profile,
} from "../contracts.js";
import {
  captionAppearanceFromArgs,
  captionPositionFromArgs,
  type EdgeCaption,
  type EdgeLabelAttachment,
  routeCaption,
} from "../edge-labels.js";
import { decodeEndpointKey, edgeKey, edgeType, nodeKey, nodeType } from "../glsp/wire.js";
import { GENERAL_VIEW_TYPE_ID } from "../projections.js";
import { projectRequestedRelationObjects } from "../relation-objects.js";
import {
  type BendDrag,
  beginBendDrag,
  type DisplayedVersion,
  edgeBends,
  guardedArgs,
  moveBend,
  moveBendFrame,
  orthogonalPoints,
} from "./bend-gesture.js";
import {
  AUTO_CONNECTION_TYPE,
  type AutoConnection,
  type AutoConnectionRequest,
  autoEndpoint,
  type ConnectionEndpoint,
  type ConnectionResult,
  type CreateConnection,
  connectionEndpoint,
  creationType,
  existingEndpoints,
  orthogonalConnection,
  orthogonalRun,
  type ReconnectConnection,
  reconnection,
  validateConnection,
} from "./connection-gesture.js";
import { containerLinks, containerMovementSelection } from "./container-layers.js";
import { EdgeDragPreview } from "./edge-drag-preview.js";
import { edgePositionGeometry } from "./edge-layout-geometry.js";
import { edgeRouting, type WorkspaceEdgeRouter } from "./edge-router.js";
import { GestureClickGuard } from "./gesture-click-guard.js";
import { GestureFrame } from "./gesture-frame.js";
import { type GridSettings, moveOffset, nodeCenter, resizeBounds, snapPoint } from "./grid.js";
import {
  beginCaptionSlide,
  type CaptionSlide,
  captionDragMode,
  draggedLabelPlacement,
  slideCaption,
} from "./label-gesture.js";
import { WorkspaceNode } from "./profile-views.js";
import { RouteBoundsCache } from "./route-bounds.js";
import { routePath, routeSegments } from "./routing.js";

export type CanvasGestureState =
  | "idle"
  | "auto-source"
  | "edge-draft"
  | "auto-choice"
  | "reconnect"
  | "marquee"
  | "pan"
  | "move"
  | "bend"
  | "resize"
  | "label";
export interface CanvasContextTarget {
  id?: string;
  position: Point;
  bend?: boolean;
}
export interface ConnectedNodeRequest {
  sourceId: string;
  edgeType: string;
  position: Point;
  routingPoints: Point[];
  routingAnchor?: Point;
  waypoints?: Point[];
  version: DisplayedVersion;
  cloneSourceType: boolean;
  args?: Args;
}

export interface GestureOptions {
  mount: HTMLElement;
  modelId: string;
  viewId: string;
  profile: Profile;
  getSnapshot?(): ModelSnapshot | undefined;
  router: WorkspaceEdgeRouter;
  dispatch: IActionDispatcher["dispatch"];
  /** Resolves after the local geometry is rendered, independently of persistence. */
  dispatchGeometry(operation: Operation): Promise<void>;
  model(): readonly (WorkspaceNode | GEdge)[];
  get(id: string): unknown;
  selected(): string[];
  version(): DisplayedVersion | undefined;
  viewType(): string | undefined;
  viewport(): (Viewport & { id: string }) | undefined;
  paletteActive(): boolean;
  readOnly(): boolean;
  contextMenu?(event: MouseEvent, target: CanvasContextTarget): void;
  openReference?(key: string): void;
  connectionType?(): string | undefined;
  connectionProperties?(type: EdgeType): Promise<Args | undefined>;
  createConnectedNode?(request: ConnectedNodeRequest): Promise<boolean>;
  autoConnection?(request: AutoConnectionRequest): Promise<boolean>;
  grid?(): GridSettings;
  orthogonal?(): boolean;
  connectionShape?(): EdgeRouting;
  gestureChanged?(state: CanvasGestureState): void;
  report(message: string, severity?: string): void;
}

interface PointerStart {
  pointerId: number;
  screen: Point;
  point: Point;
  zoom: number;
  dragged: boolean;
}
interface EditStart extends PointerStart {
  version: DisplayedVersion;
}
interface MoveDrag extends EditStart {
  kind: "move";
  id: string;
  before: string[];
  nodes: { id: string; bounds: Bounds }[];
  anchor: Point;
  edges: { edge: GEdge; source: boolean; target: boolean; preview?: EdgeDragPreview }[];
  preview?: MovePreview;
}
interface MovePreview {
  frames: WorkspaceNode[];
  cards: WorkspaceNode[];
  nodes: Map<string, SVGGElement>;
  stationaryEdges: { edge: GEdge; bounds: Bounds; preview?: EdgeDragPreview }[];
  painted: Set<Element>;
}
interface ResizeDrag extends EditStart {
  kind: "resize";
  id: string;
  bounds: Bounds;
  side: string;
}
interface LinkedEdgePreview {
  previews?: Map<GEdge, EdgeDragPreview>;
  dependants?: GEdge[];
}
interface RouteDrag extends EditStart, LinkedEdgePreview {
  kind: "bend";
  edge: GEdge;
  bend: BendDrag;
  before: string[];
  preview?: EdgeDragPreview;
}
interface LabelDrag extends EditStart, LinkedEdgePreview {
  kind: "label";
  edge: GEdge;
  label: SVGElement;
  slide?: CaptionSlide;
  placement?: EdgeLabelPlacement;
  origin: Point;
}
interface MarqueeDrag extends PointerStart {
  kind: "marquee";
  before: string[];
  preview?: SVGRectElement;
}
interface PanDrag extends PointerStart {
  kind: "pan";
  view: Viewport & { id: string };
  button: number;
  target: Element;
}
interface ConnectionDrag extends PointerStart {
  kind: "edge-draft" | "reconnect";
  sourceClick?: boolean;
}
interface SelectionClick extends PointerStart {
  kind: "select";
  id: string;
  before: string[];
  reason?: string;
  openReference?: boolean;
}
type PointerGesture =
  | MoveDrag
  | ResizeDrag
  | RouteDrag
  | LabelDrag
  | MarqueeDrag
  | PanDrag
  | ConnectionDrag
  | SelectionClick;

interface EndpointHit {
  endpoint: ConnectionEndpoint;
  mark: Element;
  node: Element;
}
interface CheckedEndpoint {
  result?: ConnectionResult;
  task: Promise<ConnectionResult>;
  document?: ModelDocument;
}
interface Draft {
  connection: AutoConnection | CreateConnection | ReconnectConnection;
  version: DisplayedVersion;
  points: Point[];
  phase: "initial" | "continued" | "finishing";
  stop: AbortController;
  checked: Map<string, CheckedEndpoint>;
  sourceHit?: EndpointHit;
  hoverId?: string;
  lastPoint?: Point;
  hit?: EndpointHit;
  /** Properties already collected by an explicit palette tool. */
  creationArgs?: Args;
}
interface SelectedBend {
  id: string;
  index: number;
  point: Point;
  version: DisplayedVersion;
}

const svgNamespace = "http://www.w3.org/2000/svg";
const svg = <K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number> = {},
) => {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
};
const screenPoint = (event: MouseEvent): Point => ({ x: event.clientX, y: event.clientY });
const translated = (point: Point, delta: Point) => ({ x: point.x + delta.x, y: point.y + delta.y });
const hasTravel = (event: MouseEvent, start: PointerStart) =>
  Math.hypot(event.clientX - start.screen.x, event.clientY - start.screen.y) >= 4;
const pointerDelta = (event: MouseEvent, start: PointerStart): Point => ({
  x: (event.clientX - start.screen.x) / start.zoom,
  y: (event.clientY - start.screen.y) / start.zoom,
});
const graphSvg = (mount: HTMLElement) => mount.querySelector<SVGSVGElement>("svg.sprotty-graph");

export function canvasPosition(
  mount: HTMLElement,
  event: Pick<MouseEvent, "clientX" | "clientY">,
): Point | undefined {
  const layer = graphSvg(mount)?.firstElementChild;
  if (!(layer instanceof SVGGraphicsElement)) return undefined;
  const matrix = layer.getScreenCTM();
  if (!matrix) return undefined;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
}

function rectangle(start: Point, end: Point): Bounds {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

function encloses(rect: Bounds, item: Bounds): boolean {
  return (
    item.x >= rect.x &&
    item.y >= rect.y &&
    item.x + item.width <= rect.x + rect.width &&
    item.y + item.height <= rect.y + rect.height
  );
}

function graphId(target: Element): string | undefined {
  return (
    target.closest<SVGElement>("[data-node-id]")?.dataset.nodeId ??
    target.closest<SVGElement>("[data-edge-id]")?.dataset.edgeId
  );
}

function cloneNode(node: Element): Element {
  const clone = node.cloneNode(true) as Element;
  clone.removeAttribute("id");
  clone.removeAttribute("data-gesture-muted");
  clone.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
  return clone;
}

function positionCaptionGhost(ghost: Element, caption: EdgeCaption): void {
  if (caption.transform) ghost.setAttribute("transform", caption.transform);
  else ghost.removeAttribute("transform");
  const text = ghost.matches("text") ? ghost : ghost.querySelector("text");
  if (text) {
    text.setAttribute("x", String(caption.x));
    text.setAttribute("y", String(caption.y));
    text.querySelectorAll("tspan").forEach((line, index) => {
      line.setAttribute("x", String(caption.x));
      line.setAttribute("y", String(caption.y + index * 14));
    });
  }
  const box = ghost.querySelector("[data-edge-caption-box]");
  if (box && caption.box)
    for (const [attribute, value] of Object.entries(caption.box))
      box.setAttribute(attribute, String(value));
}

function toggleSelection(before: string[], ids: string[]): string[] {
  const result = new Set(before);
  for (const id of ids) {
    if (result.has(id)) result.delete(id);
    else result.add(id);
  }
  return [...result];
}

const bendKey = (id: string, index: number): string => `${id}\u0000${index}`;
const endpointSelectionId = (endpoint: ConnectionEndpoint): string => {
  const edgeId = endpoint.node.args?.edgeOccurrenceId;
  return endpoint.node.args?.edgeLabelAnchor === true && typeof edgeId === "string"
    ? edgeKey(edgeId)
    : endpoint.node.id;
};

export function bendDragOperation(
  edge: GEdge,
  points: Point[],
  version: DisplayedVersion,
): ChangeRoutingPointsOperation {
  return ChangeRoutingPointsOperation.create([{ elementId: edge.id, newRoutingPoints: points }], {
    args: {
      ...guardedArgs(version),
      routeMode: "manual",
      // A Smooth caption retains its authored run and signed normal offset as the curve changes.
      ...(edgeRouting(edge) === "smooth" ? {} : { clearLabelPlacement: true }),
    },
  });
}

export function installCanvasGestures(options: GestureOptions) {
  const { mount, router, dispatch } = options;
  const lifetime = new AbortController();
  const captured = { capture: true, signal: lifetime.signal };
  const clicks = new GestureClickGuard();
  let pointer: PointerGesture | undefined;
  let draft: Draft | undefined;
  let autoSource: DisplayedVersion | undefined;
  let sourceType: { type: EdgeType; args?: Args } | undefined;
  let state: CanvasGestureState = "idle";
  let selectedBends: SelectedBend[] = [];
  let pendingBend:
    | { id: string; index: number; points: Point[]; version: DisplayedVersion }
    | undefined;
  let mouseOwner: { pointerId: number; button: number } | undefined;
  let hover: Element | undefined;
  let feedback: Element[] = [];
  const outlines = new Set<Element>();
  const elements = new Map<string, Element>();
  const routeBounds = new RouteBoundsCache();
  let currentGraph: SVGSVGElement | undefined;
  let currentViewport: SVGGraphicsElement | undefined;
  let previewEpoch = 0;
  let viewportFrame = 0;
  const overlay = svg("svg", { class: "gesture-layer", "aria-hidden": "true" });
  const layer = svg("g");
  overlay.append(layer);
  mount.append(overlay);

  function graphElements(): { graph?: SVGSVGElement; viewport?: SVGGraphicsElement } {
    if (!currentGraph?.isConnected || !mount.contains(currentGraph))
      currentGraph = graphSvg(mount) ?? undefined;
    const viewport = currentGraph?.firstElementChild;
    currentViewport = viewport instanceof SVGGraphicsElement ? viewport : undefined;
    return { graph: currentGraph, viewport: currentViewport };
  }

  function positionAt(event: Pick<MouseEvent, "clientX" | "clientY">): Point | undefined {
    const matrix = graphElements().viewport?.getScreenCTM();
    if (!matrix) return undefined;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
  }

  function graphElement(kind: "node" | "edge", id: string): Element | null {
    const key = `${kind}:${id}`,
      previous = elements.get(key),
      graph = graphElements().graph;
    if (previous?.isConnected && graph?.contains(previous)) return previous;
    const element = graph?.querySelector(`[data-${kind}-id="${CSS.escape(id)}"]`) ?? null;
    if (element) elements.set(key, element);
    else elements.delete(key);
    return element;
  }

  function showState(next: CanvasGestureState): void {
    if (state === next) return;
    state = next;
    if (next === "idle") delete mount.dataset.gesture;
    else mount.dataset.gesture = next;
    options.gestureChanged?.(next);
  }

  function fire(action: Parameters<typeof dispatch>[0]): void {
    void dispatch(action).catch((error) =>
      options.report(error instanceof Error ? error.message : "The edit could not be saved."),
    );
  }

  function updateOverlay(): void {
    const { viewport } = graphElements();
    if (!viewport) return;
    const canvasMatrix = viewport.getScreenCTM(),
      overlayMatrix = overlay.getScreenCTM();
    if (!canvasMatrix || !overlayMatrix) return;
    // Both SVGs can have borders or CSS transforms; their client rectangles do
    // not necessarily start at the SVG drawing origin.
    const matrix = overlayMatrix.inverse().multiply(canvasMatrix);
    layer.setAttribute(
      "transform",
      `matrix(${matrix.a},${matrix.b},${matrix.c},${matrix.d},${matrix.e},${matrix.f})`,
    );
  }

  function refreshGrid(): void {
    if (viewportFrame) return;
    viewportFrame = window.requestAnimationFrame(() => {
      viewportFrame = 0;
      if (draft || (pointer && pointer.kind !== "pan" && pointer.kind !== "select"))
        updateOverlay();
      const grid = options.grid?.();
      const viewport = graphElements().viewport;
      const matrix = grid?.visible ? viewport?.getScreenCTM() : undefined;
      mount.toggleAttribute("data-grid-visible", !!matrix);
      if (!matrix || !grid) return;
      const step = grid.size * matrix.a;
      const { left, top } = mount.getBoundingClientRect();
      mount.style.setProperty("--grid-size", `${step}px`);
      mount.style.setProperty(
        "--grid-origin",
        `${matrix.e - left - step / 2}px ${matrix.f - top - step / 2}px`,
      );
    });
  }

  function markSelection(): void {
    const keys = new Set(selectedBends.map((bend) => bendKey(bend.id, bend.index)));
    for (const handle of mount.querySelectorAll<SVGElement>("[data-bend-index]")) {
      const id = graphId(handle);
      handle.toggleAttribute(
        "data-bend-selected",
        !!id && keys.has(bendKey(id, Number(handle.dataset.bendIndex))),
      );
    }
  }

  function clearBends(): void {
    selectedBends = [];
    markSelection();
  }

  function select(ids: string[], bends: SelectedBend[] = []): void {
    selectedBends = bends.filter((bend) => ids.includes(bend.id));
    markSelection();
    fire(SelectAction.setSelection(ids));
  }

  function chooseBend(
    id: string,
    index: number,
    point: Point,
    version: DisplayedVersion,
    additive = false,
  ): void {
    const bend = { id, index, point, version };
    if (!additive) {
      select([id], [bend]);
      return;
    }
    const key = bendKey(id, index);
    const selected = selectedBends.some((item) => bendKey(item.id, item.index) === key);
    const bends = selected
      ? selectedBends.filter((item) => bendKey(item.id, item.index) !== key)
      : [...selectedBends, bend];
    select([...new Set([...options.selected(), id])], bends);
  }

  function clearFeedback(): void {
    feedback.forEach((element) => element.removeAttribute("data-connection-feedback"));
    feedback = [];
  }

  function clearPreview(): void {
    ++previewEpoch;
    layer.replaceChildren();
    outlines.forEach((element) => element.removeAttribute("data-gesture-muted"));
    outlines.clear();
    elements.clear();
    clearFeedback();
  }

  function saveGeometry(operation: Operation): void {
    const epoch = ++previewEpoch;
    // Keep the final pointer preview over the old graphical model until the
    // optimistic model has actually rendered. A newer gesture owns its preview.
    void options
      .dispatchGeometry(operation)
      .catch((error) => {
        options.report(error instanceof Error ? error.message : "The edit could not be saved.");
      })
      .finally(() => {
        if (previewEpoch === epoch) clearPreview();
      });
  }

  function mute(element: Element | null, mode: "" | "hidden" | "covered" = ""): void {
    if (!element) return;
    if (element.getAttribute("data-gesture-muted") !== mode)
      element.setAttribute("data-gesture-muted", mode);
    outlines.add(element);
  }

  function stopDraft(): void {
    const current = draft;
    draft = undefined;
    current?.stop.abort();
    clearPreview();
    showState("idle");
  }

  function cancel(): boolean {
    const active = !!autoSource || !!draft || !!pointer;
    if (pointer) clicks.invalidate();
    pointerFrames.cancel();
    autoSource = undefined;
    sourceType = undefined;
    pointer = undefined;
    pendingBend = undefined;
    stopDraft();
    return active;
  }

  function focusGraph(): void {
    const graph = graphElements().graph;
    graph?.setAttribute("tabindex", "0");
    graph?.focus({ preventScroll: true });
  }

  function startAutoConnect(): boolean {
    const version = options.version();
    if (!version || options.readOnly() || options.paletteActive() || !options.autoConnection)
      return false;
    cancel();
    autoSource = version;
    showState("auto-source");
    focusGraph();
    return true;
  }

  function startEdgeConnect(type: EdgeType, args?: Args): boolean {
    const version = options.version();
    if (!version || options.readOnly() || options.paletteActive()) return false;
    cancel();
    autoSource = version;
    sourceType = { type, args };
    showState("auto-source");
    focusGraph();
    return true;
  }

  function ownPointer(event: PointerEvent): void {
    mouseOwner = { pointerId: event.pointerId, button: event.button };
    event.preventDefault();
  }

  // GLSP's default tools listen for compatibility mouse events. Only clicks
  // from clean pointer sequences may reach the editor's ordinary command UI.
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.isPrimary && event.button === 0) clicks.pointerDown();
    },
    captured,
  );
  const suppressGestureClick = (event: MouseEvent): void => {
    if (event.button !== 0 || !(event.target instanceof Node) || !mount.contains(event.target))
      return;
    const suppress =
      event.type === "click"
        ? clicks.suppressClick(event.detail)
        : clicks.suppressDoubleClick(event.detail);
    if (!suppress) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  // Capture above canvas-host: its double-click command listener runs before
  // listeners on this mount, and a drag preview can retarget the click to SVG.
  window.addEventListener("click", suppressGestureClick, captured);
  window.addEventListener("dblclick", suppressGestureClick, captured);
  window.addEventListener(
    "mousedown",
    (event) => {
      if (mouseOwner?.button === event.button) event.stopImmediatePropagation();
    },
    captured,
  );
  window.addEventListener(
    "mousemove",
    (event) => {
      if (mouseOwner && event.buttons) event.stopImmediatePropagation();
    },
    captured,
  );
  window.addEventListener(
    "mouseup",
    (event) => {
      if (mouseOwner?.button !== event.button) return;
      event.stopImmediatePropagation();
      mouseOwner = undefined;
    },
    captured,
  );
  function releaseMouseOwner(event: PointerEvent): void {
    const owner = mouseOwner;
    if (owner?.pointerId !== event.pointerId) return;
    window.setTimeout(() => {
      if (mouseOwner === owner) mouseOwner = undefined;
    }, 0);
  }

  function nearestCandidate(
    target: Element,
    position: Point,
  ): { mark: Element; point: Point } | undefined {
    const node = target.closest<SVGGElement>(".workspace-node");
    if (!node) return undefined;
    const id = node.dataset.nodeId;
    const model = id && options.get(id);
    if (!(model instanceof WorkspaceNode)) return undefined;
    const zoom = options.viewport()?.zoom ?? 1;
    let closest: { mark: Element; point: Point } | undefined;
    let distance = 7 / zoom;
    for (const mark of node.querySelectorAll<SVGCircleElement>(".connection-candidate")) {
      const point = {
        x: model.bounds.x + mark.cx.baseVal.value,
        y: model.bounds.y + mark.cy.baseVal.value,
      };
      const gap = Math.hypot(position.x - point.x, position.y - point.y);
      if (gap >= distance) continue;
      closest = { mark, point };
      distance = gap;
    }
    return closest;
  }

  function endpointHit(
    target: Element | null,
    position: Point,
    requireCandidate = false,
  ): EndpointHit | undefined {
    if (!target || !mount.contains(target)) return undefined;
    const label = target.closest<SVGElement>("[data-edge-label-endpoint]");
    if (label) {
      // Ordinary caption drags keep moving the label. A dedicated handle (or
      // the Auto edge tool) makes the same caption available as an endpoint.
      if (requireCandidate && !label.hasAttribute("data-edge-label-connect")) return undefined;
      const key = label.dataset.edgeLabelEndpoint;
      const endpoint = key && connectionEndpoint(options.get(key));
      const edge = label.closest("[data-edge-id]");
      return endpoint && edge ? { endpoint, mark: label, node: edge } : undefined;
    }
    const node = target.closest<SVGGElement>(".workspace-node");
    if (!node?.dataset.nodeId) return undefined;
    const port = target.closest<SVGGElement>(".workspace-port");
    if (port?.dataset.portKey) {
      const endpoint = connectionEndpoint(options.get(port.dataset.portKey));
      if (endpoint) return { endpoint, mark: port, node };
    }
    const candidate = nearestCandidate(target, position);
    if (requireCandidate && !candidate) return undefined;
    const endpoint = connectionEndpoint(
      options.get(node.dataset.nodeId),
      candidate?.point ?? position,
    );
    return endpoint && { endpoint, mark: candidate?.mark ?? node, node };
  }

  function labelConnectionTarget(
    event: MouseEvent,
    target: Element | null,
    allowCaption: boolean,
  ): Element | null {
    if (!target || !mount.contains(target) || !target.matches(".link-hit, .link-route"))
      return target;
    // Connected edges end at the label, so their later hit strokes may cover
    // its join. Look through route strokes only; cards and explicit editing
    // controls still own their visible area.
    for (const hit of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (!mount.contains(hit)) continue;
      if (hit.closest(".workspace-node, [data-bend-index], [data-endpoint]")) return target;
      const label = hit.closest<SVGElement>("[data-edge-label-endpoint]");
      if (!label) continue;
      if (!allowCaption && !label.hasAttribute("data-edge-label-connect")) return target;
      const key = label.dataset.edgeLabelEndpoint;
      return key && connectionEndpoint(options.get(key)) ? label : target;
    }
    return target;
  }

  function check(
    current: Draft,
    connection: CreateConnection | ReconnectConnection,
    endpoint: ConnectionEndpoint,
  ): CheckedEndpoint {
    const working = options.getSnapshot?.();
    const previous = current.checked.get(endpoint.id);
    if (previous && previous.document === working?.document) return previous;
    const checked: CheckedEndpoint = {
      document: working?.document,
      task: validateConnection(
        options.modelId,
        options.viewId,
        connection,
        endpoint,
        current.version,
        current.stop.signal,
        working,
        options.profile,
      ).catch(() => ({ allowed: false, reason: "The connection could not be checked." })),
    };
    current.checked.set(endpoint.id, checked);
    void checked.task.then((result) => {
      checked.result = result;
      if (draft === current && current.hoverId === endpoint.id) paintConnection(current);
    });
    return checked;
  }

  function indicate(hit: EndpointHit, status: string): void {
    for (const element of new Set([hit.node, hit.mark])) {
      element.setAttribute("data-connection-feedback", status);
      feedback.push(element);
    }
  }

  function paintConnection(current: Draft): void {
    updateOverlay();
    clearFeedback();
    const { connection, hit, lastPoint: point } = current;
    if (current.sourceHit) indicate(current.sourceHit, "picked");
    if (!point) return;
    const checked = hit && connection.kind !== "auto" && check(current, connection, hit.endpoint);
    const validity = checked
      ? checked.result
        ? checked.result.allowed
          ? "allowed"
          : "disallowed"
        : "checking"
      : hit && connection.kind === "auto"
        ? "candidate"
        : undefined;
    if (hit && validity) indicate(hit, validity);
    const target = hit?.endpoint;
    let positions: Point[];
    let smooth: boolean | import("../contracts.js").EdgeRouting;
    if (connection.kind === "reconnect") {
      const { edge, side } = connection;
      const existing = router.route(edge);
      const parent = edge.parent;
      const otherSide = side === "source" ? "target" : "source";
      const toward =
        existing.length > 2
          ? existing[side === "source" ? 1 : existing.length - 2]
          : router.endpointCenters(edge)?.[otherSide];
      const end =
        (target && toward && router.draftLabelAnchor(target.element, toward, parent)) ??
        target?.point ??
        point;
      positions = side === "source" ? [end, ...existing.slice(1)] : [...existing.slice(0, -1), end];
      const other = edge[otherSide];
      if (other && positions.length === 2) {
        const anchor = router.draftLabelAnchor(other, target?.anchor ?? point, parent);
        if (anchor) positions[side === "source" ? 1 : 0] = anchor;
      }
      mute(graphElement("edge", connection.edge.id));
      smooth = edgeRouting(connection.edge);
    } else {
      const source = connection.endpoint;
      const orthogonal = options.orthogonal?.() ?? false;
      const bends =
        orthogonal && target
          ? orthogonalConnection(source, target, current.points, options.grid?.())
          : creationPoints(current, source, point, orthogonal);
      // The preview edge never enters the GLSP model. It supplies the same anchor geometry as a saved edge.
      const guide = Object.assign(new GEdge(), {
        parent: source.node.parent,
        sourceId: source.id,
        targetId: target?.id ?? "",
      });
      positions = target
        ? router.routeWithBends(guide, bends)
        : [
            router.draftLabelAnchor(source.element, bends[0] ?? point, source.node.parent) ??
              router.getTranslatedAnchor(
                source.element,
                bends[0] ?? point,
                source.node.parent,
                guide,
              ),
            ...bends,
            point,
          ];
      smooth = options.connectionShape?.() ?? (orthogonal ? "orthogonal-rounded" : "smooth");
    }
    const path = svg("path", {
      class: "gesture-connector",
      d: routePath(routeSegments(positions, smooth)),
    });
    if (validity) path.setAttribute("data-connection-feedback", validity);
    const radius = 3.5 / (options.viewport()?.zoom ?? 1);
    layer.replaceChildren(
      path,
      ...current.points.map((knot) =>
        svg("circle", { class: "gesture-knot", cx: knot.x, cy: knot.y, r: radius }),
      ),
    );
  }

  function trackConnection(
    current: Draft,
    target: Element | null,
    position: Point,
  ): EndpointHit | undefined {
    current.lastPoint = position;
    current.hit = endpointHit(target, position);
    current.hoverId = current.hit?.endpoint.id;
    paintConnection(current);
    return current.hit;
  }

  function beginDraft(
    connection: Draft["connection"],
    version: DisplayedVersion,
    sourceHit?: EndpointHit,
  ): Draft {
    const current: Draft = {
      connection,
      version,
      phase: "initial",
      points: [],
      stop: new AbortController(),
      checked: new Map(),
      sourceHit,
    };
    draft = current;
    return current;
  }

  async function creationArgs(
    type: EdgeType,
    version: DisplayedVersion,
    supplied?: Args,
  ): Promise<Args | undefined> {
    const args: Args = { ...supplied, ...guardedArgs(version) };
    args.routeMode = "auto";
    const needsProperties = Object.values(type.properties ?? {}).some(
      (property) => property.required && property.default === undefined,
    );
    if (!needsProperties || supplied?.properties !== undefined) return args;
    if (!options.connectionProperties) {
      options.report(
        `Choose ${type.label} from the palette to enter its required fields.`,
        "WARNING",
      );
      return undefined;
    }
    const entered = await options.connectionProperties(type);
    return entered && { ...entered, ...args };
  }

  function creationPoints(
    current: Draft,
    source: ConnectionEndpoint,
    target: Point,
    orthogonal: boolean,
  ): Point[] {
    if (!orthogonal) return current.points;
    const grid = options.grid?.();
    if (grid?.enabled && !current.points.length)
      return orthogonalRun(source.anchor, target, 0, 0, grid);
    return orthogonalPoints([source.anchor, ...current.points, target]).slice(1, -1);
  }

  async function finishConnectedNode(
    current: Draft,
    position: Point,
    cloneSourceType: boolean,
  ): Promise<void> {
    const connection = current.connection;
    if (connection.kind !== "create" || !options.createConnectedNode) return;
    current.phase = "finishing";
    const args = await creationArgs(connection.type, current.version, current.creationArgs);
    if (draft !== current) return;
    if (!args) {
      stopDraft();
      return;
    }
    const orthogonal = options.orthogonal?.() ?? false;
    const routingPoints = current.points.length
      ? creationPoints(current, connection.endpoint, position, orthogonal)
      : [];
    if (current.points.length) args.routeMode = "manual";
    if (routingPoints.length > 128) {
      current.phase = "continued";
      options.report("Remove some bends before finishing this connection.", "WARNING");
      return;
    }
    const routeAnchor =
      orthogonal && current.points.length && options.grid?.().enabled
        ? { routingAnchor: connection.endpoint.anchor, waypoints: current.points }
        : undefined;
    const success = await options.createConnectedNode({
      sourceId: connection.endpoint.id,
      edgeType: connection.type.id,
      position,
      routingPoints,
      ...routeAnchor,
      version: current.version,
      cloneSourceType,
      args,
    });
    if (draft !== current) return;
    if (success) stopDraft();
    else current.phase = "continued";
  }

  async function finishConnection(
    current: Draft,
    hit: EndpointHit,
    event: MouseEvent,
  ): Promise<void> {
    const connection = current.connection;
    current.phase = "finishing";
    if (connection.kind === "auto") {
      const source = connection.endpoint;
      const target = hit.endpoint;
      const orthogonal = options.orthogonal?.();
      const routingPoints =
        current.points.length && orthogonal
          ? orthogonalConnection(source, target, current.points, options.grid?.())
          : current.points;
      if (routingPoints.length > 128) {
        current.phase = "continued";
        options.report("Remove some bends before finishing this connection.", "WARNING");
        return;
      }
      showState("auto-choice");
      await options.autoConnection?.({
        source: autoEndpoint(source),
        target: autoEndpoint(target),
        routingPoints,
        routeMode: current.points.length ? "manual" : "auto",
        position: { clientX: event.clientX, clientY: event.clientY },
        version: current.version,
        signal: current.stop.signal,
      });
      if (draft === current) stopDraft();
      return;
    }
    const validity = await check(current, connection, hit.endpoint).task;
    if (draft !== current) return;
    if (!validity.allowed) {
      options.report(validity.reason ?? "This connection is unavailable.", "WARNING");
      if (connection.kind === "reconnect") stopDraft();
      else current.phase = "continued";
      return;
    }
    const { source, target } = existingEndpoints(connection, hit.endpoint);
    if (connection.kind === "create") {
      const args = await creationArgs(connection.type, current.version, current.creationArgs);
      if (draft !== current) return;
      if (!args) {
        stopDraft();
        return;
      }
      const latest = await check(current, connection, hit.endpoint).task;
      if (draft !== current) return;
      if (!latest.allowed) {
        options.report(latest.reason ?? "This connection is unavailable.", "WARNING");
        current.phase = "continued";
        return;
      }
      const points =
        current.points.length && options.orthogonal?.()
          ? orthogonalConnection(source, target, current.points, options.grid?.())
          : current.points;
      if (points.length > 128) {
        current.phase = "continued";
        options.report("Remove some bends before finishing this connection.", "WARNING");
        return;
      }
      if (points.length) {
        args.routingPoints = JSON.stringify(points);
        args.routeMode = "manual";
      }
      stopDraft();
      fire(
        CreateEdgeOperation.create({
          elementTypeId: edgeType(connection.type.id),
          sourceElementId: source.id,
          targetElementId: target.id,
          args,
        }),
      );
    } else {
      stopDraft();
      if (source.id !== connection.source.id || target.id !== connection.target.id) {
        fire(
          ReconnectEdgeOperation.create({
            edgeElementId: connection.edge.id,
            sourceElementId: source.id,
            targetElementId: target.id,
            args: guardedArgs(current.version),
          }),
        );
      }
    }
  }

  function moveStart(
    node: WorkspaceNode,
    start: PointerStart,
    version: DisplayedVersion,
    before: string[],
    additive: boolean,
    frameOnly = false,
  ): MoveDrag {
    const selected = frameOnly
      ? [node.id]
      : before.includes(node.id)
        ? before
        : additive
          ? [...before, node.id]
          : [node.id];
    const ids = frameOnly ? selected : containerMovementSelection(selected, options.model());
    if (!before.includes(node.id) || frameOnly)
      select(selected, additive && !frameOnly ? selectedBends : []);
    const nodes = ids.flatMap((id) => {
      const item = options.get(id);
      return item instanceof WorkspaceNode && item.args?.edgeLabelAnchor !== true
        ? [{ id, bounds: { ...item.bounds } }]
        : [];
    });
    const moving = new Set(nodes.map((item) => item.id));
    const modelEdges = options.model().filter((item): item is GEdge => item instanceof GEdge);
    const edges = router.affectedByNodes(modelEdges, moving).map((item) => {
      const source = moving.has(connectionEndpoint(item.source)?.node.id ?? "");
      const target = moving.has(connectionEndpoint(item.target)?.node.id ?? "");
      return { edge: item, source, target };
    });
    return {
      ...start,
      kind: "move",
      version,
      id: node.id,
      before,
      nodes,
      edges,
      anchor: nodeCenter(node.bounds),
    };
  }

  function previewMove(gesture: MoveDrag, delta: Point): void {
    const moving = new Set(gesture.nodes.map((node) => node.id));
    const previewRoutes = router.routesWithMovedNodes(
      gesture.edges.map((item) => item.edge),
      moving,
      delta,
    );
    if (!gesture.preview) {
      const model = options.model(),
        affected = new Set(gesture.edges.map((item) => item.edge));
      const nodes = model.filter(
        (item): item is WorkspaceNode =>
          item instanceof WorkspaceNode && item.args?.edgeLabelAnchor !== true,
      );
      const movesFrame = nodes.some(
        (node) => moving.has(node.id) && node.args?.groupFrame === true,
      );
      gesture.preview = {
        frames: nodes
          .filter((node) => node.args?.groupFrame === true)
          .sort(
            (a, b) =>
              b.bounds.width * b.bounds.height - a.bounds.width * a.bounds.height ||
              a.id.localeCompare(b.id),
          ),
        cards: nodes.filter((node) => node.args?.groupFrame !== true),
        nodes: new Map(),
        painted: new Set(),
        stationaryEdges: !movesFrame
          ? []
          : model.flatMap((edge) => {
              if (
                !(edge instanceof GEdge) ||
                affected.has(edge) ||
                edge.args?.membershipHidden === true
              )
                return [];
              const original = graphElement("edge", edge.id);
              if (!(original instanceof SVGGraphicsElement)) return [];
              // Measure once per gesture, including captions and markers, in model coordinates.
              const bounds = original.getBBox();
              return [
                {
                  edge,
                  bounds: {
                    x: bounds.x - 3,
                    y: bounds.y - 3,
                    width: bounds.width + 6,
                    height: bounds.height + 6,
                  },
                },
              ];
            }),
      };
    }
    const scene = gesture.preview,
      painted = new Set<Element>();
    const frames = svg("g", { "data-gesture-layer": "frames" }),
      edges = svg("g", { "data-gesture-layer": "edges" });
    const cards = svg("g", { "data-gesture-layer": "cards" }),
      backgrounds: Bounds[] = [],
      foregroundBounds: Bounds[] = [];
    const cover = (original: Element | null, node = false): void => {
      if (original) {
        mute(original, node ? "covered" : "hidden");
        painted.add(original);
      }
    };
    const movedBounds = (node: WorkspaceNode): Bounds =>
      moving.has(node.id) ? { ...node.bounds, ...translated(node.bounds, delta) } : node.bounds;
    const copyNode = (node: WorkspaceNode, into: SVGGElement): void => {
      const original = graphElement("node", node.id);
      if (!original) return;
      let copy = scene.nodes.get(node.id);
      if (!copy) {
        copy = svg("g");
        copy.append(cloneNode(original));
        scene.nodes.set(node.id, copy);
      }
      copy.setAttribute(
        "transform",
        moving.has(node.id) ? `translate(${delta.x} ${delta.y})` : "translate(0 0)",
      );
      into.append(copy);
      cover(original, true);
    };
    // Outer frames precede nested frames. Stationary frames covered by a moved
    // background must also be repainted here, never above their connections.
    for (const node of scene.frames) {
      if (!moving.has(node.id) && !backgrounds.some((bounds) => bodiesOverlap(bounds, node.bounds)))
        continue;
      copyNode(node, frames);
      backgrounds.push(movedBounds(node));
    }
    foregroundBounds.push(...backgrounds);
    const hasMember = (ownerId: string, memberId: string): boolean => {
      const owner = options.get(nodeKey(ownerId)),
        member = options.get(nodeKey(memberId));
      return (
        owner instanceof WorkspaceNode &&
        member instanceof WorkspaceNode &&
        containerLinks(owner.args?.containerMembers).includes(memberId) &&
        encloses(movedBounds(owner), movedBounds(member))
      );
    };
    for (const item of gesture.edges) {
      const { edge } = item;
      const owner = edge.args?.membershipOwner;
      const membership = owner === "source" || owner === "target";
      cover(graphElement("edge", edge.id));
      if (membership) {
        const from = decodeEndpointKey(edge.sourceId),
          to = decodeEndpointKey(edge.targetId);
        if (
          from &&
          to &&
          isContainedMembershipEdge(from.occurrenceId, to.occurrenceId, owner, hasMember)
        )
          continue;
      }
      const geometry = edgePositionGeometry(edge, previewRoutes.get(edge) ?? router.route(edge));
      const preview = (item.preview ??= new EdgeDragPreview(edge));
      preview.update(geometry);
      edges.append(preview.element);
      const bounds = routeBounds.get(edge, geometry.path);
      if (bounds)
        foregroundBounds.push({
          x: bounds.x - 16,
          y: bounds.y - 16,
          width: bounds.width + 32,
          height: bounds.height + 32,
        });
    }
    // The overlay sits above the entire canvas: keep even unrelated stationary
    // routes visible when a dragged frame passes over them.
    for (const item of scene.stationaryEdges) {
      if (!backgrounds.some((bounds) => bodiesOverlap(bounds, item.bounds))) continue;
      if (!item.preview) {
        item.preview = new EdgeDragPreview(item.edge);
        item.preview.update(edgePositionGeometry(item.edge, router.route(item.edge)));
      }
      edges.append(item.preview.element);
      foregroundBounds.push(item.bounds);
      cover(graphElement("edge", item.edge.id));
    }
    for (const node of scene.cards) {
      if (
        !moving.has(node.id) &&
        !foregroundBounds.some((bounds) => bodiesOverlap(bounds, node.bounds))
      )
        continue;
      copyNode(node, cards);
      // Repaint later overlapping cards too, so lifting one card into the overlay
      // cannot reverse the original scene order (including overlap chains).
      foregroundBounds.push(movedBounds(node));
    }
    for (const original of scene.painted)
      if (!painted.has(original)) {
        original.removeAttribute("data-gesture-muted");
        outlines.delete(original);
      }
    scene.painted = painted;
    layer.replaceChildren(frames, edges, cards);
  }

  function previewLabelDependants(
    gesture: LinkedEdgePreview & { edge: GEdge },
    movement: Point | EdgeLabelAttachment,
  ): Element[] {
    if (!gesture.dependants) {
      const model = options.model();
      const anchors = new Set(
        model
          .filter(
            (item): item is WorkspaceNode =>
              item instanceof WorkspaceNode &&
              item.args?.edgeLabelAnchor === true &&
              item.args.edgeOccurrenceId === gesture.edge.args?.occurrenceId,
          )
          .map((item) => item.id),
      );
      const edges = model.filter((item): item is GEdge => item instanceof GEdge);
      gesture.dependants = router
        .affectedByNodes(edges, anchors)
        .filter((edge) => edge !== gesture.edge && edge.args?.membershipHidden !== true);
    }
    if (!gesture.dependants.length) return [];
    const previews = (gesture.previews ??= new Map<GEdge, EdgeDragPreview>());
    const routes = router.routesWithMovedLabel(gesture.dependants, gesture.edge, movement);
    return gesture.dependants.map((edge) => {
      let preview = previews.get(edge);
      if (!preview) {
        preview = new EdgeDragPreview(edge);
        previews.set(edge, preview);
      }
      preview.update(edgePositionGeometry(edge, routes.get(edge) ?? router.route(edge)));
      mute(graphElement("edge", edge.id), "hidden");
      return preview.element;
    });
  }

  function moveOperation(
    gesture: MoveDrag,
    offset: Point,
    grid?: GridSettings,
  ): Operation | undefined {
    if (!offset.x && !offset.y) return;
    clearBends();
    const newBounds = gesture.nodes.map(({ id, bounds }) => ({
      elementId: id,
      newSize: { width: bounds.width, height: bounds.height },
      newPosition: translated(bounds, offset),
    }));
    const routes = gesture.edges
      .filter(
        ({ edge, source, target }) =>
          source && target && edge.args?.membershipHidden !== true && edge.routingPoints.length > 0,
      )
      .map(({ edge }) => ({
        elementId: edge.id,
        newRoutingPoints: edge.routingPoints.map((point) => translated(point, offset)),
      }));
    const args = { ...guardedArgs(gesture.version), ...(grid?.enabled ? { gridSnap: true } : {}) };
    const bounds = ChangeBoundsOperation.create(newBounds);
    bounds.args = args;
    return routes.length
      ? CompoundOperation.create([bounds, ChangeRoutingPointsOperation.create(routes)], { args })
      : bounds;
  }

  function marqueeSelection(start: Point, end: Point): { ids: string[]; bends: SelectedBend[] } {
    const rect = rectangle(start, end);
    const version = options.version();
    const bends: SelectedBend[] = [];
    const ids = options.model().flatMap((item) => {
      if (item instanceof WorkspaceNode)
        return item.args?.edgeLabelAnchor !== true && encloses(rect, item.bounds) ? [item.id] : [];
      if (item.args?.membershipHidden === true) return [];
      const bounds = routeBounds.get(item, edgePositionGeometry(item, router.route(item)).path);
      const enclosing = bounds && encloses(rect, bounds);
      const contained = version
        ? edgeBends(item, router).flatMap((point, index) =>
            encloses(rect, { ...point, width: 0, height: 0 })
              ? [{ id: item.id, index, point, version }]
              : [],
          )
        : [];
      bends.push(...contained);
      return enclosing || contained.length ? [item.id] : [];
    });
    return { ids, bends };
  }

  function bendAt(target: Element): { edge: GEdge; index: number } | undefined {
    const mark = target.closest<SVGElement>("[data-bend-index]");
    const index = Number(mark?.dataset.bendIndex);
    const id = mark && graphId(mark);
    const edge = id && options.get(id);
    return edge instanceof GEdge && Number.isInteger(index) ? { edge, index } : undefined;
  }

  function contextMenu(event: MouseEvent, target: Element, position: Point): void {
    const found = bendAt(target);
    const version = options.version();
    const point = found && edgeBends(found.edge, router)[found.index];
    if (found && point && version) chooseBend(found.edge.id, found.index, point, version);
    options.contextMenu?.(event, { id: graphId(target), position, bend: !!found });
  }

  function explicitSelectedTarget(event: MouseEvent): Element | undefined {
    const selected = new Set(options.selected());
    if (![...selected].some((id) => options.get(id) instanceof GEdge)) return undefined;
    // A later edge's wide transparent hit stroke can cover an explicit handle
    // or caption. Prefer selected controls without reordering the GLSP model.
    for (const hit of document.elementsFromPoint(event.clientX, event.clientY)) {
      const control = hit.closest<SVGElement>(
        "[data-bend-index], [data-endpoint], [data-edge-label]",
      );
      const id = control && graphId(control);
      if (control && mount.contains(control) && id && selected.has(id)) return control;
    }
  }

  mount.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || pointer || options.paletteActive()) return;
      pointerFrames.cancel();
      pendingBend = undefined;
      elements.clear();
      const originalTarget =
        !autoSource && !draft ? (explicitSelectedTarget(event) ?? event.target) : event.target;
      const target =
        originalTarget instanceof Element && event.button === 0 && !event.shiftKey
          ? labelConnectionTarget(event, originalTarget, !!autoSource || !!draft || event.altKey)
          : originalTarget;
      const point = positionAt(event);
      if (!(target instanceof Element) || !target.closest("svg.sprotty-graph") || !point) return;
      const start = {
        pointerId: event.pointerId,
        screen: screenPoint(event),
        point,
        zoom: options.viewport()?.zoom ?? 1,
        dragged: false,
      };
      const past = options.selected();
      const version = options.version();
      const id = graphId(target);
      const item = id && options.get(id);
      if (autoSource) {
        if (event.button === 2) {
          ownPointer(event);
          cancel();
          return;
        }
        if (event.button !== 0) return;
        ownPointer(event);
        const hit = endpointHit(target, point);
        if (hit) {
          if (
            sourceType &&
            !creationType(
              options.profile,
              options.viewType() ?? GENERAL_VIEW_TYPE_ID,
              hit.endpoint,
              sourceType.type.id,
            )
          ) {
            options.report(`${sourceType.type.label} cannot start at this endpoint.`, "WARNING");
            return;
          }
          const current = beginDraft(
            sourceType
              ? { kind: "create", endpoint: hit.endpoint, type: sourceType.type }
              : { kind: "auto", endpoint: hit.endpoint },
            autoSource,
            hit,
          );
          current.creationArgs = sourceType?.args;
          autoSource = undefined;
          sourceType = undefined;
          pointer = { ...start, kind: "edge-draft", sourceClick: true };
          focusGraph();
        }
        return;
      }
      if (draft) {
        if (event.button === 2) {
          ownPointer(event);
          if (draft.phase === "finishing") {
            if (draft.connection.kind === "auto") stopDraft();
            return;
          }
          if (draft.points.length) {
            draft.points.pop();
            paintConnection(draft);
          } else stopDraft();
          return;
        }
        if (event.button === 0) {
          ownPointer(event);
          if (draft.phase === "continued") pointer = { ...start, kind: "edge-draft" };
        }
        return;
      }
      if (event.button === 2 || (event.button === 0 && !id && (event.ctrlKey || event.metaKey))) {
        const view = options.viewport();
        if (view)
          pointer = {
            ...start,
            kind: "pan",
            view: { id: view.id, zoom: view.zoom, scroll: { ...view.scroll } },
            button: event.button,
            target,
          };
      } else if (event.button === 0) {
        const resize = target.closest<SVGElement>(".sprotty-resize-handle");
        const endpoint = target.closest<SVGElement>("[data-endpoint]")?.dataset.endpoint;
        const bend = bendAt(target);
        const label = target.closest<SVGElement>("[data-edge-label]");
        const labelAction = label && captionDragMode(event, /Mac/i.test(navigator.platform));
        const captionStart = labelAction === "connect";
        const candidate =
          !event.shiftKey &&
          !resize &&
          !endpoint &&
          !bend &&
          endpointHit(target, point, !captionStart);
        const editable = version && !options.readOnly();
        if (
          (event.ctrlKey || event.metaKey) &&
          !resize &&
          item instanceof WorkspaceNode &&
          item.args?.special === "view" &&
          options.openReference
        ) {
          pointer = { ...start, kind: "select", id: item.id, before: past, openReference: true };
        } else if (resize && item instanceof WorkspaceNode && editable && resize.dataset.kind) {
          pointer = {
            ...start,
            version,
            kind: "resize",
            id: item.id,
            bounds: { ...item.bounds },
            side: resize.dataset.kind,
          };
        } else if (
          item instanceof GEdge &&
          (endpoint === "source" || endpoint === "target") &&
          editable
        ) {
          const reconnect = reconnection(options.profile, item, endpoint);
          if (reconnect) {
            beginDraft(reconnect, version);
            pointer = { ...start, kind: "reconnect" };
          }
        } else if (candidate && editable) {
          const preferred = options.connectionType?.();
          const automatic = preferred === AUTO_CONNECTION_TYPE && !!options.autoConnection;
          const type = automatic
            ? undefined
            : creationType(
                options.profile,
                options.viewType() ?? GENERAL_VIEW_TYPE_ID,
                candidate.endpoint,
                preferred,
              );
          if (automatic || type) {
            if (type) beginDraft({ kind: "create", endpoint: candidate.endpoint, type }, version);
            else beginDraft({ kind: "auto", endpoint: candidate.endpoint }, version, candidate);
            pointer = { ...start, kind: "edge-draft" };
          } else {
            const selectedType = options.profile.edgeTypes.find((item) => item.id === preferred);
            const item =
              candidate.endpoint.node.args?.edgeLabelAnchor === true
                ? "relationship label"
                : candidate.endpoint.portId
                  ? "port"
                  : "node";
            pointer = {
              ...start,
              kind: "select",
              id: endpointSelectionId(candidate.endpoint),
              before: past,
              reason: selectedType
                ? `${selectedType.label} cannot start at this ${item}.`
                : `No relationship can start at this ${item}.`,
            };
          }
        } else if (item instanceof WorkspaceNode && editable) {
          pointer = moveStart(
            item,
            start,
            version,
            past,
            event.shiftKey,
            event.altKey && item.args?.container === true,
          );
        } else if (item instanceof GEdge && editable && label) {
          const points = router.route(item);
          const caption = edgePositionGeometry(item, points).caption;
          if (caption) {
            const routing = edgeRouting(item);
            const origin =
              routing === "smooth"
                ? caption.center
                : { x: caption.x, y: caption.y + (caption.lines.length - 1) * 14 };
            const slide =
              labelAction === "slide"
                ? beginCaptionSlide(
                    points,
                    {
                      routing,
                      placement: captionPositionFromArgs(item.args ?? {}),
                    },
                    origin,
                  )
                : undefined;
            if (labelAction === "slide" && !slide) {
              pointer = { ...start, kind: "select", id: item.id, before: past };
            } else pointer = { ...start, version, kind: "label", edge: item, label, origin, slide };
          } else pointer = { ...start, kind: "select", id: item.id, before: past };
        } else if (
          item instanceof GEdge &&
          editable &&
          (!event.shiftKey || bend) &&
          !target.closest("[data-edge-label]")
        ) {
          const route = beginBendDrag(item, router, point, bend?.index);
          if (route)
            pointer = { ...start, kind: "bend", edge: item, bend: route, version, before: past };
        } else if (id) pointer = { ...start, kind: "select", id, before: past };
        else pointer = { ...start, kind: "marquee", before: past };
      }
      if (!pointer) return;
      ++previewEpoch;
      ownPointer(event);
      if (event.button === 0) focusGraph();
    },
    captured,
  );

  function previewPointer(event: PointerEvent): void {
    const current = pointer;
    // Panning needs screen deltas only. Reading SVG matrices/hit geometry on
    // every move would flush pending browser layout before the next frame.
    if (current?.kind === "pan") {
      if (event.pointerId !== current.pointerId || (!current.dragged && !hasTravel(event, current)))
        return;
      current.dragged = true;
      showState("pan");
      const offset = pointerDelta(event, current),
        view = current.view;
      fire(
        SetViewportAction.create(
          view.id,
          { zoom: view.zoom, scroll: { x: view.scroll.x - offset.x, y: view.scroll.y - offset.y } },
          { animate: false },
        ),
      );
      return;
    }
    // The browser has already hit-tested an uncaptured event. Use that target;
    // explicit pointer capture or a replaced DOM subtree requires a fresh hit.
    const originalTarget = event.target;
    const hitTarget =
      originalTarget instanceof Element &&
      originalTarget.isConnected &&
      !originalTarget.hasPointerCapture(event.pointerId)
        ? originalTarget
        : document.elementFromPoint(event.clientX, event.clientY);
    const target =
      !current || draft
        ? labelConnectionTarget(event, hitTarget, !!autoSource || !!draft || event.altKey)
        : hitTarget;
    if (!current && !draft && (!target || !mount.contains(target) || options.paletteActive())) {
      hover?.removeAttribute("data-candidate-hover");
      hover = undefined;
      return;
    }
    const position = positionAt(event);
    if (!position) return;
    if (!current && !draft && !options.paletteActive()) {
      const candidate =
        target &&
        !target.closest(".sprotty-resize-handle") &&
        endpointHit(target, position, !autoSource);
      const nextHover =
        candidate && (autoSource || candidate.mark.classList.contains("connection-candidate"))
          ? candidate.node
          : undefined;
      if (hover !== nextHover) {
        hover?.removeAttribute("data-candidate-hover");
        hover = nextHover;
        hover?.setAttribute("data-candidate-hover", "");
      }
    }
    if (draft?.phase === "continued" && !current) {
      trackConnection(draft, target, position);
      return;
    }
    if (
      !current ||
      event.pointerId !== current.pointerId ||
      (!current.dragged && !hasTravel(event, current))
    )
      return;
    current.dragged = true;
    if (current.kind !== "select") showState(current.kind);
    const delta = pointerDelta(event, current);
    const grid = options.grid?.();
    updateOverlay();
    switch (current.kind) {
      case "marquee": {
        const preview = (current.preview ??= svg("rect", { class: "gesture-marquee" }));
        for (const [key, value] of Object.entries(rectangle(current.point, position)))
          preview.setAttribute(key, String(value));
        if (preview.parentNode !== layer) layer.replaceChildren(preview);
        break;
      }
      case "move":
        previewMove(current, moveOffset(current.anchor, delta, grid));
        break;
      case "resize": {
        mute(graphElement("node", current.id));
        layer.replaceChildren(
          svg("rect", {
            ...resizeBounds(
              current.bounds,
              current.side,
              delta,
              event.shiftKey,
              event.altKey,
              grid,
            ),
            class: "gesture-resize-preview",
          }),
        );
        break;
      }
      case "label": {
        mute(current.label);
        const ghost = cloneNode(current.label);
        const routing = edgeRouting(current.edge);
        let movement: Point | EdgeLabelAttachment = delta;
        if (current.slide || routing === "smooth") {
          const points = current.slide?.points ?? router.route(current.edge);
          const placement = current.slide
            ? slideCaption(current.slide, delta, Math.min(12, 3 / current.zoom))
            : draggedLabelPlacement(points, translated(current.origin, delta), routing);
          current.placement = placement;
          const args = current.edge.args ?? {};
          const caption =
            placement &&
            routeCaption(args.relationshipLabel, points, {
              routing,
              appearance: captionAppearanceFromArgs(args),
              placement,
            });
          if (caption) {
            positionCaptionGhost(ghost, caption);
            movement = caption;
          }
        } else {
          ghost.setAttribute(
            "transform",
            `translate(${delta.x},${delta.y}) ${current.label.getAttribute("transform") ?? ""}`.trim(),
          );
        }
        const visual = svg("g", {
          class: current.edge.selected ? "link-line link-selected" : "link-line",
        });
        visual.append(ghost);
        layer.replaceChildren(...previewLabelDependants(current, movement), visual);
        break;
      }
      case "bend": {
        if (!current.before.includes(current.edge.id) && options.selected()[0] !== current.edge.id)
          select([current.edge.id]);
        mute(graphElement("edge", current.edge.id), "hidden");
        const moved = moveBendFrame(current.bend, delta, grid);
        const route = router.routeWithBends(current.edge, moved.points, { manual: true });
        const geometry = edgePositionGeometry(current.edge, route, "bend");
        const preview = (current.preview ??= new EdgeDragPreview(current.edge, "bend"));
        preview.update(geometry, moved.movingIndex);
        preview.element.querySelector(".link-route")?.classList.add("gesture-connector");
        layer.replaceChildren(
          preview.element,
          ...previewLabelDependants(current, geometry.labelAttachment),
        );
        break;
      }
      case "reconnect":
      case "edge-draft":
        if (draft && draft.phase !== "finishing") trackConnection(draft, target, position);
        break;
    }
  }
  const pointerFrames = new GestureFrame(
    previewPointer,
    (callback) => window.requestAnimationFrame(callback),
    (frame) => window.cancelAnimationFrame(frame),
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (pointer) {
        if (event.pointerId !== pointer.pointerId) return;
        // Remember travel even if the pointer returns to its start before the
        // next frame. Coalescing previews must never turn a drag into a click.
        if (!pointer.dragged && hasTravel(event, pointer)) pointer.dragged = true;
      }
      pointerFrames.schedule(event);
    },
    captured,
  );

  window.addEventListener(
    "pointerup",
    (event) => {
      releaseMouseOwner(event);
      const current = pointer;
      if (!current || current.pointerId !== event.pointerId) return;
      // A release may arrive before the queued animation callback. Apply its
      // final position now, then cancel the callback so it cannot revive a preview.
      pointerFrames.flush(event);
      if (current.dragged) clicks.invalidate();
      pointer = undefined;
      const position =
        current.kind === "pan" && current.dragged ? current.point : positionAt(event);
      if (!position) {
        clicks.invalidate();
        cancel();
        return;
      }
      const grid = options.grid?.();
      if (current.kind === "edge-draft" || current.kind === "reconnect") {
        const link = draft;
        if (!link) return;
        if (!current.dragged && link.phase === "initial") {
          if (current.sourceClick) {
            link.phase = "continued";
            showState("edge-draft");
            paintConnection(link);
            return;
          }
          if (link.connection.kind !== "reconnect")
            select([endpointSelectionId(link.connection.endpoint)]);
          stopDraft();
          return;
        }
        if (current.dragged && link.phase === "continued") return;
        const target = labelConnectionTarget(
          event,
          document.elementFromPoint(event.clientX, event.clientY),
          true,
        );
        const hit = trackConnection(link, target, position);
        if (hit)
          void finishConnection(link, hit, event).catch((error) => {
            if (draft !== link) return;
            stopDraft();
            options.report(
              error instanceof Error ? error.message : "The connection could not be saved.",
            );
          });
        else if (current.kind === "reconnect" || !target || !mount.contains(target)) stopDraft();
        else {
          const blank = !graphId(target);
          if (
            link.phase === "continued" &&
            link.connection.kind === "create" &&
            blank &&
            (event.ctrlKey || event.altKey) &&
            options.createConnectedNode
          ) {
            void finishConnectedNode(link, position, event.ctrlKey).catch((error) => {
              if (draft !== link) return;
              stopDraft();
              options.report(
                error instanceof Error ? error.message : "The connection could not be saved.",
              );
            });
            return;
          }
          if (link.phase === "continued" && blank && link.points.length < 128) {
            const point = snapPoint(position, grid);
            const previous = link.points.at(-1);
            if (!grid?.enabled || previous?.x !== point.x || previous.y !== point.y)
              link.points.push(point);
          }
          link.phase = "continued";
          showState("edge-draft");
          paintConnection(link);
        }
        return;
      }
      showState("idle");
      const delta = pointerDelta(event, current);
      let geometry: Operation | undefined;
      switch (current.kind) {
        case "pan":
          if (!current.dragged && current.button === 2)
            contextMenu(event, current.target, position);
          break;
        case "marquee": {
          const { ids, bends } = current.dragged
            ? marqueeSelection(current.point, position)
            : { ids: [], bends: [] };
          if (event.shiftKey) {
            const all = new Map(
              [...selectedBends, ...bends].map((bend) => [bendKey(bend.id, bend.index), bend]),
            );
            select([...new Set([...current.before, ...ids])], [...all.values()]);
          } else select(ids, bends);
          break;
        }
        case "select":
          if (!current.dragged && current.openReference && (event.ctrlKey || event.metaKey))
            options.openReference?.(current.id);
          else if (!current.dragged)
            select(
              event.shiftKey ? toggleSelection(current.before, [current.id]) : [current.id],
              event.shiftKey ? selectedBends : [],
            );
          else if (current.reason) options.report(current.reason, "WARNING");
          break;
        case "move": {
          if (current.dragged)
            geometry = moveOperation(current, moveOffset(current.anchor, delta, grid), grid);
          else
            select(
              event.shiftKey ? toggleSelection(current.before, [current.id]) : [current.id],
              event.shiftKey ? selectedBends : [],
            );
          break;
        }
        case "label": {
          if (!current.dragged) {
            select([current.edge.id]);
            break;
          }
          const placement =
            current.slide || edgeRouting(current.edge) === "smooth"
              ? current.placement
              : draggedLabelPlacement(
                  router.route(current.edge),
                  translated(current.origin, delta),
                );
          if (!placement) break;
          geometry = ChangeRoutingPointsOperation.create(
            [{ elementId: current.edge.id, newRoutingPoints: current.edge.routingPoints }],
            {
              args: {
                ...guardedArgs(current.version),
                // Switching an automatic rounded route to manual changes its endpoint fans.
                // Keep the route under the slide preview identical on commit.
                ...(current.slide ? {} : { routeMode: "manual" }),
                labelSegment: placement.segment,
                labelRatio: placement.ratio,
                labelOffset: placement.offset,
                ...(placement.basis === "curve" ? { labelBasis: placement.basis } : {}),
              },
            },
          );
          break;
        }
        case "resize": {
          if (!current.dragged) break;
          const bounds = resizeBounds(
            current.bounds,
            current.side,
            delta,
            event.shiftKey,
            event.altKey,
            grid,
          );
          if (
            bounds.x === current.bounds.x &&
            bounds.y === current.bounds.y &&
            bounds.width === current.bounds.width &&
            bounds.height === current.bounds.height
          )
            break;
          const resize = ChangeBoundsOperation.create([
            { elementId: current.id, newPosition: bounds, newSize: bounds },
          ]);
          resize.args = {
            ...guardedArgs(current.version),
            ...(grid?.enabled ? { gridSnap: true } : {}),
          };
          geometry = resize;
          break;
        }
        case "bend": {
          if (!current.dragged) {
            if (current.bend.existing)
              chooseBend(
                current.edge.id,
                current.bend.index,
                current.bend.point,
                current.version,
                event.shiftKey,
              );
            else select([current.edge.id]);
            break;
          }
          clearBends();
          const points = moveBend(current.bend, delta.x, delta.y, grid);
          if (points === current.bend.points) break;
          if (points.length > 128) {
            options.report("Remove a bend before adding more detail to this route.", "WARNING");
            break;
          }
          if (!current.bend.segment) {
            const target = snapPoint(translated(current.bend.point, delta), grid);
            const insertedIndex = current.bend.orthogonalRoute
              ? points.findIndex((point) => point.x === target.x && point.y === target.y)
              : -1;
            pendingBend = {
              id: current.edge.id,
              index: insertedIndex >= 0 ? insertedIndex : current.bend.index,
              points,
              version: current.version,
            };
          }
          geometry = bendDragOperation(current.edge, points, current.version);
          break;
        }
      }
      if (geometry) saveGeometry(geometry);
      else clearPreview();
    },
    captured,
  );

  window.addEventListener(
    "pointercancel",
    (event) => {
      releaseMouseOwner(event);
      if (pointer?.pointerId === event.pointerId) cancel();
    },
    captured,
  );
  window.addEventListener(
    "blur",
    () => {
      mouseOwner = undefined;
      // The endpoint gesture has finished while a choice/property dialog is open.
      // Reading its documentation in another tab must not discard the pending choice.
      if (state === "auto-choice" && document.querySelector("dialog[open]")) return;
      cancel();
    },
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (
        event.key !== "Escape" ||
        document.querySelector(".agent-canvas-proposal-overlay") ||
        (event.target instanceof Element && event.target.closest("dialog"))
      )
        return;
      if (!cancel()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    captured,
  );
  mount.addEventListener(
    "contextmenu",
    (event) => {
      event.preventDefault();
      if (options.paletteActive()) return;
      event.stopImmediatePropagation();
      if (event.button !== 0 || draft || autoSource) return;
      const point = positionAt(event);
      if (point && event.target instanceof Element) contextMenu(event, event.target, point);
    },
    captured,
  );
  const observer = new MutationObserver((changes) => {
    if (!changes.some((change) => !overlay.contains(change.target))) return;
    if (selectedBends.length && changes.some((change) => change.type === "childList"))
      markSelection();
    refreshGrid();
  });
  observer.observe(mount, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["transform"],
  });
  const resizeObserver = new ResizeObserver(refreshGrid);
  resizeObserver.observe(mount);
  refreshGrid();

  return {
    gestureState: () => state,
    cancelGesture: cancel,
    startAutoConnect,
    startEdgeConnect,
    refreshGrid,
    selectionChanged(ids: string[]) {
      const retained = selectedBends.filter((bend) => ids.includes(bend.id));
      if (retained.length !== selectedBends.length) {
        selectedBends = retained;
        markSelection();
      }
    },
    rendered(version: DisplayedVersion) {
      const working = options.getSnapshot?.();
      if (working) {
        if (autoSource) autoSource = version;
        const current = draft;
        if (current) {
          const refresh = (endpoint: ConnectionEndpoint): ConnectionEndpoint | undefined => {
            const entity =
              working.document.entities[endpoint.entityId] ??
              projectRequestedRelationObjects({ ...working.document, profile: options.profile }, [
                endpoint.entityId,
              ])[0];
            if (!entity || nodeType(entity.type) !== endpoint.node.type) return;
            const next = connectionEndpoint(options.get(endpoint.id), endpoint.point);
            return next?.entityId === endpoint.entityId && next.portId === endpoint.portId
              ? next
              : undefined;
          };
          const connection = current.connection;
          if (connection.kind === "reconnect") {
            const source = refresh(connection.source),
              target = refresh(connection.target),
              edge = options.get(connection.edge.id);
            const relationshipId = connection.edge.args?.relationshipId;
            const relation =
              typeof relationshipId === "string"
                ? working.document.relationships[relationshipId]
                : undefined;
            if (
              !source ||
              !target ||
              !(edge instanceof GEdge) ||
              edge.type !== connection.edge.type ||
              !relation ||
              relation.sourceId !== source.entityId ||
              relation.targetId !== target.entityId
            )
              cancel();
            else {
              connection.source = source;
              connection.target = target;
              connection.edge = edge;
            }
          } else {
            const endpoint = refresh(connection.endpoint);
            if (!endpoint) cancel();
            else connection.endpoint = endpoint;
          }
          if (draft === current) {
            current.version = version;
            if (current.phase !== "finishing") paintConnection(current);
          }
        }
      } else {
        const autoVersion =
          autoSource ?? (draft?.connection.kind === "auto" ? draft.version : undefined);
        if (
          autoVersion &&
          (autoVersion.revision !== version.revision || autoVersion.checksum !== version.checksum)
        )
          cancel();
      }
      refreshGrid();
      if (pendingBend) {
        const item = options.get(pendingBend.id);
        if (
          item instanceof GEdge &&
          pendingBend.points[pendingBend.index] &&
          JSON.stringify(item.routingPoints) === JSON.stringify(pendingBend.points)
        ) {
          selectedBends = [
            {
              id: item.id,
              index: pendingBend.index,
              point: pendingBend.points[pendingBend.index],
              version,
            },
          ];
          markSelection();
          pendingBend = undefined;
        } else if ((!working && pendingBend.version.checksum !== version.checksum) || !item)
          pendingBend = undefined;
      }
      if (working)
        selectedBends = selectedBends.flatMap((bend) => {
          const edge = options.get(bend.id),
            point = edge instanceof GEdge ? edgeBends(edge, router)[bend.index] : undefined;
          return point && point.x === bend.point.x && point.y === bend.point.y
            ? [{ ...bend, version }]
            : [];
        });
    },
    deleteSelectedBend(): boolean {
      if (!selectedBends.length || options.readOnly() || autoSource || draft || pointer)
        return false;
      const bends = selectedBends;
      const version = bends[0].version;
      clearBends();
      const routes = new Map<string, { points: Point[]; indexes: Set<number> }>();
      for (const bend of bends) {
        const edge = options.get(bend.id);
        const route = routes.get(bend.id) ?? {
          points: edge instanceof GEdge ? edgeBends(edge, router) : [],
          indexes: new Set<number>(),
        };
        const point = route.points[bend.index];
        if (
          bend.version.checksum !== version.checksum ||
          !point ||
          point.x !== bend.point.x ||
          point.y !== bend.point.y
        ) {
          options.report("The route changed. Select the bends again.", "WARNING");
          return true;
        }
        route.indexes.add(bend.index);
        routes.set(bend.id, route);
      }
      const reroutes = [...routes].map(([elementId, { points, indexes }]) => ({
        elementId,
        newRoutingPoints: points.filter((_, index) => !indexes.has(index)),
      }));
      saveGeometry(
        ChangeRoutingPointsOperation.create(reroutes, {
          args: { ...guardedArgs(version), routeMode: "manual", clearLabelPlacement: true },
        }),
      );
      return true;
    },
    dispose() {
      cancel();
      observer.disconnect();
      resizeObserver.disconnect();
      window.cancelAnimationFrame(viewportFrame);
      lifetime.abort();
      hover?.removeAttribute("data-candidate-hover");
      mount.removeAttribute("data-grid-visible");
      mount.style.removeProperty("--grid-size");
      mount.style.removeProperty("--grid-origin");
      overlay.remove();
    },
  };
}
