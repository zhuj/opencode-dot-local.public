import { groupEndpointBounds } from "./container-presentation.js";
import type { Bounds, Point } from "./contracts.js";
import { nodePortBounds, portTabs } from "./port-geometry.js";
import { inflate, SchematicSpatialIndex } from "./schematic-geometry.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";

export type RoutingObstacle = Bounds & { id: string };
const endpoints = (edge: SchematicEdge) => [
  edge.occurrence.sourceOccurrenceId,
  edge.occurrence.targetOccurrenceId,
];
export const schematicFrameOpen = (node: SchematicNode, edge: SchematicEdge): boolean =>
  !!node.groupFrame && endpoints(edge).some((id) => node.groupFrame!.effectiveMembers.includes(id));
export const withinBounds = (inner: Bounds, outer: Bounds, tolerance = 0.001): boolean =>
  inner.x >= outer.x - tolerance &&
  inner.y >= outer.y - tolerance &&
  inner.x + inner.width <= outer.x + outer.width + tolerance &&
  inner.y + inner.height <= outer.y + outer.height + tolerance;

/** Internal owner links use the same header attachment as the canvas and SVG.
 * Explicit named ports remain on the original native shell. */
export function schematicGroupEndpoint(
  node: SchematicNode,
  otherId: string,
  portId?: string,
): SchematicNode {
  if (portId !== undefined && node.slotDisplay !== "collapsed") return node;
  const bounds = groupEndpointBounds(node.groupFrame, otherId);
  return bounds
    ? {
        ...node,
        occurrence: { ...node.occurrence, ...bounds },
        envelope: bounds,
        type: { ...node.type, shape: "rect" },
        ports: undefined,
        exteriorObstacles: undefined,
      }
    : node;
}

export function schematicGroupEndpoints(
  nodes: ReadonlyMap<string, SchematicNode>,
  edge: SchematicEdge,
): {
  source?: SchematicNode;
  target?: SchematicNode;
} {
  const [a, b] = endpoints(edge),
    source = nodes.get(a),
    target = nodes.get(b);
  return {
    source: source && schematicGroupEndpoint(source, b, edge.relationship.sourcePortId),
    target: target && schematicGroupEndpoint(target, a, edge.relationship.targetPortId),
  };
}

/** A frame is open to a connection only when it actually encloses an endpoint.
 * Headers, native rails, lower symbols and named port tabs still reserve ink. */
export function schematicNodeObstacles(node: SchematicNode, edge: SchematicEdge): Bounds[] {
  const frame = node.groupFrame;
  if (!frame || !schematicFrameOpen(node, edge)) return [node.envelope];
  return [
    ...frame.reserved,
    ...(node.exteriorObstacles ?? []),
    ...portTabs(node.ports, node.occurrence).map((tab) => ({
      x: node.occurrence.x + tab.x,
      y: node.occurrence.y + tab.y,
      width: tab.width,
      height: tab.height,
    })),
  ];
}

/** Both members stay inside every shared enclosing content region. */
export function schematicCommonGroupBounds(
  nodes: readonly SchematicNode[],
  edge: SchematicEdge,
): Bounds[] {
  return nodes.flatMap((node) =>
    node.groupFrame && endpoints(edge).every((id) => node.groupFrame!.effectiveMembers.includes(id))
      ? [node.groupFrame.content]
      : [],
  );
}

export function schematicGroupPathProblem(
  points: readonly Point[],
  nodes: readonly SchematicNode[],
  edge: SchematicEdge,
  captions: readonly Bounds[] = [],
): string | undefined {
  for (const content of schematicCommonGroupBounds(nodes, edge)) {
    if (
      points.some((point) => !withinBounds({ ...point, width: 0, height: 0 }, content)) ||
      captions.some((caption) => !withinBounds(caption, content))
    )
      return "the route or caption leaves its enclosing group";
  }
}

export function schematicGroupObstacles(
  nodes: readonly SchematicNode[],
  edge: SchematicEdge,
  clearance: number,
): RoutingObstacle[] {
  const result = nodes.flatMap((node) =>
    schematicNodeObstacles(node, edge).map((bounds) => ({
      ...inflate(bounds, clearance),
      // Endpoint-specific guards check real tabs and reserved body regions; the
      // first outward segment may occupy its own clearance, never another's.
      id: node.occurrence.id,
    })),
  );
  for (const [index, content] of schematicCommonGroupBounds(nodes, edge).entries()) {
    // A bounded visibility grid cannot escape the group's rectangle. These
    // walls cover the entire supported diagram coordinate range; the exact
    // final guard also checks rounded geometry and caption footprints.
    const low = -1_000_002,
      high = 1_000_002;
    const wall = (suffix: string, bounds: Bounds) =>
      result.push({ ...bounds, id: `\u0000group-wall:${index}:${suffix}` });
    wall("left", { x: low, y: low, width: Math.max(0, content.x - low), height: high - low });
    wall("right", {
      x: content.x + content.width,
      y: low,
      width: Math.max(0, high - content.x - content.width),
      height: high - low,
    });
    wall("top", {
      x: content.x,
      y: low,
      width: content.width,
      height: Math.max(0, content.y - low),
    });
    wall("bottom", {
      x: content.x,
      y: content.y + content.height,
      width: content.width,
      height: Math.max(0, high - content.y - content.height),
    });
  }
  return result;
}

export function schematicObstacleIndex(
  rectangles: readonly RoutingObstacle[],
): SchematicSpatialIndex<RoutingObstacle> {
  const index = new SchematicSpatialIndex<RoutingObstacle>();
  rectangles.forEach((rectangle) => index.add(rectangle));
  return index;
}

/** Adapt one legacy route search without changing its requested sharing policy.
 * Virtual obstacles are request-local; they never become model occurrences. */
export function schematicNodesForGroupRoute(
  nodes: readonly SchematicNode[],
  edge: SchematicEdge,
  cornerReserve = 0,
): SchematicNode[] {
  const [a, b] = endpoints(edge),
    adapted: SchematicNode[] = [];
  for (const node of nodes) {
    const adjusted =
      node.occurrence.id === a
        ? schematicGroupEndpoint(node, b, edge.relationship.sourcePortId)
        : node.occurrence.id === b
          ? schematicGroupEndpoint(node, a, edge.relationship.targetPortId)
          : node;
    const regions = schematicNodeObstacles(node, edge);
    adapted.push({
      ...adjusted,
      envelope: inflate(regions[0], cornerReserve),
      groupFrame: undefined,
      ...(schematicFrameOpen(node, edge) && adjusted === node && [a, b].includes(node.occurrence.id)
        ? { endpointEnvelope: inflate(nodePortBounds(node.occurrence, node.ports), cornerReserve) }
        : {}),
    });
    for (const [index, bounds] of regions.slice(1).entries())
      adapted.push({
        ...obstacleNode(
          inflate(bounds, cornerReserve),
          `\u0000group:${node.occurrence.id}:${index + 1}`,
        ),
        obstacleOwnerId: node.occurrence.id,
      });
  }
  // Pass only the walls here; real node regions were added above.
  const realCount = nodes.reduce((sum, node) => sum + schematicNodeObstacles(node, edge).length, 0);
  for (const wall of schematicGroupObstacles(nodes, edge, 0).slice(realCount))
    adapted.push(obstacleNode(wall, wall.id));
  return adapted;
}

function obstacleNode(bounds: Bounds, id: string): SchematicNode {
  return {
    occurrence: { ...bounds, id, entityId: id },
    envelope: bounds,
    type: { id, label: "", shape: "rect", color: "#000" },
    band: { id: "", order: 0 },
  };
}
