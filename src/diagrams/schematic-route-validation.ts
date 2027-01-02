import { DEFAULT_MINIMUM_NODE_EDGE_DISTANCE } from "./connection-preferences.js";
import type { Bounds, Point } from "./contracts.js";
import { orthogonalBodyAnchor } from "./edge-anchors.js";
import { type PortSide, portOutward, portTabs } from "./port-geometry.js";
import type { SchematicEndpoint } from "./schematic-endpoints.js";
import {
  inflate,
  type SchematicSpatialIndex,
  samePoint,
  schematicRound,
  segmentBounds,
} from "./schematic-geometry.js";
import { schematicSegmentCrossesBounds } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";

type Obstacle = Bounds & { id: string };

/** The authoritative full-path guard, shared by fresh candidates and reused routes. */
export function schematicPathProblem(
  points: readonly Point[],
  source: SchematicEndpoint,
  target: SchematicEndpoint,
  obstacles: SchematicSpatialIndex<Obstacle>,
  clearance = DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
): string | undefined {
  if (points.length < 2 || points.length > 130)
    return points.length > 130 ? "more than 128 bends" : "no route";
  if (!samePoint(points[0], source.anchor) || !samePoint(points.at(-1)!, target.anchor))
    return "invalid endpoints";
  if (
    points.some(
      (point) =>
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        Math.abs(point.x) > 1_000_000 ||
        Math.abs(point.y) > 1_000_000,
    )
  )
    return "coordinates outside the supported range";
  const normalS = portOutward(source.side),
    normalT = portOutward(target.side);
  if (
    (points[1].x - points[0].x) * normalS.x + (points[1].y - points[0].y) * normalS.y <
      clearance - 0.01 ||
    (points.at(-2)!.x - points.at(-1)!.x) * normalT.x +
      (points.at(-2)!.y - points.at(-1)!.y) * normalT.y <
      clearance - 0.01
  )
    return "no clear outward endpoint stub";
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (
      Math.abs(a.x - b.x) > 0.001 &&
      Math.abs(a.y - b.y) > 0.001 &&
      i > 2 &&
      i < points.length - 2
    )
      return "non-orthogonal core segment";
    if (
      obstacles.query(segmentBounds(a, b, 0.1)).some((rect) => {
        if (
          (i === 1 && rect.id === source.nodeId) ||
          (i === points.length - 1 && rect.id === target.nodeId)
        )
          return false;
        return schematicSegmentCrossesBounds(a, b, rect);
      })
    )
      return "a blocked obstacle corridor";
  }
}

function retainedEndpoint(
  node: SchematicNode,
  portId: string | undefined,
  bend: Point,
): SchematicEndpoint | undefined {
  if (node.slotDisplay === "collapsed") portId = undefined;
  const port =
    portId === undefined
      ? undefined
      : portTabs(node.ports, node.occurrence).find((tab) => tab.id === portId);
  if (portId !== undefined && !port) return;
  const value = port
    ? { x: node.occurrence.x + port.anchor.x, y: node.occurrence.y + port.anchor.y }
    : orthogonalBodyAnchor(node.occurrence, node.type.shape, bend);
  const anchor = { x: schematicRound(value.x), y: schematicRound(value.y) };
  let side: PortSide | undefined = port?.side;
  if (!side) {
    // Inferring a body side only from bend-anchor would accept an inward ray
    // when an old bend is now inside a moved/resized body (notably a self-loop).
    const bounds = node.occurrence;
    if (bend.y >= bounds.y && bend.y <= bounds.y + bounds.height) {
      if (bend.x >= bounds.x + bounds.width) side = "right";
      else if (bend.x <= bounds.x) side = "left";
    }
    if (!side && bend.x >= bounds.x && bend.x <= bounds.x + bounds.width) {
      if (bend.y >= bounds.y + bounds.height) side = "bottom";
      else if (bend.y <= bounds.y) side = "top";
    }
    if (!side) return;
  }
  return {
    anchor,
    stub: { ...bend },
    lead: [anchor, { ...bend }],
    side,
    nodeId: node.occurrence.id,
    ...(portId === undefined ? {} : { portId }),
  };
}

/** A moved outline must not turn an old remote bend into a long diagonal fan. */
function terminalFanContains(
  a: Point,
  b: Point,
  node: SchematicNode,
  endpoint: SchematicEndpoint,
  minimumEdgeDistance: number,
  firstNamed = false,
  clearance = DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
): boolean {
  const normal = portOutward(endpoint.side),
    envelope = inflate(node.envelope, clearance);
  const face =
    endpoint.side === "left"
      ? envelope.x
      : endpoint.side === "right"
        ? envelope.x + envelope.width
        : endpoint.side === "top"
          ? envelope.y
          : envelope.y + envelope.height;
  const horizontal = endpoint.side === "left" || endpoint.side === "right";
  const maxNormal =
    (face - (horizontal ? endpoint.anchor.x : endpoint.anchor.y)) *
      (horizontal ? normal.x : normal.y) +
    Math.max(6, minimumEdgeDistance) +
    0.01;
  return [a, b].every((point) => {
    const dx = point.x - endpoint.anchor.x,
      dy = point.y - endpoint.anchor.y;
    const outward = dx * normal.x + dy * normal.y,
      tangent = horizontal ? dy : dx;
    return (
      outward >= -0.01 &&
      outward <= maxNormal &&
      Math.abs(tangent) <= (firstNamed ? 4 : Math.max(28, minimumEdgeDistance * 4 + 4)) + 0.01
    );
  });
}

function retainedTerminalClear(
  points: readonly Point[],
  node: SchematicNode,
  endpoint: SchematicEndpoint,
): boolean {
  const tabs = portTabs(node.ports, node.occurrence);
  for (let index = 1; index < Math.min(3, points.length); index++) {
    const a = points[index - 1],
      b = points[index];
    if (
      (endpoint.portId !== undefined || index > 1) &&
      schematicSegmentCrossesBounds(a, b, node.occurrence)
    )
      return false;
    if (
      tabs.some(
        (tab) =>
          tab.id !== endpoint.portId &&
          schematicSegmentCrossesBounds(a, b, {
            x: node.occurrence.x + tab.x,
            y: node.occurrence.y + tab.y,
            width: tab.width,
            height: tab.height,
          }),
      )
    )
      return false;
    if (Math.abs(a.x - b.x) <= 0.001 || Math.abs(a.y - b.y) <= 0.001) continue;
    // Body attachments are normal to the current outline; only their second,
    // short fan can be diagonal. Named anchors can have two local fan segments.
    if (index === 1 && endpoint.portId === undefined) return false;
  }
  return true;
}

/**
 * Existing automatic geometry is only a candidate. Its anchors, port sides,
 * terminal fans and every obstacle are checked again against the fresh graph.
 * Pairwise semantic sharing is checked by the caller against retained routes.
 */
export function reusableSchematicPath(
  edge: SchematicEdge,
  nodes: ReadonlyMap<string, SchematicNode>,
  obstacles: SchematicSpatialIndex<Obstacle>,
  minimumEdgeDistance = 18,
  clearance = DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
): Point[] | undefined {
  const occurrence = edge.occurrence,
    bends = occurrence.routingPoints;
  if (
    occurrence.routeMode !== "auto" ||
    occurrence.routing !== "orthogonal-rounded" ||
    !bends?.length ||
    bends.length > 128
  )
    return;
  const sourceNode = nodes.get(occurrence.sourceOccurrenceId),
    targetNode = nodes.get(occurrence.targetOccurrenceId);
  if (
    !sourceNode ||
    !targetNode ||
    bends.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))
  )
    return;
  const source = retainedEndpoint(sourceNode, edge.relationship.sourcePortId, bends[0]);
  const target = retainedEndpoint(targetNode, edge.relationship.targetPortId, bends.at(-1)!);
  if (!source || !target) return;
  const points = [source.anchor, ...bends.map((point) => ({ ...point })), target.anchor];
  // On a short path the source's fan may also be the target's second segment.
  // Require each diagonal to belong to either real terminal, rather than both.
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1],
      b = points[index];
    if (Math.abs(a.x - b.x) <= 0.001 || Math.abs(a.y - b.y) <= 0.001) continue;
    const sourceFan =
      index <= 2 &&
      (index !== 1 || source.portId !== undefined) &&
      terminalFanContains(
        a,
        b,
        sourceNode,
        source,
        minimumEdgeDistance,
        index === 1 && source.portId !== undefined,
        clearance,
      );
    const targetFan =
      index >= points.length - 2 &&
      (index !== points.length - 1 || target.portId !== undefined) &&
      terminalFanContains(
        a,
        b,
        targetNode,
        target,
        minimumEdgeDistance,
        index === points.length - 1 && target.portId !== undefined,
        clearance,
      );
    if (!sourceFan && !targetFan) return;
  }
  if (
    !retainedTerminalClear(points, sourceNode, source) ||
    !retainedTerminalClear([...points].reverse(), targetNode, target) ||
    schematicPathProblem(points, source, target, obstacles, clearance)
  )
    return;
  return points;
}
