import {
  Bounds,
  type GConnectableElement,
  GEdge,
  GLSPPolylineEdgeRouter,
  GNode,
  GPort,
  type GRoutableElement,
  GRoutingHandle,
  type IAnchorComputer,
  type Point,
  PolylineEdgeRouter,
  type ResolvedHandleMove,
  type RoutedPoint,
  translatePoint,
} from "@eclipse-glsp/client";
import { injectable } from "inversify";
import { groupEndpointBounds } from "../container-presentation.js";
import type { EdgeRouting, NodeShape } from "../contracts.js";
import { centerBodyAnchor, orthogonalBodyAnchor } from "../edge-anchors.js";
import {
  edgeLabelAttachment,
  edgeLabelAttachmentPoint,
  translateEdgeLabelAttachment,
} from "../edge-label-geometry.js";
import {
  captionAppearanceFromArgs,
  captionPositionFromArgs,
  type EdgeLabelAttachment,
} from "../edge-labels.js";
import { recenterOrthogonalRoute } from "../edge-route-editing.js";
import { edgeKey, SMOOTH_ROUTER } from "../glsp/wire.js";
import { type PortSide, portOuterAnchor } from "../port-geometry.js";
import { containerLinks } from "./container-layers.js";
import { sameGeometryInputs } from "./geometry-cache.js";
import { routePoint, routeSegments } from "./routing.js";

export const edgeRouting = (edge: GRoutableElement): EdgeRouting => {
  const args = (edge as GEdge).args;
  const routing = args?.effectiveRouting ?? args?.routing;
  return routing === "polyline" || routing === "orthogonal-rounded" ? routing : "smooth";
};
export const usesSmoothRouting = (edge: GRoutableElement): boolean =>
  edgeRouting(edge) === "smooth";
const portSide = (port: GPort): PortSide =>
  (port as GPort & { args?: { side?: PortSide } }).args?.side ?? "right";
interface RouteOptions {
  manual?: boolean;
  sourceOffset?: Point;
  targetOffset?: Point;
  sourceLabel?: EdgeLabelAttachment;
  targetLabel?: EdgeLabelAttachment;
}

const labelEdgeId = (endpoint: GConnectableElement | undefined): string | undefined => {
  const args = (endpoint as (GNode & { args?: Record<string, unknown> }) | undefined)?.args;
  return args?.edgeLabelAnchor === true && typeof args.edgeOccurrenceId === "string"
    ? args.edgeOccurrenceId
    : undefined;
};
const endpointOwner = (endpoint: GConnectableElement | undefined) =>
  endpoint instanceof GPort ? endpoint.parent : endpoint;

function groupHeader(
  endpoint: GConnectableElement,
  counterpart: GConnectableElement | undefined,
): Bounds | undefined {
  if (!(endpoint instanceof GNode) || !counterpart) return;
  const owner = counterpart instanceof GPort ? counterpart.parent : counterpart;
  const args = (endpoint as GNode & { args?: Record<string, unknown> }).args;
  const otherId = (owner as GNode & { args?: Record<string, unknown> }).args?.occurrenceId;
  if (
    args?.groupFrame !== true ||
    typeof args.groupFrameHeader !== "string" ||
    typeof otherId !== "string"
  )
    return;
  try {
    const header = JSON.parse(args.groupFrameHeader) as Bounds;
    if (
      ![header.x, header.y, header.width, header.height].every(Number.isFinite) ||
      header.width <= 0 ||
      header.height <= 0
    )
      return;
    const local = groupEndpointBounds(
      { header, members: containerLinks(args.groupFrameMembers) },
      otherId,
    );
    return local
      ? { ...local, x: endpoint.bounds.x + local.x, y: endpoint.bounds.y + local.y }
      : undefined;
  } catch {
    return;
  }
}

function routeInputs(edge: GRoutableElement): unknown[] {
  const values: unknown[] = [
    edge.sourceId,
    edge.targetId,
    edge.parent,
    edge.sourceAnchorCorrection,
    edge.targetAnchorCorrection,
    edgeRouting(edge),
    (edge as GEdge).args?.routeMode,
    edge.routingPoints.length,
  ];
  for (const endpoint of [edge.source, edge.target]) {
    values.push(endpoint);
    if (!endpoint) continue;
    const { x, y, width, height } = endpoint.bounds;
    // All workspace containers use translations. Relative parent coordinates
    // also catch movement of an ancestor without invalidating on graph zoom.
    const origin =
      endpoint.parent === edge.parent
        ? { x: 0, y: 0 }
        : translatePoint({ x: 0, y: 0 }, endpoint.parent, edge.parent);
    const owner =
      endpoint instanceof GPort && endpoint.parent instanceof GNode ? endpoint.parent : undefined;
    values.push(
      x,
      y,
      width,
      height,
      endpoint.parent,
      origin.x,
      origin.y,
      owner?.size.width,
      owner?.size.height,
      endpoint.anchorKind,
      endpoint.strokeWidth,
      (endpoint as GNode & { args?: { shape?: NodeShape } }).args?.shape,
      endpoint instanceof GPort ? portSide(endpoint) : undefined,
    );
    const args = (endpoint as GNode & { args?: Record<string, unknown> }).args;
    values.push(
      args?.groupFrame,
      args?.groupFrameHeader,
      args?.groupFrameMembers,
      args?.occurrenceId,
    );
  }
  for (const point of edge.routingPoints) values.push(point.x, point.y);
  return values;
}

@injectable()
export class WorkspaceEdgeRouter extends GLSPPolylineEdgeRouter {
  // One current route per live edge; old models and their geometry can be GC'd.
  private readonly routes = new WeakMap<
    GRoutableElement,
    { inputs: unknown[]; points: RoutedPoint[] }
  >();
  private frameRoutes?: ReadonlyMap<GRoutableElement, RoutedPoint[]>;
  override get kind(): string {
    return SMOOTH_ROUTER;
  }

  protected override getAnchorComputer(connectable: GConnectableElement): IAnchorComputer {
    return this.anchorRegistry.get(PolylineEdgeRouter.KIND, connectable.anchorKind);
  }

  override route(edge: GRoutableElement): RoutedPoint[] {
    const frame = this.frameRoutes?.get(edge);
    if (frame) return frame.map((point) => ({ ...point }));
    if (labelEdgeId(edge.source) || labelEdgeId(edge.target)) {
      // Resolve every cycle from the same sorted roots as projection and SVG,
      // even when a consumer asks for one dependent route first.
      const edges = edge.root.children.filter((item): item is GEdge => item instanceof GEdge);
      return (
        this.resolvedRoutes(edges.includes(edge as GEdge) ? edges : [...edges, edge]).routes.get(
          edge,
        ) ?? []
      );
    }
    const inputs = routeInputs(edge),
      previous = this.routes.get(edge);
    if (previous && sameGeometryInputs(previous.inputs, inputs))
      return previous.points.map((point) => ({ ...point }));
    const points = this.routeWithBends(edge, edge.routingPoints);
    // GLSP route postprocessors may mutate their result, so keep the cache's
    // copy private instead of exposing an array reused by another consumer.
    this.routes.set(edge, { inputs, points: points.map((point) => ({ ...point })) });
    return points;
  }

  /** Update invisible connection projections before viewport painting/caching. */
  updateLabelAnchors(root: {
    readonly children: readonly unknown[];
  }): Map<GRoutableElement, RoutedPoint[]> | undefined {
    const nodes = root.children.filter(
      (item): item is GNode => item instanceof GNode && !!labelEdgeId(item),
    );
    if (!nodes.length) return;
    const edges = root.children.filter((item): item is GEdge => item instanceof GEdge);
    const resolved = this.resolvedRoutes(edges);
    for (const node of nodes) {
      const edge = node.root.index.getById(edgeKey(labelEdgeId(node)!));
      if (!(edge instanceof GEdge)) continue;
      const bounds = this.labelAttachment(
        edge,
        resolved.routes.get(edge) ?? this.routeWithBends(edge, edge.routingPoints),
      ).bounds;
      node.position = { x: bounds.x, y: bounds.y };
      node.size = { width: bounds.width, height: bounds.height };
    }
    return resolved.routes;
  }

  /** One immutable route set per synchronous render; never reused after edits. */
  beginLabelFrame(root: { readonly children: readonly unknown[] }): () => void {
    const previous = this.frameRoutes;
    this.frameRoutes = this.updateLabelAnchors(root);
    return () => {
      this.frameRoutes = previous;
    };
  }

  /** Transitive dependencies, including annotations of annotations. */
  affectedByNodes(edges: readonly GEdge[], moving: ReadonlySet<string>): GEdge[] {
    const dependants = new Map<string, GEdge[]>(),
      affected = new Set<GEdge>(),
      queue: GEdge[] = [];
    for (const edge of edges) {
      if (
        [edge.source, edge.target].some((endpoint) => moving.has(endpointOwner(endpoint)?.id ?? ""))
      ) {
        affected.add(edge);
        queue.push(edge);
      }
      for (const endpoint of [edge.source, edge.target]) {
        const id = labelEdgeId(endpoint);
        if (id) {
          const key = edgeKey(id),
            values = dependants.get(key) ?? [];
          values.push(edge);
          dependants.set(key, values);
        }
      }
    }
    for (let index = 0; index < queue.length; index++)
      for (const edge of dependants.get(queue[index]!.id) ?? []) {
        if (!affected.has(edge)) {
          affected.add(edge);
          queue.push(edge);
        }
      }
    return edges.filter((edge) => affected.has(edge));
  }

  routesWithMovedNodes(
    edges: readonly GEdge[],
    moving: ReadonlySet<string>,
    delta: Point,
  ): Map<GEdge, RoutedPoint[]> {
    return this.resolvedRoutes(edges, moving, delta).routes as Map<GEdge, RoutedPoint[]>;
  }

  routesWithMovedLabel(
    edges: readonly GEdge[],
    edge: GEdge,
    movement: Point | EdgeLabelAttachment,
  ): Map<GEdge, RoutedPoint[]> {
    const attachment =
      "bounds" in movement
        ? movement
        : translateEdgeLabelAttachment(this.labelAttachment(edge, this.route(edge)), movement);
    return this.resolvedRoutes(edges, new Set(), { x: 0, y: 0 }, new Map([[edge.id, attachment]]))
      .routes as Map<GEdge, RoutedPoint[]>;
  }

  private labelAttachment(edge: GRoutableElement, points: readonly Point[]): EdgeLabelAttachment {
    const args = (edge as GEdge).args ?? {};
    return edgeLabelAttachment(args.relationshipLabel, points, {
      routing: edgeRouting(edge),
      placement: captionPositionFromArgs(args),
      appearance: captionAppearanceFromArgs(args),
    });
  }

  private liveLabelAttachment(endpoint: GConnectableElement, id: string): EdgeLabelAttachment {
    const backing = endpoint.root.index.getById(edgeKey(id));
    return backing instanceof GEdge
      ? this.labelAttachment(backing, this.route(backing))
      : { bounds: endpoint.bounds };
  }

  /** A standalone draft does not participate in the graph's recursive route pass. */
  draftLabelAnchor(
    endpoint: GConnectableElement,
    toward: Point,
    parent: GRoutableElement["parent"],
  ): Point | undefined {
    const id = labelEdgeId(endpoint);
    if (!id) return;
    const attachment = this.liveLabelAttachment(endpoint, id);
    const local = translatePoint(toward, parent, endpoint.parent);
    const point = this.labelAnchor(endpoint, attachment, local);
    return translatePoint(point, endpoint.parent, parent);
  }

  private labelAnchor(
    endpoint: GConnectableElement,
    attachment: EdgeLabelAttachment,
    toward: Point,
  ): Point {
    const args = (endpoint as GNode & { args?: Record<string, unknown> }).args;
    return args?.edgeLabelHasCaption === false
      ? Bounds.center(attachment.bounds)
      : edgeLabelAttachmentPoint(attachment, toward);
  }

  private resolvedRoutes(
    edges: readonly GRoutableElement[],
    moving: ReadonlySet<string> = new Set(),
    delta: Point = { x: 0, y: 0 },
    labelOverrides = new Map<string, EdgeLabelAttachment>(),
  ): { routes: Map<GRoutableElement, RoutedPoint[]> } {
    const routes = new Map<GRoutableElement, RoutedPoint[]>(),
      active = new Set<GRoutableElement>();
    const fallbackBounds = (node: GConnectableElement): Bounds => {
      const args = (node as GNode & { args?: Record<string, unknown> }).args ?? {};
      return {
        x: typeof args.edgeLabelFallbackX === "number" ? args.edgeLabelFallbackX : node.bounds.x,
        y: typeof args.edgeLabelFallbackY === "number" ? args.edgeLabelFallbackY : node.bounds.y,
        width:
          typeof args.edgeLabelFallbackWidth === "number"
            ? args.edgeLabelFallbackWidth
            : node.bounds.width,
        height:
          typeof args.edgeLabelFallbackHeight === "number"
            ? args.edgeLabelFallbackHeight
            : node.bounds.height,
      };
    };
    const resolve = (edge: GRoutableElement, depth = 0): RoutedPoint[] => {
      const cached = routes.get(edge);
      if (cached) return cached;
      const fallback = active.has(edge) || depth >= 128;
      if (!fallback) active.add(edge);
      const options: RouteOptions = {};
      for (const side of ["source", "target"] as const) {
        const endpoint = edge[side],
          id = labelEdgeId(endpoint);
        if (id && endpoint) {
          const backing = edge.root.index.getById(edgeKey(id));
          options[`${side}Label`] =
            fallback || !(backing instanceof GEdge)
              ? { bounds: fallbackBounds(endpoint) }
              : (labelOverrides.get(backing.id) ??
                this.labelAttachment(backing, resolve(backing, depth + 1)));
        } else if (moving.has(endpointOwner(endpoint)?.id ?? "")) options[`${side}Offset`] = delta;
      }
      let bends = edge.routingPoints.length
        ? edge.routingPoints
        : this.defaultBends(edge, options.sourceLabel?.bounds);
      if (options.sourceOffset && options.targetOffset)
        bends = bends.map((point) => ({ x: point.x + delta.x, y: point.y + delta.y }));
      else if (
        edgeRouting(edge) === "orthogonal-rounded" &&
        (moving.size || labelOverrides.size) &&
        (edge as GEdge).args?.routeMode !== "manual"
      ) {
        const centers = this.endpointCenters(edge, options);
        if (centers)
          bends = recenterOrthogonalRoute(
            this.routeWithBends(edge, bends, {
              // The lane is recentered from the current envelope, not a recursive
              // live-label lookup while its backing route is already being resolved.
              sourceLabel: options.sourceLabel && edge.source && { bounds: edge.source.bounds },
              targetLabel: options.targetLabel && edge.target && { bounds: edge.target.bounds },
            }),
            centers.source,
            centers.target,
          ).slice(1, -1);
      }
      const points = this.routeWithBends(edge, bends, options);
      if (!fallback) {
        active.delete(edge);
        routes.set(edge, points);
      }
      return points;
    };
    for (const edge of [...edges].sort((a, b) => a.id.localeCompare(b.id))) resolve(edge);
    return { routes };
  }

  defaultBends(edge: GRoutableElement, sourceBounds?: Bounds): Point[] {
    const owner = (endpoint?: GConnectableElement) =>
      endpoint instanceof GPort ? endpoint.parent : endpoint;
    const source = owner(edge.source);
    if (!(source instanceof GNode) || source !== owner(edge.target)) return [];
    const { x, y, width, height } = sourceBounds ?? source.bounds;
    return [
      { x: x + width + 36, y: y + height / 3 },
      { x: x + width + 36, y: y - 36 },
      { x: x + width / 2, y: y - 36 },
    ].map((point) => translatePoint(point, source.parent, edge.parent));
  }

  /** Virtual endpoints used for editing; the visible border points are outputs. */
  endpointCenters(
    edge: GRoutableElement,
    options: RouteOptions = {},
  ): { source: Point; target: Point } | undefined {
    if (!edge.source || !edge.target) return;
    const position = (
      endpoint: GConnectableElement,
      counterpart: GConnectableElement,
      offset?: Point,
      bounds?: Bounds,
    ): Point => {
      const local =
        endpoint instanceof GPort
          ? portOuterAnchor(endpoint.bounds, portSide(endpoint))
          : Bounds.center(bounds ?? groupHeader(endpoint, counterpart) ?? endpoint.bounds);
      const point = translatePoint(local, endpoint.parent, edge.parent);
      return { x: point.x + (offset?.x ?? 0), y: point.y + (offset?.y ?? 0) };
    };
    return {
      source: position(edge.source, edge.target, options.sourceOffset, options.sourceLabel?.bounds),
      target: position(edge.target, edge.source, options.targetOffset, options.targetLabel?.bounds),
    };
  }

  /** Recompute both attachments for a node drag without mutating the live graph. */
  routeWithMovedNodes(
    edge: GRoutableElement,
    sourceMoved: boolean,
    targetMoved: boolean,
    delta: Point,
  ): RoutedPoint[] {
    const options: RouteOptions = {
      sourceOffset: sourceMoved ? delta : undefined,
      targetOffset: targetMoved ? delta : undefined,
    };
    let bends = edge.routingPoints.length ? edge.routingPoints : this.defaultBends(edge);
    const implicitLoop =
      !edge.routingPoints.length && bends.length > 0 && sourceMoved && targetMoved;
    if (sourceMoved && targetMoved)
      bends = bends.map((point) => ({ x: point.x + delta.x, y: point.y + delta.y }));
    else if (edgeRouting(edge) === "orthogonal-rounded") {
      const centers = this.endpointCenters(edge, options);
      if (centers)
        bends = recenterOrthogonalRoute(this.route(edge), centers.source, centers.target).slice(
          1,
          -1,
        );
    }
    const route = this.routeWithBends(edge, bends, options);
    return implicitLoop
      ? route.map((point) =>
          point.kind === "linear" ? { ...point, pointIndex: undefined } : point,
        )
      : route;
  }

  routeWithBends(
    edge: GRoutableElement,
    bends: readonly Point[],
    options: RouteOptions = {},
  ): RoutedPoint[] {
    const { source, target } = edge;
    if (!source || !target) return [];
    const sourceId = labelEdgeId(source),
      targetId = labelEdgeId(target);
    if (sourceId && !options.sourceLabel)
      options = { ...options, sourceLabel: this.liveLabelAttachment(source, sourceId) };
    if (targetId && !options.targetLabel)
      options = { ...options, targetLabel: this.liveLabelAttachment(target, targetId) };
    const points = bends.length ? bends : this.defaultBends(edge, options.sourceLabel?.bounds);
    const centers = this.endpointCenters(edge, options)!;
    const first = points[0] ?? centers.target;
    const last = points.at(-1) ?? centers.source;
    const automatic =
      !options.manual &&
      edgeRouting(edge) === "orthogonal-rounded" &&
      (edge as GEdge).args?.routeMode === "auto" &&
      points.length > 0;
    const bodyAnchor = (
      node: GConnectableElement,
      counterpart: GConnectableElement,
      toward: Point,
      offset: Point | undefined,
      correction = 0,
      label?: EdgeLabelAttachment,
    ): Point => {
      const local = translatePoint(toward, edge.parent, node.parent);
      if (label) {
        const attachment = offset ? translateEdgeLabelAttachment(label, offset) : label;
        return translatePoint(this.labelAnchor(node, attachment, local), node.parent, edge.parent);
      }
      const header = groupHeader(node, counterpart),
        body = header ?? node.bounds;
      const bounds = { ...body, x: body.x + (offset?.x ?? 0), y: body.y + (offset?.y ?? 0) };
      const shape = header
        ? "rect"
        : ((node as GNode & { args?: { shape?: NodeShape } }).args?.shape ?? "rect");
      const anchor = automatic
        ? orthogonalBodyAnchor(bounds, shape, local)
        : centerBodyAnchor(bounds, shape, local, correction + 0.5 * node.strokeWidth);
      return translatePoint(anchor, node.parent, edge.parent);
    };
    const sourceAnchor =
      source instanceof GPort
        ? centers.source
        : bodyAnchor(
            source,
            target,
            first,
            options.sourceOffset,
            edge.sourceAnchorCorrection,
            options.sourceLabel,
          );
    const targetAnchor =
      target instanceof GPort
        ? centers.target
        : bodyAnchor(
            target,
            source,
            last,
            options.targetOffset,
            edge.targetAnchorCorrection,
            options.targetLabel,
          );
    return [
      { ...sourceAnchor, kind: "source" },
      ...points.map(
        (point, pointIndex): RoutedPoint => ({
          ...point,
          kind: "linear",
          pointIndex: bends.length ? pointIndex : undefined,
        }),
      ),
      { ...targetAnchor, kind: "target" },
    ];
  }

  override getInnerHandlePosition(
    edge: GRoutableElement,
    route: RoutedPoint[],
    handle: GRoutingHandle,
  ): Point | undefined {
    if (handle.kind !== "line") return undefined;
    // Inner handles correspond to the persisted polyline, not the extra pieces
    // used to round corners in the rendered path.
    const segments = routeSegments(route, usesSmoothRouting(edge));
    const index =
      !edge.routingPoints.length && segments.length > 1
        ? Math.floor(segments.length / 2)
        : handle.pointIndex + 1;
    const segment = segments[index];
    return segment ? routePoint(segment, 0.5) : undefined;
  }

  override applyInnerHandleMoves(edge: GRoutableElement, moves: ResolvedHandleMove[]): void {
    if (!edge.routingPoints.length && moves.some((move) => move.handle.kind === "line")) {
      const automatic = this.defaultBends(edge);
      if (automatic.length) {
        edge.routingPoints.push(...automatic);
        for (const move of moves) {
          if (move.handle.kind === "line")
            move.handle.pointIndex = Math.floor((automatic.length + 1) / 2) - 1;
        }
        for (const handle of edge.children) {
          if (handle instanceof GRoutingHandle && handle.kind === "target")
            handle.pointIndex = automatic.length;
        }
      }
    }
    super.applyInnerHandleMoves(edge, moves);
  }

  // Routing points store decisions made by the user. Reconnection and rendering
  // can derive different anchors while retaining each stored bend.
  override cleanupRoutingPoints(): void {}
}
