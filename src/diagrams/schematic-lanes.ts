import type { Bounds, Point } from "./contracts.js";
import { type ParallelRun, parallelRunGap, parallelRuns } from "./edge-spacing.js";
import {
  SchematicSpatialIndex,
  samePoint,
  schematicRound,
  segmentBounds,
  segmentCrossesRectangle,
  simplifyOrthogonal,
} from "./schematic-geometry.js";

type Interval = { low: number; high: number };
class OccupiedLines {
  readonly horizontal = new Map<number, Interval[]>();
  readonly vertical = new Map<number, Interval[]>();
  readonly segments = new SchematicSpatialIndex<
    Bounds & { horizontal: boolean; line: number; low: number; high: number }
  >();
  readonly clearance = new SchematicSpatialIndex<ParallelRun>();
  constructor(
    private readonly measureCrossings = false,
    private readonly minimumDistance = 0,
  ) {}
  addClearance(points: readonly Point[]): void {
    for (const segment of parallelRuns(points)) this.clearance.add(segment);
  }
  add(points: readonly Point[]): void {
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1],
        b = points[index];
      const horizontal = Math.abs(a.y - b.y) < 0.001,
        vertical = Math.abs(a.x - b.x) < 0.001;
      if (!horizontal && !vertical) continue;
      const map = horizontal ? this.horizontal : this.vertical,
        line = schematicRound(horizontal ? a.y : a.x);
      const low = Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y),
        high = Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
      if (high - low <= 0.001) continue;
      const intervals = map.get(line) ?? [];
      intervals.push({ low, high });
      map.set(line, intervals);
      if (this.measureCrossings)
        this.segments.add({ ...segmentBounds(a, b, 0.01), horizontal, line, low, high });
    }
  }
  blocks(a: Point, b: Point): boolean {
    const horizontal = Math.abs(a.y - b.y) < 0.001,
      map = horizontal ? this.horizontal : this.vertical;
    const intervals = map.get(schematicRound(horizontal ? a.y : a.x));
    const low = Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y),
      high = Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
    if (intervals?.some((line) => Math.min(high, line.high) - Math.max(low, line.low) > 0.001))
      return true;
    if (this.minimumDistance > 0) {
      const segment = parallelRuns([a, b])[0];
      if (segment)
        for (const other of this.clearance.query(segmentBounds(a, b, this.minimumDistance))) {
          const gap = parallelRunGap(segment, other);
          if (gap !== undefined && gap < this.minimumDistance - 0.001) return true;
        }
    }
    return false;
  }
  crossings(a: Point, b: Point): number {
    const horizontal = Math.abs(a.y - b.y) < 0.001,
      line = horizontal ? a.y : a.x;
    const low = Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y),
      high = Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
    const crossed = new Set<number>();
    for (const other of this.segments.query(segmentBounds(a, b, 0.01))) {
      if (
        other.horizontal !== horizontal &&
        other.line > low + 0.001 &&
        other.line <= high + 0.001 &&
        line > other.low + 0.001 &&
        line < other.high - 0.001
      )
        crossed.add(other.line);
    }
    return crossed.size;
  }
}

const searchDirections = [
  [1, 0, 1],
  [0, 1, 2],
  [-1, 0, 1],
  [0, -1, 2],
] as const;

interface SearchState {
  key: number;
  x: number;
  y: number;
  direction: number;
  cost: number;
  estimate: number;
  remaining: number;
  order: number;
}
class SearchQueue {
  private readonly heap: SearchState[] = [];
  private before(a: SearchState, b: SearchState): boolean {
    return (
      a.estimate < b.estimate ||
      (a.estimate === b.estimate &&
        (a.remaining < b.remaining || (a.remaining === b.remaining && a.order < b.order)))
    );
  }
  push(value: SearchState): void {
    const heap = this.heap;
    let at = heap.length;
    heap.push(value);
    while (at) {
      const parent = (at - 1) >> 1;
      if (!this.before(value, heap[parent])) break;
      heap[at] = heap[parent];
      at = parent;
    }
    heap[at] = value;
  }
  pop(): SearchState | undefined {
    const heap = this.heap,
      first = heap[0],
      last = heap.pop();
    if (!heap.length || !last) return first;
    let at = 0;
    while (at * 2 + 1 < heap.length) {
      let child = at * 2 + 1;
      if (child + 1 < heap.length && this.before(heap[child + 1], heap[child])) child++;
      if (!this.before(heap[child], last)) break;
      heap[at] = heap[child];
      at = child;
    }
    heap[at] = last;
    return first;
  }
}

/**
 * A bounded visibility-grid repair used only after libavoid produces a forbidden
 * overlap. Occupied lines forbid collinear runs, while perpendicular crossings
 * remain possible. The grid includes adjacent tracks and every obstacle corner.
 */
function searchSchematicPath(
  source: Point,
  target: Point,
  rectangles: readonly Bounds[],
  obstacles: SchematicSpatialIndex<Bounds>,
  occupied: readonly (readonly Point[])[],
  seed: readonly Point[] = [],
  compact = false,
  shouldStop?: () => boolean,
  crossingPenalty = 0,
  minimumDistance = 0,
  spacingPaths: readonly (readonly Point[])[] = occupied,
): Point[] | undefined {
  if (shouldStop?.()) return;
  if (samePoint(source, target)) return [source];
  const laneGap = Math.max(6, minimumDistance);
  const xs = new Set<number>(),
    ys = new Set<number>(),
    lines = new OccupiedLines(crossingPenalty > 0, minimumDistance);
  const add = (set: Set<number>, value: number) => {
    if (Number.isFinite(value) && Math.abs(value) <= 1_000_000) set.add(schematicRound(value));
  };
  const coordinates = (point: Point, adjacent: boolean) => {
    for (const delta of adjacent ? [-laneGap, 0, laneGap] : [0]) {
      add(xs, point.x + delta);
      add(ys, point.y + delta);
    }
  };
  coordinates(source, true);
  coordinates(target, true);
  for (const rect of rectangles) {
    coordinates(rect, !compact);
    coordinates({ x: rect.x + rect.width, y: rect.y + rect.height }, !compact);
  }
  for (const path of occupied) {
    lines.add(path);
    if (!compact) for (const point of path) coordinates(point, true);
  }
  for (const path of spacingPaths) {
    lines.addClearance(path);
    for (const point of path) coordinates(point, true);
  }
  for (const point of seed) coordinates(point, true);
  const x = [...xs].sort((a, b) => a - b),
    y = [...ys].sort((a, b) => a - b),
    width = x.length;
  const sourceX = x.indexOf(schematicRound(source.x)),
    sourceY = y.indexOf(schematicRound(source.y));
  const targetX = x.indexOf(schematicRound(target.x)),
    targetY = y.indexOf(schematicRound(target.y));
  const key = (ix: number, iy: number, direction: number) => (iy * width + ix) * 3 + direction;
  const queue = new SearchQueue(),
    costs = new Map<number, number>(),
    previous = new Map<number, number>();
  const clear = new Map<number, boolean>();
  let order = 0;
  const push = (ix: number, iy: number, direction: number, cost: number, parent?: number) => {
    const id = key(ix, iy, direction);
    if ((costs.get(id) ?? Infinity) <= cost) return;
    costs.set(id, cost);
    if (parent !== undefined) previous.set(id, parent);
    const remaining = Math.abs(x[ix] - target.x) + Math.abs(y[iy] - target.y);
    // A slight goal bias bounds exploration of the many equivalent open-grid routes.
    queue.push({
      key: id,
      x: ix,
      y: iy,
      direction,
      cost,
      remaining,
      estimate: cost + remaining * 1.05,
      order: order++,
    });
  };
  push(sourceX, sourceY, 0, 0);
  for (let explored = 0; explored < 180_000; explored++) {
    if (explored % 64 === 0 && shouldStop?.()) return;
    const current = queue.pop();
    if (!current) return;
    if (current.cost !== costs.get(current.key)) continue;
    if (current.x === targetX && current.y === targetY) {
      const path: Point[] = [];
      let id: number | undefined = current.key;
      while (id !== undefined) {
        const cell = Math.floor(id / 3);
        path.push({ x: x[cell % width], y: y[Math.floor(cell / width)] });
        id = previous.get(id);
      }
      return simplifyOrthogonal(path.reverse());
    }
    const a = { x: x[current.x], y: y[current.y] };
    for (const [dx, dy, direction] of searchDirections) {
      const ix = current.x + dx,
        iy = current.y + dy;
      if (ix < 0 || iy < 0 || ix >= x.length || iy >= y.length) continue;
      const b = { x: x[ix], y: y[iy] };
      const segment = Math.min(current.y * width + current.x, iy * width + ix) * 2 + direction - 1;
      let permitted = clear.get(segment);
      if (permitted === undefined) {
        permitted =
          !lines.blocks(a, b) &&
          !obstacles
            .query(segmentBounds(a, b, 0.01))
            .some((rect) => segmentCrossesRectangle(a, b, rect));
        clear.set(segment, permitted);
      }
      if (!permitted) continue;
      const distance = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      push(
        ix,
        iy,
        direction,
        current.cost +
          distance +
          (current.direction && current.direction !== direction ? 24 : 0) +
          (crossingPenalty ? lines.crossings(a, b) * crossingPenalty : 0),
        current.key,
      );
    }
  }
}

/** The original detailed visibility grid, retained for native-route repairs and difficult corridors. */
export function distinctSchematicPath(
  source: Point,
  target: Point,
  rectangles: readonly Bounds[],
  obstacles: SchematicSpatialIndex<Bounds>,
  occupied: readonly (readonly Point[])[],
  seed: readonly Point[] = [],
  shouldStop?: () => boolean,
  crossingPenalty = 0,
  minimumDistance = 0,
  spacingPaths: readonly (readonly Point[])[] = occupied,
): Point[] | undefined {
  return searchSchematicPath(
    source,
    target,
    rectangles,
    obstacles,
    occupied,
    seed,
    false,
    shouldStop,
    crossingPenalty,
    minimumDistance,
    spacingPaths,
  );
}

function simpleCorridorPath(
  source: Point,
  target: Point,
  rectangles: readonly Bounds[],
  obstacles: SchematicSpatialIndex<Bounds>,
  occupied: readonly (readonly Point[])[],
  shouldStop?: () => boolean,
  crossingPenalty = 0,
  minimumDistance = 0,
  spacingPaths: readonly (readonly Point[])[] = occupied,
): Point[] | undefined {
  if (shouldStop?.()) return;
  const laneGap = Math.max(6, minimumDistance);
  const lines = new OccupiedLines(crossingPenalty > 0, minimumDistance);
  for (const path of occupied) lines.add(path);
  for (const path of spacingPaths) lines.addClearance(path);
  const clear = (a: Point, b: Point) =>
    !lines.blocks(a, b) &&
    !obstacles.query(segmentBounds(a, b, 0.01)).some((rect) => segmentCrossesRectangle(a, b, rect));
  let best: Point[] | undefined,
    bestCost = Infinity;
  const accept = (raw: Point[]) => {
    const path = simplifyOrthogonal(raw);
    if (!path.every((point, index) => !index || clear(path[index - 1], point))) return;
    if (crossingPenalty) {
      const cost = path.slice(1).reduce(
        (sum, b, index) => {
          const a = path[index];
          return (
            sum +
            Math.abs(a.x - b.x) +
            Math.abs(a.y - b.y) +
            crossingPenalty * lines.crossings(a, b)
          );
        },
        Math.max(0, path.length - 2) * 24,
      );
      if (cost < bestCost) {
        best = path;
        bestCost = cost;
      }
      return;
    }
    return path;
  };
  let path =
    accept([source, { x: target.x, y: source.y }, target]) ??
    accept([source, { x: source.x, y: target.y }, target]);
  if (path) return path;
  const lowerBound =
    Math.abs(source.x - target.x) +
    Math.abs(source.y - target.y) +
    (Math.abs(source.x - target.x) > 0.001 && Math.abs(source.y - target.y) > 0.001 ? 24 : 0);
  if (best && bestCost <= lowerBound + 0.001) return best;
  const xs = new Set([
    schematicRound((source.x + target.x) / 2),
    source.x - laneGap,
    source.x + laneGap,
    target.x - laneGap,
    target.x + laneGap,
  ]);
  const ys = new Set([
    schematicRound((source.y + target.y) / 2),
    source.y - laneGap,
    source.y + laneGap,
    target.y - laneGap,
    target.y + laneGap,
  ]);
  for (const rect of rectangles) {
    xs.add(schematicRound(rect.x - laneGap));
    xs.add(schematicRound(rect.x + rect.width + laneGap));
    ys.add(schematicRound(rect.y - laneGap));
    ys.add(schematicRound(rect.y + rect.height + laneGap));
  }
  if (crossingPenalty || minimumDistance)
    for (const route of spacingPaths)
      for (const point of route) {
        xs.add(schematicRound(point.x - laneGap));
        xs.add(schematicRound(point.x + laneGap));
        ys.add(schematicRound(point.y - laneGap));
        ys.add(schematicRound(point.y + laneGap));
      }
  // Try short corridors first, with a stable preference for their middle.
  const order = (values: Set<number>, a: number, b: number) =>
    [...values]
      .filter((value) => Number.isFinite(value) && Math.abs(value) <= 1_000_000)
      .sort(
        (x, y) =>
          Math.abs(x - a) + Math.abs(x - b) - Math.abs(y - a) - Math.abs(y - b) ||
          Math.abs(x - (a + b) / 2) - Math.abs(y - (a + b) / 2) ||
          x - y,
      );
  const candidatesX = order(xs, source.x, target.x).slice(0, crossingPenalty ? 256 : Infinity);
  const candidatesY = order(ys, source.y, target.y).slice(0, crossingPenalty ? 256 : Infinity);
  for (let index = 0; index < Math.max(candidatesX.length, candidatesY.length); index++) {
    if (index % 32 === 0 && shouldStop?.()) return;
    const x = candidatesX[index],
      y = candidatesY[index];
    if (x !== undefined) {
      path = accept([source, { x, y: source.y }, { x, y: target.y }, target]);
      if (path) return path;
    }
    if (y !== undefined) {
      path = accept([source, { x: source.x, y }, { x: target.x, y }, target]);
      if (path) return path;
    }
  }
  return best;
}

/**
 * Search simple corridors and then obstacle corners before adding every other
 * edge's bend coordinates. All occupied lines and obstacles still participate
 * in collision tests; a failed compact search is not proof that no route exists.
 */
export function quickSchematicPath(
  source: Point,
  target: Point,
  rectangles: readonly Bounds[],
  obstacles: SchematicSpatialIndex<Bounds>,
  occupied: readonly (readonly Point[])[],
  shouldStop?: () => boolean,
  crossingPenalty = 0,
  minimumDistance = 0,
  spacingPaths: readonly (readonly Point[])[] = occupied,
): Point[] | undefined {
  return (
    simpleCorridorPath(
      source,
      target,
      rectangles,
      obstacles,
      occupied,
      shouldStop,
      crossingPenalty,
      minimumDistance,
      spacingPaths,
    ) ??
    searchSchematicPath(
      source,
      target,
      rectangles,
      obstacles,
      occupied,
      [],
      true,
      shouldStop,
      crossingPenalty,
      minimumDistance,
      spacingPaths,
    )
  );
}
