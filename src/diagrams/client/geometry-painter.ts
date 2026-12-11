import {
  type Args,
  type Bounds,
  GEdge,
  GGraph,
  type GModelRoot,
  GNode,
  GPort,
  GridProperty,
  getSubType,
  type IGridManager,
  type Point,
} from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
import { type EdgePositionGeometry, edgePositionGeometry } from "./edge-layout-geometry.js";
import type { WorkspaceEdgeRouter } from "./edge-router.js";
import { sameGeometryInputs } from "./geometry-cache.js";
import {
  connectionCandidateGeometry,
  type ResizeControlGeometry,
  resizeControlGeometry,
} from "./node-control-geometry.js";
import { diagramLabelMode, RetainedSvgLabel, simplifyDiagramLabels } from "./semantic-details.js";
import {
  intersectsViewport,
  renderedBounds,
  sceneFontEpoch,
  ViewportCullEntry,
} from "./viewport-culling.js";

type VisualState = readonly unknown[];
interface RetainedLabels {
  entries: RetainedSvgLabel[];
  targets: Map<VNode, RetainedSvgLabel>;
}
interface NodePaint {
  node: GNode;
  vnode: VNode;
  state: VisualState;
  candidate: VNode;
  controls: Map<string, VNode>;
  bounds?: Bounds;
  culling?: ViewportCullEntry;
  details: RetainedLabels;
}
interface LabelPaint {
  vnode: VNode;
  lines: VNode[];
  group?: VNode;
  box?: VNode;
}
interface EdgePaint {
  edge: GEdge;
  state: VisualState;
  vnode: VNode;
  hover: VNode;
  paths: VNode[];
  targets: VNode[];
  sourceMarker?: VNode;
  targetMarker?: VNode;
  labelJoin?: VNode;
  labels: Partial<Record<"source" | "target" | "influence" | "caption", LabelPaint>>;
  handles: Map<string, VNode>;
  geometry?: EdgePositionGeometry;
  bounds?: Bounds;
  culling?: ViewportCullEntry;
  details: RetainedLabels;
}

const classes = (element: { cssClasses?: string[] }): string =>
  (element.cssClasses ?? []).join(" ");
// CssClassPostprocessor adds declared classes/subtype after the view's hover flag.
const hoverClass = (element: GNode | GEdge | GPort): boolean =>
  element.hoverFeedback ||
  element.cssClasses?.includes("mouseover") ||
  (element.type !== "mouseover" && getSubType(element) === "mouseover");
const argsOf = (element: object): Args | undefined => (element as { args?: Args }).args;
const argsState = (element: object): unknown[] => Object.entries(argsOf(element) ?? {}).flat();
const alignmentOf = (node: GNode): Point | undefined =>
  (node as GNode & { alignment?: Point }).alignment;
const sameState = sameGeometryInputs;
const nodeState = (node: GNode): VisualState => [
  node.type,
  ...argsState(node),
  node.size.width,
  node.size.height,
  alignmentOf(node)?.x,
  alignmentOf(node)?.y,
  node.selected,
  node.opacity,
  classes(node),
  ...node.children.flatMap<unknown>((child) =>
    child instanceof GPort
      ? [
          child,
          ...argsState(child),
          child.position.x,
          child.position.y,
          child.size.width,
          child.size.height,
          child.selected,
          child.hoverFeedback,
          child.opacity,
          classes(child),
        ]
      : [child],
  ),
];
// Caption placement is geometry, and routeMode has no visual representation.
// Both can change without replacing the SVG; the shared geometry mapper reads
// their newest values while all text/style changes retain the full-render gate.
const edgeArgsState = (edge: GEdge): unknown[] =>
  Object.entries(edge.args ?? {})
    .filter(
      ([key]) =>
        !["labelSegment", "labelRatio", "labelOffset", "labelBasis", "routeMode"].includes(key),
    )
    .flat();
const edgeState = (edge: GEdge): VisualState => [
  edge.type,
  ...edgeArgsState(edge),
  edge.sourceId,
  edge.targetId,
  edge.sourceAnchorCorrection,
  edge.targetAnchorCorrection,
  edge.selected,
  edge.opacity,
  classes(edge),
  ...edge.routingPoints.flatMap((point) => [point.x, point.y]),
  ...edge.children,
];
const graphState = (graph: GGraph): VisualState => [
  graph.canvasBounds.x,
  graph.canvasBounds.y,
  graph.canvasBounds.width,
  graph.canvasBounds.height,
  ...argsState(graph),
  classes(graph),
  ...graph.children,
];
const labelKeys = ["source", "target", "influence", "caption"] as const;

function walk(root: VNode, visit: (node: VNode, parent?: VNode) => void): void {
  const pending: { node: VNode; parent?: VNode }[] = [{ node: root }];
  while (pending.length) {
    const { node, parent } = pending.pop()!;
    visit(node, parent);
    for (const child of node.children ?? [])
      if (child && typeof child === "object") pending.push({ node: child, parent: node });
  }
}
function connected(node: VNode): boolean {
  return node.elm instanceof Element && node.elm.isConnected;
}
function present(node: VNode, culling?: ViewportCullEntry, detail?: RetainedSvgLabel): boolean {
  return (
    connected(node) ||
    (node.elm instanceof Element && (!!culling?.contains(node.elm) || !!detail?.contains(node.elm)))
  );
}

function retainLabels(vnode: VNode): RetainedLabels {
  const entries: RetainedSvgLabel[] = [],
    targets = new Map<VNode, RetainedSvgLabel>();
  walk(vnode, (child) => {
    // Type symbols, shapes, port targets, markers, titles and editing handles
    // remain visible. Captions, note bodies and complete status badges become overview detail.
    const caption =
      child.data?.class?.["edge-caption-group"] ||
      (child.sel === "text" &&
        ["node-caption", "node-kind", "port-label", "route-label"].some(
          (name) => child.data?.class?.[name],
        ) &&
        child.data?.attrs?.["data-route-label"] !== "caption") ||
      (child.sel === "text" && child.data?.attrs?.["data-edge-label"] !== undefined);
    if (
      !(child.elm instanceof Element) ||
      (!caption &&
        !child.data?.class?.["node-status-detail"] &&
        !child.data?.class?.["annotation-markdown"])
    )
      return;
    const entry = new RetainedSvgLabel(child.elm);
    entries.push(entry);
    walk(child, (descendant) => targets.set(descendant, entry));
  });
  return { entries, targets };
}

/** Keep the current VDOM and its real SVG in agreement, including a return to zero. */
export function setGeometryAttribute(
  node: VNode,
  key: string,
  value: string | number | undefined,
): void {
  if (node.data?.attrs?.[key] === value) return;
  const data = (node.data ??= {});
  const attrs = (data.attrs ??= {});
  if (value === undefined) {
    delete attrs[key];
    if (!Object.keys(attrs).length) delete data.attrs;
    (node.elm as Element).removeAttribute(key);
  } else {
    attrs[key] = value;
    (node.elm as Element).setAttribute(key, String(value));
  }
}

function setGeometryStyle(node: VNode, key: string, value: string): void {
  const style = ((node.data ??= {}).style ??= {});
  if (style[key] === value) return;
  style[key] = value;
  (node.elm as SVGElement).style.setProperty(key, value);
}

/** Match the complete node/GEdgeView renderer without replacing runtime classes. */
function setHoverClass(node: VNode, hovered: boolean): void {
  const data = (node.data ??= {}),
    classes = (data.class ??= {});
  if (classes.mouseover === hovered) return;
  classes.mouseover = hovered;
  (node.elm as Element).classList.toggle("mouseover", hovered);
}

/**
 * Update the viewport, positions and hover classes in the rendered platform scene.
 * Every other visual input is checked before any patch; port hover retains the
 * complete-renderer fallback. A stationary pointer can enter/leave moving nodes
 * without rebuilding the entire scene for each hover feedback action.
 * Other changes fall back to GLSP's ordinary renderer. Bounds are measured only
 * when capturing a complete render; the interactive paint path never reads layout.
 */
export class PositionGeometryPainter {
  private root?: GGraph;
  private complete = false;
  private state: VisualState = [];
  private nodes: NodePaint[] = [];
  private edges: EdgePaint[] = [];
  private hiddenEdges: GEdge[] = [];
  private svg?: VNode;
  private viewport?: VNode;
  private zoom = 1;
  private simplified = false;
  private fontEpoch?: number;

  constructor(
    private readonly router: WorkspaceEdgeRouter,
    private readonly gridManager?: IGridManager,
    private readonly detailHighlights?: ReadonlySet<string>,
  ) {}

  /** A normal GLSP/VDOM update must always see the complete original child order. */
  restore(changed?: ReadonlySet<string>): void {
    for (const paint of [...this.nodes, ...this.edges]) {
      // Unchanged VNodes are reused verbatim by a graph-delta render. Their
      // detached overview labels need not be inserted and removed again.
      const id = "node" in paint ? paint.node.id : paint.edge.id;
      if (!changed || changed.has(id))
        for (const detail of paint.details.entries) detail.show(true);
      paint.culling?.show(true);
    }
  }

  /** A synchronous export sees offscreen objects and overview-hidden labels. */
  withFullScene<T>(capture: () => T): T {
    this.restore();
    try {
      return capture();
    } finally {
      this.updateVisibility();
    }
  }

  capture(model: GModelRoot, vdom: VNode | undefined, changed?: ReadonlySet<string>): void {
    const reusable = changed && this.root === model && this.fontEpoch === sceneFontEpoch();
    const previousNodes = reusable
      ? new Map(this.nodes.map((paint) => [paint.node.id, paint]))
      : undefined;
    const previousEdges = reusable
      ? new Map(this.edges.map((paint) => [paint.edge.id, paint]))
      : undefined;
    const fallback = () => {
      // A different/unsupported scene cannot retain ownership of detached DOM.
      for (const paint of [
        ...(previousNodes?.values() ?? []),
        ...(previousEdges?.values() ?? []),
      ]) {
        for (const detail of paint.details.entries) detail.show(true);
        paint.culling?.show(true);
      }
    };
    this.restore(reusable ? changed : undefined);
    this.root = undefined;
    this.nodes = [];
    this.edges = [];
    this.hiddenEdges = [];
    this.svg = undefined;
    this.viewport = undefined;
    this.complete = false;
    this.fontEpoch = sceneFontEpoch();
    if (!(model instanceof GGraph) || !vdom) {
      fallback();
      return;
    }
    const nodes = new Map<string, VNode>(),
      edges = new Map<string, { vnode: VNode; hover?: VNode }>();
    const scene: { svg?: VNode } = {};
    walk(vdom, (node, parent) => {
      const attrs = node.data?.attrs;
      if (node.sel === "svg" && node.data?.class?.["sprotty-graph"]) scene.svg = node;
      if (typeof attrs?.["data-node-id"] === "string") nodes.set(attrs["data-node-id"], node);
      if (typeof attrs?.["data-edge-id"] === "string")
        edges.set(attrs["data-edge-id"], { vnode: node, hover: parent });
    });
    this.svg = scene.svg;
    this.viewport = this.svg?.children?.find(
      (child): child is VNode => !!child && typeof child === "object" && child.sel === "g",
    );
    if (!this.svg || !this.viewport || !connected(this.svg) || !connected(this.viewport)) {
      fallback();
      return;
    }
    // An unknown grid implementation must retain its normal render contract.
    if (
      this.svg.data?.style?.[GridProperty.GRID_BACKGROUND_ZOOM] !== undefined &&
      !this.gridManager
    ) {
      fallback();
      return;
    }
    let complete = true;
    const unsupported = (previous?: NodePaint | EdgePaint): void => {
      complete = false;
      // Temporary GLSP children (notably node:insert-indicator) still use their
      // normal view. Keep bounds/labels for the unchanged supported siblings,
      // but forbid geometry-only painting until the entire scene is supported.
      // An element leaving the supported set must release any retained DOM.
      if (previous) {
        for (const detail of previous.details.entries) detail.show(true);
        previous.culling?.show(true);
      }
    };
    for (const element of model.children) {
      if (element instanceof GNode) {
        const vnode = nodes.get(element.id);
        const previous = previousNodes?.get(element.id);
        if (
          previous &&
          !changed?.has(element.id) &&
          previous.node === element &&
          previous.vnode === vnode &&
          sameState(previous.state, nodeState(element))
        ) {
          this.nodes.push(previous);
          continue;
        }
        const alignment = alignmentOf(element);
        if (
          !vnode ||
          !connected(vnode) ||
          vnode.data?.class?.["debug-bounds"] ||
          (alignment && (alignment.x || alignment.y)) ||
          element.children.some((child) => !(child instanceof GPort))
        ) {
          unsupported(previous);
          continue;
        }
        let candidate: VNode | undefined;
        const controls = new Map<string, VNode>();
        walk(vnode, (child) => {
          const attrs = child.data?.attrs;
          if (attrs?.["data-connection-candidate"] === "center") candidate = child;
          if (
            child.data?.class?.["sprotty-resize-handle"] &&
            typeof attrs?.["data-kind"] === "string"
          )
            controls.set(attrs["data-kind"], child);
        });
        const expected = resizeControlGeometry(element, model.zoom || 1);
        if (
          !candidate ||
          !connected(candidate) ||
          expected.length !== controls.size ||
          expected.some((control) => !controls.has(control.kind))
        ) {
          unsupported(previous);
          continue;
        }
        const bounds =
          this.fontEpoch === undefined ? undefined : renderedBounds(vnode.elm as Element);
        this.nodes.push({
          node: element,
          vnode,
          state: nodeState(element),
          candidate,
          controls,
          bounds,
          details: retainLabels(vnode),
          culling: bounds ? new ViewportCullEntry(vnode.elm as Element) : undefined,
        });
      } else if (element instanceof GEdge) {
        if (element.args?.membershipHidden === true) {
          this.hiddenEdges.push(element);
          continue;
        }
        const captured = edges.get(element.id),
          vnode = captured?.vnode;
        const previous = previousEdges?.get(element.id);
        if (
          previous &&
          !changed?.has(element.id) &&
          previous.edge === element &&
          previous.vnode === vnode &&
          sameState(previous.state, edgeState(element))
        ) {
          this.edges.push(previous);
          continue;
        }
        // GEdgeView owns hover on the OUTER sprotty-edge group. The custom
        // data-edge-id lives on its child link-line group and must not get it.
        const hover = captured?.hover;
        // Extra model children and padding use other GLSP views; leave them to
        // the complete renderer rather than guessing their geometry contract.
        if (
          !vnode ||
          !connected(vnode) ||
          !hover?.data?.class?.["sprotty-edge"] ||
          !connected(hover) ||
          element.children.length ||
          element.args?.edgePadding
        ) {
          unsupported(previous);
          continue;
        }
        const paint: EdgePaint = {
          edge: element,
          state: edgeState(element),
          vnode,
          hover,
          paths: [],
          targets: [],
          labels: {},
          handles: new Map(),
          details: retainLabels(vnode),
        };
        let captionGroup: VNode | undefined;
        let captionBox: VNode | undefined;
        walk(vnode, (child) => {
          const attrs = child.data?.attrs;
          if (child.data?.class?.["link-route"] || child.data?.class?.["link-hit"])
            paint.paths.push(child);
          if (attrs?.["data-marker-side"] === "source") paint.sourceMarker = child;
          if (attrs?.["data-marker-side"] === "target") paint.targetMarker = child;
          if (attrs?.["data-edge-label-connect"] !== undefined) paint.labelJoin = child;
          if (child.data?.class?.["edge-caption-group"]) captionGroup = child;
          if (attrs?.["data-edge-caption-box"] !== undefined) captionBox = child;
          const label = attrs?.["data-route-label"];
          if (
            typeof label === "string" &&
            labelKeys.includes(label as (typeof labelKeys)[number])
          ) {
            paint.labels[label as (typeof labelKeys)[number]] = {
              vnode: child,
              lines: (child.children ?? []).filter(
                (line): line is VNode =>
                  typeof line === "object" && line !== null && line.sel === "tspan",
              ),
            };
          }
          if (attrs?.["data-endpoint"] === "source" || attrs?.["data-endpoint"] === "target")
            paint.handles.set(attrs["data-endpoint"], child);
          if (typeof attrs?.["data-bend-index"] === "number")
            paint.handles.set(`bend:${attrs["data-bend-index"]}`, child);
        });
        if (paint.labels.caption) {
          paint.labels.caption.group = captionGroup;
          paint.labels.caption.box = captionBox;
        }
        if (paint.paths.length !== 2) {
          unsupported(previous);
          continue;
        }
        paint.targets = [
          hover,
          vnode,
          ...paint.paths,
          ...[paint.sourceMarker, paint.targetMarker, paint.labelJoin].filter(
            (item): item is VNode => !!item,
          ),
          ...Object.values(paint.labels).flatMap((label) => [
            label.vnode,
            ...label.lines,
            ...(label.group ? [label.group] : []),
            ...(label.box ? [label.box] : []),
          ]),
          ...paint.handles.values(),
        ];
        paint.geometry = edgePositionGeometry(element, this.router.route(element));
        paint.bounds =
          this.fontEpoch === undefined ? undefined : renderedBounds(hover.elm as Element);
        if (paint.bounds) paint.culling = new ViewportCullEntry(hover.elm as Element);
        this.edges.push(paint);
      } else unsupported();
    }
    this.state = graphState(model);
    this.zoom = model.zoom;
    this.root = model;
    this.complete = complete;
    this.updateVisibility();
  }

  private updateVisibility(): void {
    if (!this.root) return;
    this.simplified = simplifyDiagramLabels(this.root.zoom, this.simplified, diagramLabelMode());
    if (this.svg)
      setGeometryAttribute(this.svg, "data-detail-level", this.simplified ? "overview" : undefined);
    for (const paint of this.nodes) {
      const focused =
        paint.node.selected ||
        hoverClass(paint.node) ||
        paint.node.children.some(
          (child) => child instanceof GPort && (child.selected || hoverClass(child)),
        );
      paint.culling?.show(
        focused ||
          intersectsViewport(paint.bounds, this.root, paint.node.position.x, paint.node.position.y),
      );
      for (const detail of paint.details.entries)
        detail.show(
          !this.simplified || focused || this.detailHighlights?.has(paint.node.id) === true,
        );
    }
    for (const paint of this.edges) {
      const focused = paint.edge.selected || hoverClass(paint.edge);
      paint.culling?.show(focused || intersectsViewport(paint.bounds, this.root));
      for (const detail of paint.details.entries)
        detail.show(
          !this.simplified || focused || this.detailHighlights?.has(paint.edge.id) === true,
        );
    }
  }

  paint(model: GModelRoot): boolean {
    if (
      model !== this.root ||
      !this.root ||
      !this.complete ||
      !this.svg ||
      !this.viewport ||
      !connected(this.svg) ||
      !connected(this.viewport) ||
      this.fontEpoch !== sceneFontEpoch() ||
      !sameState(this.state, graphState(this.root))
    )
      return false;
    if (this.hiddenEdges.some((edge) => edge.args?.membershipHidden !== true)) return false;
    if (
      this.nodes.some(
        ({ node, vnode, state, candidate, controls, culling }) =>
          !present(vnode, culling) ||
          !present(candidate, culling) ||
          [...controls.values()].some((control) => !present(control, culling)) ||
          !sameState(state, nodeState(node)),
      ) ||
      this.edges.some(
        ({ edge, state, targets, culling, details }) =>
          !sameState(state, edgeState(edge)) ||
          targets.some((target) => !present(target, culling, details.targets.get(target))),
      )
    )
      return false;

    const zoomChanged = this.zoom !== this.root.zoom;
    const zoom = this.root.zoom || 1;
    const nodePlans = new Map<NodePaint, ResizeControlGeometry[]>();
    if (zoomChanged)
      for (const paint of this.nodes) {
        const controls = resizeControlGeometry(paint.node, zoom);
        if (
          controls.length !== paint.controls.size ||
          controls.some((control) => !paint.controls.has(control.kind))
        )
          return false;
        nodePlans.set(paint, controls);
      }
    const edgePlans: EdgePositionGeometry[] = [];
    for (const paint of this.edges) {
      const next = edgePositionGeometry(paint.edge, this.router.route(paint.edge));
      if (
        Boolean(next.sourceMarker) !== Boolean(paint.sourceMarker) ||
        Boolean(next.targetMarker) !== Boolean(paint.targetMarker) ||
        next.handles.length !== paint.handles.size ||
        next.handles.some((handle) => !paint.handles.has(handle.key))
      )
        return false;
      for (const key of labelKeys)
        if (
          Boolean(next.labels[key]) !== Boolean(paint.labels[key]) ||
          (next.labels[key] && next.labels[key]!.lines.length !== paint.labels[key]?.lines.length)
        )
          return false;
      edgePlans.push(next);
    }
    setGeometryAttribute(
      this.viewport,
      "transform",
      `scale(${this.root.zoom}) translate(${-this.root.scroll.x},${-this.root.scroll.y})`,
    );
    if (this.gridManager) {
      const grid = this.gridManager.grid,
        { scroll, zoom } = this.root;
      setGeometryStyle(this.svg, GridProperty.GRID_BACKGROUND_X, `${(grid.x - scroll.x) * zoom}px`);
      setGeometryStyle(this.svg, GridProperty.GRID_BACKGROUND_Y, `${(grid.y - scroll.y) * zoom}px`);
      setGeometryStyle(this.svg, GridProperty.GRID_BACKGROUND_WIDTH, `${grid.x * zoom}px`);
      setGeometryStyle(this.svg, GridProperty.GRID_BACKGROUND_HEIGHT, `${grid.y * zoom}px`);
      setGeometryStyle(this.svg, GridProperty.GRID_BACKGROUND_ZOOM, String(zoom));
    }
    for (const paint of this.nodes) {
      const { node, vnode, candidate } = paint;
      const { x, y } = node.position;
      setGeometryAttribute(vnode, "transform", x || y ? `translate(${x}, ${y})` : undefined);
      setHoverClass(vnode, hoverClass(node));
      if (zoomChanged) {
        setGeometryAttribute(
          candidate,
          "r",
          connectionCandidateGeometry(node.size.width, node.size.height, zoom).r,
        );
        for (const { kind, cx, cy, r } of nodePlans.get(paint)!) {
          const control = paint.controls.get(kind)!;
          setGeometryAttribute(control, "cx", cx);
          setGeometryAttribute(control, "cy", cy);
          setGeometryAttribute(control, "r", r);
          setGeometryStyle(control, "r", `${r}px`);
        }
      }
    }
    this.edges.forEach((paint, index) => {
      const next = edgePlans[index];
      setHoverClass(paint.hover, hoverClass(paint.edge));
      if (next === paint.geometry) return;
      // An edited route/caption can enter the viewport from anywhere. Retain it
      // until the next complete render measures its new full SVG bounds.
      paint.bounds = undefined;
      for (const path of paint.paths) setGeometryAttribute(path, "d", next.path);
      if (paint.sourceMarker)
        setGeometryAttribute(paint.sourceMarker, "transform", next.sourceMarker!.transform);
      if (paint.targetMarker)
        setGeometryAttribute(paint.targetMarker, "transform", next.targetMarker!.transform);
      if (paint.labelJoin)
        for (const [key, value] of Object.entries(next.labelJoin))
          setGeometryAttribute(paint.labelJoin, key, value);
      for (const key of labelKeys) {
        const label = next.labels[key],
          target = paint.labels[key];
        if (!label || !target) continue;
        if (key === "caption") {
          setGeometryAttribute(target.group ?? target.vnode, "transform", next.caption?.transform);
          if (target.box && next.caption?.box)
            for (const [attribute, value] of Object.entries(next.caption.box))
              setGeometryAttribute(target.box, attribute, value);
        }
        setGeometryAttribute(target.vnode, "x", label.x);
        setGeometryAttribute(target.vnode, "y", label.y);
        target.lines.forEach((line, lineIndex) => {
          setGeometryAttribute(line, "x", label.x);
          setGeometryAttribute(line, "y", label.y + lineIndex * 14);
        });
      }
      for (const handle of next.handles)
        for (const [key, value] of Object.entries(handle.attrs)) {
          setGeometryAttribute(paint.handles.get(handle.key)!, key, value);
        }
      paint.geometry = next;
    });
    this.zoom = this.root.zoom;
    this.updateVisibility();
    return true;
  }
}
