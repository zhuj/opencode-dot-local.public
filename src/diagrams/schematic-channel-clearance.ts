import type { Point } from "./contracts.js";
import { SchematicSpatialIndex } from "./schematic-geometry.js";

type Axis = "horizontal" | "vertical";
interface MiddleSegment {
  id: string;
  segment: number;
  axis: Axis;
  direction: 1 | -1;
  line: number;
  low: number;
  high: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const epsilon = 1e-6;
const NEAR_PARALLEL_GAP = 3;
const NEAR_PARALLEL_OVERLAP = 24;
const NEAR_PARALLEL_TERMINAL_TRIM = 48;

function axisSegment(
  a: Readonly<Point>,
  b: Readonly<Point>,
  id: string,
  segment: number,
): MiddleSegment | undefined {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const horizontal = Math.abs(dy) < epsilon,
    vertical = Math.abs(dx) < epsilon;
  if ((!horizontal && !vertical) || Math.hypot(dx, dy) <= epsilon) return;
  const axis: Axis = horizontal ? "horizontal" : "vertical";
  const line = horizontal ? (a.y + b.y) / 2 : (a.x + b.x) / 2;
  const low = Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
  const high = Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y);
  return {
    id,
    segment,
    axis,
    direction: (horizontal ? dx : dy) >= 0 ? 1 : -1,
    line,
    low,
    high,
    x: horizontal ? low : line,
    y: horizontal ? line : low,
    width: horizontal ? high - low : 0,
    height: horizontal ? 0 : high - low,
  };
}

/** Diagonal terminal fans contribute to arclength, but are not parallel-line candidates. */
function middleSegments(path: readonly Readonly<Point>[], id: string): MiddleSegment[] {
  const lengths: number[] = [];
  let total = 0;
  for (const point of path) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new RangeError("Route coordinates must be finite.");
  }
  for (let index = 1; index < path.length; index++) {
    const length = Math.hypot(path[index].x - path[index - 1].x, path[index].y - path[index - 1].y);
    lengths.push(length);
    total += length;
  }
  if (total <= NEAR_PARALLEL_TERMINAL_TRIM * 2 + epsilon) return [];
  const fromDistance = NEAR_PARALLEL_TERMINAL_TRIM,
    toDistance = total - NEAR_PARALLEL_TERMINAL_TRIM;
  const result: MiddleSegment[] = [];
  let contiguous: MiddleSegment | undefined;
  let offset = 0;
  for (let index = 1; index < path.length; index++) {
    const length = lengths[index - 1],
      low = Math.max(offset, fromDistance),
      high = Math.min(offset + length, toDistance);
    if (length > epsilon && high - low > epsilon) {
      const a = path[index - 1],
        b = path[index];
      const at = (distance: number): Point => ({
        x: a.x + ((b.x - a.x) * (distance - offset)) / length,
        y: a.y + ((b.y - a.y) * (distance - offset)) / length,
      });
      const segment = axisSegment(at(low), at(high), id, index - 1);
      if (
        segment &&
        contiguous &&
        segment.axis === contiguous.axis &&
        segment.direction === contiguous.direction &&
        Math.abs(segment.line - contiguous.line) < epsilon &&
        Math.abs(
          (contiguous.direction > 0 ? contiguous.high : contiguous.low) -
            (segment.direction > 0 ? segment.low : segment.high),
        ) < epsilon
      ) {
        // Redundant collinear points must not split a long overlap into many
        // sub-threshold pieces and accidentally evade the 24-unit guard.
        contiguous.low = Math.min(contiguous.low, segment.low);
        contiguous.high = Math.max(contiguous.high, segment.high);
        contiguous.x = contiguous.axis === "horizontal" ? contiguous.low : contiguous.line;
        contiguous.y = contiguous.axis === "horizontal" ? contiguous.line : contiguous.low;
        contiguous.width = contiguous.axis === "horizontal" ? contiguous.high - contiguous.low : 0;
        contiguous.height = contiguous.axis === "horizontal" ? 0 : contiguous.high - contiguous.low;
      } else if (segment) {
        result.push(segment);
        contiguous = segment;
      } else {
        contiguous = undefined;
      }
    }
    offset += length;
  }
  return result;
}

function projectedOverlap(
  a: MiddleSegment,
  b: MiddleSegment,
): { gap: number; low: number; high: number } | undefined {
  if (a.axis !== b.axis) return;
  const gap = Math.abs(a.line - b.line);
  // Exact/epsilon-collinear lines remain solely the semantic validator's job.
  if (gap <= epsilon || gap >= NEAR_PARALLEL_GAP) return;
  const low = Math.max(a.low, b.low),
    high = Math.min(a.high, b.high);
  return high - low > epsilon ? { gap, low, high } : undefined;
}

/**
 * Exact non-overlap alone would permit visibly coincident long runs separated
 * by a fraction of a pixel. Constructed channels additionally keep middle runs
 * apart; short terminal fans and exact semantically shared trunks stay valid.
 */
export class SchematicChannelClearance {
  private readonly index = new SchematicSpatialIndex<MiddleSegment>(512);

  add(id: string, points: readonly Point[]): void {
    for (const segment of middleSegments(points, id)) this.index.add(segment);
  }

  blocks(points: readonly Point[]): boolean {
    for (const segment of middleSegments(points, "candidate")) {
      const nearby = this.index.query({
        x: segment.x - NEAR_PARALLEL_GAP,
        y: segment.y - NEAR_PARALLEL_GAP,
        width: segment.width + NEAR_PARALLEL_GAP * 2,
        height: segment.height + NEAR_PARALLEL_GAP * 2,
      });
      for (const other of nearby) {
        const overlap = projectedOverlap(segment, other);
        if (overlap && overlap.high - overlap.low > NEAR_PARALLEL_OVERLAP) return true;
      }
    }
    return false;
  }
}
