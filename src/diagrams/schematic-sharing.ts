import type { Bounds, Point } from "./contracts.js";
import { SchematicSpatialIndex, segmentBounds } from "./schematic-geometry.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";

const epsilon = 1e-6;
export interface SchematicRoutedEdge {
  edge: SchematicEdge;
  points: readonly Point[];
}
export interface SchematicOverlap {
  edgeId: string;
  from: Point;
  to: Point;
}

/** Caption visibility and presentation labels never change the identity of a connection. */
export function schematicSharingKey(
  edge: SchematicEdge,
  end: "source" | "target",
  nodes: ReadonlyMap<string, SchematicNode>,
): string {
  const nodeId =
    end === "source" ? edge.occurrence.sourceOccurrenceId : edge.occurrence.targetOccurrenceId;
  const portId = end === "source" ? edge.relationship.sourcePortId : edge.relationship.targetPortId;
  const port =
    portId === undefined ? undefined : nodes.get(nodeId)?.ports?.find((port) => port.id === portId);
  const name = portId === undefined ? null : port?.label.trim() || portId;
  return JSON.stringify([
    end,
    nodeId,
    edge.relationship.type,
    edge.groupingTitle ?? edge.relationship.label ?? "",
    name,
  ]);
}

function length(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
function equal(a: Point, b: Point): boolean {
  return length(a, b) < epsilon;
}

/** Geometric common prefix, independent of redundant collinear bend coordinates. */
export function schematicCommonPrefix(first: readonly Point[], second: readonly Point[]): number {
  if (!first.length || !second.length || !equal(first[0], second[0])) return 0;
  let i = 1,
    j = 1,
    point = first[0],
    total = 0;
  while (i < first.length && j < second.length) {
    const a = first[i],
      b = second[j],
      al = length(point, a),
      bl = length(point, b);
    if (al < epsilon) {
      i++;
      continue;
    }
    if (bl < epsilon) {
      j++;
      continue;
    }
    const ax = (a.x - point.x) / al,
      ay = (a.y - point.y) / al;
    const bx = (b.x - point.x) / bl,
      by = (b.y - point.y) / bl;
    if (Math.abs(ax * by - ay * bx) > epsilon || ax * bx + ay * by < 0) break;
    const distance = Math.min(al, bl);
    total += distance;
    point = { x: point.x + ax * distance, y: point.y + ay * distance };
    if (al <= distance + epsilon) i++;
    if (bl <= distance + epsilon) j++;
  }
  return total;
}

function segments(points: readonly Point[]) {
  let distance = 0;
  return points.slice(1).flatMap((end, index) => {
    const start = points[index],
      span = length(start, end),
      offset = distance;
    distance += span;
    return span < epsilon ? [] : [{ start, end, span, offset }];
  });
}

/** Positive-length collinear overlap; point crossings are intentionally not conflicts. */
export function schematicSegmentOverlap(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
): { from: Point; to: Point; a0: number; a1: number; b0: number; b1: number } | undefined {
  const al = length(a, b),
    bl = length(c, d);
  if (al < epsilon || bl < epsilon) return;
  const ax = (b.x - a.x) / al,
    ay = (b.y - a.y) / al;
  const bx = (d.x - c.x) / bl,
    by = (d.y - c.y) / bl;
  if (
    Math.abs(ax * by - ay * bx) > epsilon ||
    Math.abs((c.x - a.x) * ay - (c.y - a.y) * ax) > epsilon
  )
    return;
  const t0 = (c.x - a.x) * ax + (c.y - a.y) * ay,
    t1 = (d.x - a.x) * ax + (d.y - a.y) * ay;
  const a0 = Math.max(0, Math.min(t0, t1)),
    a1 = Math.min(al, Math.max(t0, t1));
  if (a1 - a0 <= epsilon) return;
  const from = { x: a.x + ax * a0, y: a.y + ay * a0 },
    to = { x: a.x + ax * a1, y: a.y + ay * a1 };
  const u0 = (from.x - c.x) * bx + (from.y - c.y) * by,
    u1 = (to.x - c.x) * bx + (to.y - c.y) * by;
  return { from, to, a0, a1, b0: Math.min(u0, u1), b1: Math.max(u0, u1) };
}

export function schematicOverlapProblem(
  candidate: SchematicRoutedEdge,
  others: readonly SchematicRoutedEdge[],
  nodes: ReadonlyMap<string, SchematicNode>,
): SchematicOverlap | undefined {
  const a = segments(candidate.points),
    totalA = a.length ? a.at(-1)!.offset + a.at(-1)!.span : 0;
  for (const other of others) {
    if (other.edge.occurrence.id === candidate.edge.occurrence.id) continue;
    const b = segments(other.points),
      totalB = b.length ? b.at(-1)!.offset + b.at(-1)!.span : 0;
    const prefix =
      schematicSharingKey(candidate.edge, "source", nodes) ===
      schematicSharingKey(other.edge, "source", nodes)
        ? schematicCommonPrefix(candidate.points, other.points)
        : 0;
    const suffix =
      schematicSharingKey(candidate.edge, "target", nodes) ===
      schematicSharingKey(other.edge, "target", nodes)
        ? schematicCommonPrefix([...candidate.points].reverse(), [...other.points].reverse())
        : 0;
    for (const first of a)
      for (const second of b) {
        const shared = schematicSegmentOverlap(first.start, first.end, second.start, second.end);
        if (!shared) continue;
        if (
          first.offset + shared.a1 <= prefix + epsilon &&
          second.offset + shared.b1 <= prefix + epsilon
        )
          continue;
        if (
          first.offset + shared.a0 >= totalA - suffix - epsilon &&
          second.offset + shared.b0 >= totalB - suffix - epsilon
        )
          continue;
        return { edgeId: other.edge.occurrence.id, from: shared.from, to: shared.to };
      }
  }
}

/** Terminal fans can be diagonal. Touching an obstacle boundary remains permitted. */
export function schematicSegmentCrossesBounds(a: Point, b: Point, bounds: Bounds): boolean {
  const inset = 0.001,
    minX = bounds.x + inset,
    maxX = bounds.x + bounds.width - inset;
  const minY = bounds.y + inset,
    maxY = bounds.y + bounds.height - inset;
  if (maxX <= minX || maxY <= minY) return false;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  let low = 0,
    high = 1;
  for (const [p, q] of [
    [-dx, a.x - minX],
    [dx, maxX - a.x],
    [-dy, a.y - minY],
    [dy, maxY - a.y],
  ]) {
    if (Math.abs(p) < epsilon) {
      if (q < 0) return false;
      continue;
    }
    const ratio = q / p;
    if (p < 0) low = Math.max(low, ratio);
    else high = Math.min(high, ratio);
    if (low > high) return false;
  }
  return high >= 0 && low <= 1;
}

/** Include the angular tolerance used by the exact overlap predicate in spatial lookups. */
export function schematicOverlapBounds(start: Point, end: Point): Bounds {
  return segmentBounds(start, end, epsilon * (length(start, end) + 1));
}

interface CachedSchematicRoute {
  route: SchematicRoutedEdge;
  order: number;
  segments: ReturnType<typeof segments>;
  total: number;
  sourceKey: string;
  targetKey: string;
  reversed: Point[];
}
interface IndexedSchematicSegment extends Bounds {
  route: CachedSchematicRoute;
  segment: number;
}

/** A routing-pass index over immutable accepted paths. Create a new index after any geometry/port change. */
export class SchematicOverlapIndex {
  private readonly index = new SchematicSpatialIndex<IndexedSchematicSegment>(512);
  private count = 0;
  constructor(private readonly nodes: ReadonlyMap<string, SchematicNode>) {}
  private prepare(route: SchematicRoutedEdge, order: number): CachedSchematicRoute {
    const parts = segments(route.points),
      last = parts.at(-1);
    return {
      route,
      order,
      segments: parts,
      total: last ? last.offset + last.span : 0,
      sourceKey: schematicSharingKey(route.edge, "source", this.nodes),
      targetKey: schematicSharingKey(route.edge, "target", this.nodes),
      reversed: [...route.points].reverse(),
    };
  }
  add(route: SchematicRoutedEdge): void {
    const cached = this.prepare(route, this.count++);
    cached.segments.forEach((part, segment) =>
      this.index.add({ ...schematicOverlapBounds(part.start, part.end), route: cached, segment }),
    );
  }
  problem(candidate: SchematicRoutedEdge): SchematicOverlap | undefined {
    const a = this.prepare(candidate, -1);
    type Shared = NonNullable<ReturnType<typeof schematicSegmentOverlap>>;
    const matches = new Map<
      CachedSchematicRoute,
      { first: number; second: number; shared: Shared }[]
    >();
    a.segments.forEach((part, first) => {
      for (const entry of this.index.query(schematicOverlapBounds(part.start, part.end))) {
        if (entry.route.route.edge.occurrence.id === candidate.edge.occurrence.id) continue;
        const other = entry.route.segments[entry.segment];
        const shared = schematicSegmentOverlap(part.start, part.end, other.start, other.end);
        if (!shared) continue;
        const values = matches.get(entry.route) ?? [];
        values.push({ first, second: entry.segment, shared });
        matches.set(entry.route, values);
      }
    });
    // Keep the original checker order, including which conflicting edge is reported.
    for (const [b, overlaps] of [...matches].sort(([a], [b]) => a.order - b.order)) {
      const prefix =
        a.sourceKey === b.sourceKey ? schematicCommonPrefix(candidate.points, b.route.points) : 0;
      const suffix =
        a.targetKey === b.targetKey ? schematicCommonPrefix(a.reversed, b.reversed) : 0;
      overlaps.sort((a, b) => a.first - b.first || a.second - b.second);
      for (const { first, second, shared } of overlaps) {
        const partA = a.segments[first],
          partB = b.segments[second];
        if (
          partA.offset + shared.a1 <= prefix + epsilon &&
          partB.offset + shared.b1 <= prefix + epsilon
        )
          continue;
        if (
          partA.offset + shared.a0 >= a.total - suffix - epsilon &&
          partB.offset + shared.b0 >= b.total - suffix - epsilon
        )
          continue;
        return { edgeId: b.route.edge.occurrence.id, from: shared.from, to: shared.to };
      }
    }
  }
}
