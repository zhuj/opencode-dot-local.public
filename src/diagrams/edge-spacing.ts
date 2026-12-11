import {
  DEFAULT_MINIMUM_EDGE_DISTANCE,
  MAX_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
} from "./connection-preferences.js";
import type { Bounds, EdgeOverlap, Point } from "./contracts.js";
import { inflate, SchematicSpatialIndex, segmentBounds } from "./schematic-geometry.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicNode } from "./schematic-types.js";

const epsilon = 0.001;
export function minimumEdgeDistance(value = DEFAULT_MINIMUM_EDGE_DISTANCE): number {
  if (!Number.isFinite(value) || value < MIN_EDGE_DISTANCE || value > MAX_EDGE_DISTANCE)
    throw new RangeError(
      `Minimum edge distance must be between ${MIN_EDGE_DISTANCE} and ${MAX_EDGE_DISTANCE}.`,
    );
  return value;
}

/** Fixed ports must converge. Only this short arclength at a common node is exempt. */
export const edgeTerminalFanLength = (distance: number): number => Math.max(24, distance * 2);
function terminalTrim(points: readonly Point[], distance: number, node?: SchematicNode): number {
  const total = points
    .slice(1)
    .reduce(
      (sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y),
      0,
    );
  let fan = edgeTerminalFanLength(distance);
  const [a, b] = points;
  if (node && a && b) {
    // A short named tab may sit behind longer siblings. Its mandatory escape
    // must clear that physical port envelope before neighboring tracks can fan.
    const box = node.envelope,
      horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    const outward = horizontal
      ? b.x >= a.x
        ? box.x + box.width - a.x
        : a.x - box.x
      : b.y >= a.y
        ? box.y + box.height - a.y
        : a.y - box.y;
    fan = Math.max(fan, Math.max(0, outward) + distance * 2);
  }
  // Even a very short connector retains an assessed middle; common endpoints
  // never exempt a complete coincident connection.
  return Math.min(fan, total * (node ? 0.45 : 0.25));
}

export function trimRouteEnds(points: readonly Point[], from = 0, to = 0): Point[] {
  const lengths = points
    .slice(1)
    .map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  const end = lengths.reduce((sum, value) => sum + value, 0) - to;
  if (end <= from + epsilon) return [];
  const result: Point[] = [];
  let offset = 0;
  for (let index = 1; index < points.length; index++) {
    const length = lengths[index - 1],
      low = Math.max(offset, from),
      high = Math.min(offset + length, end);
    if (length > epsilon && high - low > epsilon) {
      const start = points[index - 1],
        finish = points[index];
      const at = (distance: number): Point => ({
        x: start.x + ((finish.x - start.x) * (distance - offset)) / length,
        y: start.y + ((finish.y - start.y) * (distance - offset)) / length,
      });
      const a = at(low),
        b = at(high);
      if (!result.length || Math.hypot(result.at(-1)!.x - a.x, result.at(-1)!.y - a.y) > epsilon)
        result.push(a);
      result.push(b);
    }
    offset += length;
  }
  return result;
}

export interface ParallelRun extends Bounds {
  horizontal: boolean;
  line: number;
  low: number;
  high: number;
}
export function parallelRuns(points: readonly Point[]): ParallelRun[] {
  return points.slice(1).flatMap((b, index) => {
    const a = points[index],
      horizontal = Math.abs(a.y - b.y) < epsilon;
    if (!horizontal && Math.abs(a.x - b.x) >= epsilon) return [];
    const low = Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
    const high = Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
    if (high - low <= epsilon) return [];
    return [
      { ...segmentBounds(a, b, epsilon), horizontal, line: horizontal ? a.y : a.x, low, high },
    ];
  });
}
export function parallelRunGap(a: ParallelRun, b: ParallelRun): number | undefined {
  if (a.horizontal !== b.horizontal || Math.min(a.high, b.high) - Math.max(a.low, b.low) <= epsilon)
    return;
  return Math.abs(a.line - b.line);
}

function commonEnds(a: SchematicRoutedEdge, b: SchematicRoutedEdge): [boolean, boolean] {
  const edge = a.edge.occurrence,
    other = b.edge.occurrence;
  return [
    edge.sourceOccurrenceId === other.sourceOccurrenceId ||
      edge.sourceOccurrenceId === other.targetOccurrenceId,
    edge.targetOccurrenceId === other.sourceOccurrenceId ||
      edge.targetOccurrenceId === other.targetOccurrenceId,
  ];
}
const permitsFan = (a: SchematicRoutedEdge, b: SchematicRoutedEdge, policy: EdgeOverlap): boolean =>
  policy === "all" ||
  (policy === "by-type" && a.edge.relationship.type === b.edge.relationship.type);

/** Arclength intervals use the same bounded endpoint zone as spacing checks. */
export function sharedEndpointFans(
  a: SchematicRoutedEdge,
  b: SchematicRoutedEdge,
  distance: number,
  nodes?: ReadonlyMap<string, SchematicNode>,
  overlap: EdgeOverlap = "none",
): { a0: number; a1: number; b0: number; b1: number }[] {
  if (!permitsFan(a, b, overlap)) return [];
  const ends = (route: SchematicRoutedEdge) => {
    const total = route.points
      .slice(1)
      .reduce(
        (sum, point, index) =>
          sum + Math.hypot(point.x - route.points[index].x, point.y - route.points[index].y),
        0,
      );
    const { sourceOccurrenceId: source, targetOccurrenceId: target } = route.edge.occurrence;
    return [
      { id: source, low: 0, high: terminalTrim(route.points, distance, nodes?.get(source)) },
      {
        id: target,
        low: total - terminalTrim([...route.points].reverse(), distance, nodes?.get(target)),
        high: total,
      },
    ];
  };
  const first = ends(a),
    second = ends(b);
  return first.flatMap((x) =>
    second
      .filter((y) => x.id === y.id)
      .map((y) => ({ a0: x.low, a1: x.high, b0: y.low, b1: y.high })),
  );
}

/** Search uses the same bounded common-node fan exemption as final validation. */
export function spacingOccupiedPaths(
  candidate: SchematicRoutedEdge["edge"],
  others: readonly SchematicRoutedEdge[],
  distance: number,
  nodes?: ReadonlyMap<string, SchematicNode>,
  overlap: EdgeOverlap = "none",
): Point[][] {
  const shell: SchematicRoutedEdge = { edge: candidate, points: [] };
  return others.map((other) => {
    if (!permitsFan(shell, other, overlap)) return other.points.map((point) => ({ ...point }));
    const [source, target] = commonEnds(other, shell);
    return trimRouteEnds(
      other.points,
      source
        ? terminalTrim(other.points, distance, nodes?.get(other.edge.occurrence.sourceOccurrenceId))
        : 0,
      target
        ? terminalTrim(
            [...other.points].reverse(),
            distance,
            nodes?.get(other.edge.occurrence.targetOccurrenceId),
          )
        : 0,
    );
  });
}

export interface EdgeSpacingConflict {
  edgeId: string;
  gap: number;
  minimum: number;
}
export function edgeSpacingConflict(
  a: SchematicRoutedEdge,
  b: SchematicRoutedEdge,
  distance: number,
  nodes?: ReadonlyMap<string, SchematicNode>,
  overlap: EdgeOverlap = "none",
): EdgeSpacingConflict | undefined {
  if (a.edge.occurrence.id === b.edge.occurrence.id) return;
  const [as, at] = permitsFan(a, b, overlap) ? commonEnds(a, b) : [false, false];
  const [bs, bt] = permitsFan(a, b, overlap) ? commonEnds(b, a) : [false, false];
  // Trim each common endpoint only. Unrelated short routes receive no exemption.
  const first = parallelRuns(
    trimRouteEnds(
      a.points,
      as ? terminalTrim(a.points, distance, nodes?.get(a.edge.occurrence.sourceOccurrenceId)) : 0,
      at
        ? terminalTrim(
            [...a.points].reverse(),
            distance,
            nodes?.get(a.edge.occurrence.targetOccurrenceId),
          )
        : 0,
    ),
  );
  const second = parallelRuns(
    trimRouteEnds(
      b.points,
      bs ? terminalTrim(b.points, distance, nodes?.get(b.edge.occurrence.sourceOccurrenceId)) : 0,
      bt
        ? terminalTrim(
            [...b.points].reverse(),
            distance,
            nodes?.get(b.edge.occurrence.targetOccurrenceId),
          )
        : 0,
    ),
  );
  for (const x of first)
    for (const y of second) {
      const gap = parallelRunGap(x, y);
      if (gap !== undefined && gap < distance - epsilon)
        return { edgeId: b.edge.occurrence.id, gap, minimum: distance };
    }
}

/** No semantic bundling exception: different edges must remain visually distinct. */
export class EdgeSpacingIndex {
  private readonly index = new SchematicSpatialIndex<Bounds & { route: SchematicRoutedEdge }>(512);
  readonly distance: number;
  constructor(
    distance = DEFAULT_MINIMUM_EDGE_DISTANCE,
    private readonly nodes?: ReadonlyMap<string, SchematicNode>,
    private readonly overlap: EdgeOverlap = "none",
  ) {
    this.distance = minimumEdgeDistance(distance);
  }
  add(route: SchematicRoutedEdge): void {
    const copied = { ...route, points: route.points.map((point) => ({ ...point })) };
    for (const segment of parallelRuns(copied.points))
      this.index.add({ ...segment, route: copied });
  }
  problem(candidate: SchematicRoutedEdge): EdgeSpacingConflict | undefined {
    const seen = new Set<string>();
    for (const segment of parallelRuns(candidate.points))
      for (const item of this.index.query(inflate(segment, this.distance))) {
        const id = item.route.edge.occurrence.id;
        if (seen.has(id)) continue;
        seen.add(id);
        const problem = edgeSpacingConflict(
          candidate,
          item.route,
          this.distance,
          this.nodes,
          this.overlap,
        );
        if (problem) return problem;
      }
  }
}
