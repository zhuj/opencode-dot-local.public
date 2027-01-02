import { routePoint, routeSegments } from "./client/routing.js";
import { effectiveEdgeRouting } from "./connection-preferences.js";
import {
  ContainerOccurrenceIndex,
  groupEndpointBounds,
  viewGroupFrames,
} from "./container-presentation.js";
import type {
  Bounds,
  DiagramDisplayOptions,
  DiagramView,
  EdgeRouting,
  ModelDocument,
  NodeOccurrence,
  Point,
  Profile,
} from "./contracts.js";
import { centerBodyAnchor, orthogonalBodyAnchor } from "./edge-anchors.js";
import { curveCaptionAnchor } from "./edge-caption-curve.js";
import {
  type CaptionRouteOptions,
  type EdgeLabelAttachment,
  effectiveLabelAppearance,
  placedRouteLabel,
  pointAtCaptionOffset,
  routeCaption,
} from "./edge-labels.js";
import { portTabs } from "./port-geometry.js";
import { portsForView } from "./port-placement.js";
import { ALL_VIEW_ID, viewRelationshipCaption } from "./projections.js";
import { relationObjectSourceId } from "./relation-object-identity.js";
import { measureSchematicCaption } from "./schematic-geometry.js";
import { edgeTypeForView, nodeTypeForView } from "./view-representation.js";

const center = (bounds: Bounds): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});

/** A relation card only follows an edge when that exact appearance opts in. */
export function edgeLabelBindings(document: ModelDocument, view: DiagramView): Map<string, string> {
  const bindings = new Map<string, string>();
  const allEdges =
    view.id === ALL_VIEW_ID
      ? new Map(Object.values(view.edges).map((edge) => [edge.relationshipId, edge.id]))
      : undefined;
  for (const node of Object.values(view.nodes)) {
    const entity = document.entities[node.entityId];
    const relationshipId = entity && relationObjectSourceId(entity);
    if (!relationshipId) continue;
    const edgeId = view.nodeHints?.[node.id]?.edgeOccurrenceId ?? allEdges?.get(relationshipId);
    const edge = edgeId && view.edges[edgeId];
    if (edge && edge.relationshipId === relationshipId) bindings.set(node.id, edge.id);
  }
  return bindings;
}

/** The axis-aligned envelope can be used for extents, not for a rotated attachment. */
export function edgeLabelBounds(
  label: unknown,
  points: readonly Point[],
  routes: EdgeRouting | CaptionRouteOptions,
  placement?: CaptionRouteOptions["placement"],
): Bounds {
  const options = typeof routes === "string" ? { routing: routes, placement } : routes;
  return edgeLabelAttachment(label, points, options).bounds;
}

export function edgeLabelAttachment(
  label: unknown,
  points: readonly Point[],
  options: CaptionRouteOptions,
): EdgeLabelAttachment {
  const text = typeof label === "string" ? label.replace(/\r\n?/g, "\n") : "";
  if (!text.trim()) {
    const { routing, placement } = options;
    const curve = placement?.basis === "curve" && curveCaptionAnchor(points, routing, placement);
    const placed =
      curve && placement
        ? pointAtCaptionOffset(curve, placement.offset)
        : placement?.basis === "curve"
          ? routeCaption(" ", points, options)
          : placement && placedRouteLabel(" ", points, placement);
    const visible = routeSegments(points, routing),
      segment = visible[Math.floor(visible.length / 2)];
    const point = placed ?? (segment ? routePoint(segment, 0.5) : (points[0] ?? { x: 0, y: 0 }));
    return { bounds: { x: point.x - 6, y: point.y - 6, width: 12, height: 12 } };
  }
  const caption = routeCaption(text, points, options);
  if (caption) return caption;
  const size = measureSchematicCaption(text);
  return {
    bounds: {
      x: (points[0]?.x ?? 0) - size.width / 2,
      y: (points[0]?.y ?? 0) - 14,
      ...size,
    },
  };
}

export function edgeLabelAttachmentPoint(
  { bounds, orientation }: EdgeLabelAttachment,
  toward: Point,
): Point {
  const fallback = orientation?.pivot ?? center(bounds);
  if (!Number.isFinite(toward.x) || !Number.isFinite(toward.y)) return fallback;
  if (!orientation) return centerBodyAnchor(bounds, "rect", toward);
  const { localRect, pivot, angle } = orientation;
  const radians = (angle * Math.PI) / 180;
  const sin = Math.sin(radians),
    cos = Math.cos(radians);
  const dx = toward.x - pivot.x,
    dy = toward.y - pivot.y;
  const local = centerBodyAnchor(localRect, "rect", {
    x: dx * cos + dy * sin,
    y: -dx * sin + dy * cos,
  });
  const x = pivot.x + local.x * cos - local.y * sin;
  const y = pivot.y + local.x * sin + local.y * cos;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : fallback;
}

export function translateEdgeLabelAttachment(
  { bounds, orientation }: EdgeLabelAttachment,
  { x, y }: Point,
): EdgeLabelAttachment {
  const movedBounds = { ...bounds, x: bounds.x + x, y: bounds.y + y };
  if (!orientation) return { bounds: movedBounds };
  const { pivot } = orientation;
  return {
    bounds: movedBounds,
    orientation: { ...orientation, pivot: { x: pivot.x + x, y: pivot.y + y } },
  };
}

export interface EdgeLabelGeometry {
  /** Derived bounds only. The saved layout and semantic entities are untouched. */
  nodes: Record<string, NodeOccurrence>;
  routes: Map<string, Point[]>;
  anchors: Map<string, Bounds>;
  bindings: Map<string, string>;
  captions: Map<string, string>;
}

/** Shared geometry for projection, layout repair, and standalone SVG output. */
export function resolveEdgeLabelGeometry(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  display: DiagramDisplayOptions = {},
): EdgeLabelGeometry {
  const bindings = edgeLabelBindings(document, view);
  const nodes = { ...view.nodes },
    routes = new Map<string, Point[]>(),
    anchors = new Map<string, Bounds>();
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const captions = new Map(
    Object.values(view.edges).map((edge) => {
      const relationship = document.relationships[edge.relationshipId],
        type = relationship && edgeTypes.get(relationship.type);
      return [
        edge.id,
        relationship && type
          ? viewRelationshipCaption(
              relationship,
              edgeTypeForView(type, display, relationship),
              profile.id,
              edge.labelAppearance?.mode ?? view.layout?.caption,
            )
          : "",
      ];
    }),
  );
  const ports = portsForView(document, profile, view, display);
  const portLayouts = new Map(
    Object.values(view.nodes).map((node) => [node.id, portTabs(ports.get(node.id), node)]),
  );
  const index = new ContainerOccurrenceIndex(document, profile, view);
  const frames = viewGroupFrames(document, profile, view, display, undefined, { index });
  const active = new Set<string>();

  type RouteEndpoint = NodeOccurrence & Pick<EdgeLabelAttachment, "orientation">;

  function route(id: string, depth = 0): Point[] {
    const cached = routes.get(id);
    if (cached) return cached;
    const edge = view.edges[id],
      relationship = edge && document.relationships[edge.relationshipId];
    if (!edge || !relationship) return [];
    // Semantic relation cycles are legal. Cut only the recursive geometry
    // dependency, using saved finite bounds instead of a previous render frame.
    const fallback = active.has(id) || depth >= 128;
    if (!fallback) active.add(id);
    const endpoint = (nodeId: string): RouteEndpoint | undefined => {
      const node = view.nodes[nodeId],
        backing = bindings.get(nodeId);
      if (!node || !backing || fallback) return node;
      const points = route(backing, depth + 1),
        { bounds, orientation } = labelAttachment(backing, points);
      return { ...node, ...bounds, ...(orientation ? { orientation } : {}) };
    };
    const source = endpoint(edge.sourceOccurrenceId),
      target = endpoint(edge.targetOccurrenceId);
    if (!source || !target) {
      if (!fallback) active.delete(id);
      return [];
    }
    const routing = effectiveEdgeRouting(edge, view.layout);
    const bends = edge.routingPoints?.length
      ? edge.routingPoints
      : source.id === target.id
        ? [
            { x: source.x + source.width + 36, y: source.y + source.height / 3 },
            { x: source.x + source.width + 36, y: source.y - 36 },
            { x: source.x + source.width / 2, y: source.y - 36 },
          ]
        : [];
    const portPoint = (node: NodeOccurrence, portId: string | undefined): Point | undefined => {
      if (bindings.has(node.id)) return;
      const port =
        portId === undefined
          ? undefined
          : portLayouts.get(node.id)?.find((port) => port.id === portId);
      return port ? { x: node.x + port.anchor.x, y: node.y + port.anchor.y } : undefined;
    };
    const sourcePort = portPoint(source, relationship.sourcePortId),
      targetPort = portPoint(target, relationship.targetPortId);
    const anchor = (node: RouteEndpoint, toward: Point, other: NodeOccurrence): Point => {
      const backing = bindings.get(node.id);
      if (backing)
        return captions.get(backing)?.trim()
          ? edgeLabelAttachmentPoint(
              node.orientation ? { bounds: node, orientation: node.orientation } : { bounds: node },
              toward,
            )
          : center(node);
      const entity = document.entities[node.entityId],
        type = nodeTypes.get(entity?.type);
      const header = groupEndpointBounds(frames.get(node.id), other.id);
      const shape =
        !header && type && entity ? nodeTypeForView(type, display, entity).shape : "rect";
      const body =
        routing === "orthogonal-rounded" && edge.routeMode === "auto" && bends.length
          ? orthogonalBodyAnchor
          : centerBodyAnchor;
      return body(header ?? node, shape, toward);
    };
    const sourceBody = groupEndpointBounds(frames.get(source.id), target.id) ?? source;
    const targetBody = groupEndpointBounds(frames.get(target.id), source.id) ?? target;
    const points = [
      sourcePort ?? anchor(source, bends[0] ?? targetPort ?? center(targetBody), target),
      ...bends,
      targetPort ?? anchor(target, bends.at(-1) ?? sourcePort ?? center(sourceBody), source),
    ];
    if (!fallback) {
      active.delete(id);
      routes.set(id, points);
    }
    return points;
  }
  function labelAttachment(id: string, points: readonly Point[]): EdgeLabelAttachment {
    const edge = view.edges[id];
    return edgeLabelAttachment(captions.get(id) ?? "", points, {
      routing: effectiveEdgeRouting(edge ?? {}, view.layout),
      placement: edge?.labelPlacement,
      appearance: effectiveLabelAppearance(edge?.labelAppearance, view.layout),
    });
  }
  for (const edge of Object.values(view.edges).sort((a, b) => a.id.localeCompare(b.id)))
    route(edge.id);
  for (const edge of Object.values(view.edges))
    anchors.set(edge.id, labelAttachment(edge.id, routes.get(edge.id) ?? []).bounds);
  for (const [nodeId, edgeId] of bindings)
    nodes[nodeId] = { ...nodes[nodeId]!, ...anchors.get(edgeId)! };
  return { nodes, routes, anchors, bindings, captions };
}
