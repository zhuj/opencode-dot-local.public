import { type RouteSegment, routePoint, routeSegments, routeTangent } from "./client/routing.js";
import type { EdgeRouting, Point } from "./contracts.js";

interface CaptionPlacement {
  readonly segment: number;
  readonly ratio: number;
}

interface CurveAnchor {
  readonly point: Point;
  readonly tangent: Point;
}

interface Sample {
  readonly point: Point;
  readonly length: number;
}

interface Span {
  readonly from: number;
  readonly to: number;
  readonly turnaround?: number;
}

interface CurvePiece extends Span {
  readonly route: RouteSegment;
  readonly samples: readonly Sample[];
  readonly length: number;
  readonly offset: number;
}

interface CaptionRun {
  readonly segment: number;
  readonly start: number;
  readonly pieces: CurvePiece[];
  length: number;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const parameter = ({ from, to }: Span, fraction: number) =>
  fraction === 1 ? to : from + (to - from) * fraction;

function quadraticTurnaround({ start, firstControl, secondControl, end }: RouteSegment) {
  if (!firstControl || secondControl) return undefined;
  const ax = firstControl.x - start.x;
  const ay = firstControl.y - start.y;
  const bx = end.x - firstControl.x;
  const by = end.y - firstControl.y;
  if (ax * by !== ay * bx || ax * bx + ay * by >= 0) return undefined;
  const before = Math.hypot(ax, ay);
  return before / (before + Math.hypot(bx, by));
}

function measurePiece(route: RouteSegment, span: Span, offset: number): CurvePiece {
  const count = route.firstControl ? 64 : 1;
  let previous = routePoint(route, span.from);
  let length = 0;
  const samples: Sample[] = [{ point: previous, length }];
  for (let step = 1; step <= count; step++) {
    const point = routePoint(route, parameter(span, step / count));
    length += distance(previous, point);
    samples.push({ point, length });
    previous = point;
  }
  return { ...span, route, samples, length, offset };
}

function captionRuns(
  points: readonly Point[],
  routing: EdgeRouting,
  onlySegment?: number,
): CaptionRun[] {
  const runs: CaptionRun[] = [];
  let total = 0;
  for (const [index, route] of routeSegments(points, routing).entries()) {
    const segment = route.original?.index ?? index;
    const spans = route.outgoingOriginal
      ? [
          { from: 0, to: 0.5, segment },
          { from: 0.5, to: 1, segment: route.outgoingOriginal.index },
        ]
      : [{ from: 0, to: 1, segment }];
    // Split at an exact turnaround so even close backtracking passes can compete independently.
    const turnaround = quadraticTurnaround(route);
    const parts =
      turnaround === undefined
        ? spans
        : spans.flatMap((span) =>
            turnaround > span.from && turnaround < span.to
              ? [
                  { ...span, to: turnaround, turnaround },
                  { ...span, from: turnaround, turnaround },
                ]
              : [{ ...span, turnaround }],
          );
    for (const span of parts) {
      if (onlySegment !== undefined && span.segment !== onlySegment) continue;
      const last = runs.at(-1);
      const run: CaptionRun =
        last?.segment === span.segment
          ? last
          : { segment: span.segment, start: total, length: 0, pieces: [] };
      const piece = measurePiece(route, span, run.length);
      if (piece.length === 0) continue;
      if (run !== last) runs.push(run);
      run.pieces.push(piece);
      run.length += piece.length;
      total = run.start + run.length;
    }
  }
  return runs;
}

function sampleLength(piece: CurvePiece, index: number): number {
  const sample = piece.samples[index];
  if (!sample) throw new RangeError("Curve sample index is out of bounds");
  return sample.length;
}

// Both directions interpolate the same table, so the saved ratio reproduces the projected point.
function arcLength(piece: CurvePiece, t: number): number {
  if (t === piece.to) return piece.length;
  const last = piece.samples.length - 1;
  const step = clamp((t - piece.from) / (piece.to - piece.from)) * last;
  const index = Math.min(Math.floor(step), last - 1);
  const low = sampleLength(piece, index);
  const high = sampleLength(piece, index + 1);
  return low + (high - low) * (step - index);
}

function parameterAtLength(piece: CurvePiece, length: number): number {
  if (length <= 0) return piece.from;
  if (length >= piece.length) return piece.to;
  let low = 0;
  let high = piece.samples.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (sampleLength(piece, middle) < length) low = middle;
    else high = middle;
  }
  const start = sampleLength(piece, low);
  const end = sampleLength(piece, high);
  return parameter(piece, (low + (length - start) / (end - start)) / (piece.samples.length - 1));
}

function tangentAt(piece: CurvePiece, t: number): Point {
  const tangent = routeTangent(piece.route, t);
  if (t !== piece.turnaround && (tangent.x !== 0 || tangent.y !== 0)) return tangent;
  // At a stationary turnaround, use the direction from inside the same piece.
  return routeTangent(piece.route, (t + (t < piece.to ? piece.to : piece.from)) / 2);
}

function anchorAt(piece: CurvePiece, t: number): CurveAnchor {
  return { point: routePoint(piece.route, t), tangent: tangentAt(piece, t) };
}

/** Missing or zero-length authored runs have no visible anchor; callers can use their legacy fallback. */
export function curveCaptionAnchor(
  points: readonly Point[],
  routing: EdgeRouting,
  placement: CaptionPlacement,
): CurveAnchor | undefined {
  if (!Number.isFinite(placement.ratio)) return undefined;
  const [run] = captionRuns(points, routing, placement.segment);
  if (!run) return undefined;
  const ratio = clamp(placement.ratio);
  for (const piece of run.pieces) {
    // Compare normalized boundaries so a turnaround keeps its incoming tangent on reread.
    const endRatio = (piece.offset + piece.length) / run.length;
    if (ratio === endRatio) return anchorAt(piece, piece.to);
    if (ratio < endRatio)
      return anchorAt(piece, parameterAtLength(piece, ratio * run.length - piece.offset));
  }
  return undefined;
}

function refineParameter(route: RouteSegment, target: Point, { from, to }: Span): number {
  for (let step = 0; step < 40; step++) {
    const left = from + (to - from) / 3;
    const right = to - (to - from) / 3;
    if (distance(routePoint(route, left), target) < distance(routePoint(route, right), target))
      to = right;
    else from = left;
  }
  return (from + to) / 2;
}

function nearestParameters(piece: CurvePiece, target: Point): number[] {
  const { route, length, samples } = piece;
  if (!route.firstControl) {
    const { start, end } = route;
    const along =
      ((target.x - start.x) * (end.x - start.x) + (target.y - start.y) * (end.y - start.y)) /
      length;
    return [clamp(along / length)];
  }
  const distances = samples.map(({ point }) => distance(point, target));
  const last = samples.length - 1;
  // Keep distinct local minima; a bent piece need not have a unimodal distance function.
  return distances.flatMap((sample, index) => {
    if (sample > (distances[index - 1] ?? Infinity) || sample > (distances[index + 1] ?? Infinity))
      return [];
    const t = refineParameter(route, target, {
      from: parameter(piece, Math.max(0, index - 1) / last),
      to: parameter(piece, Math.min(last, index + 1) / last),
    });
    return [distance(routePoint(route, t), target) < sample ? t : parameter(piece, index / last)];
  });
}

const distanceSlope = (piece: CurvePiece, t: number, target: Point): number => {
  const point = routePoint(piece.route, t);
  const tangent = tangentAt(piece, t);
  return (point.x - target.x) * tangent.x + (point.y - target.y) * tangent.y;
};

/** Project onto the visible route. The tie window is in model units and defaults to 1e-6. */
export function nearestCurveCaptionAnchor(
  points: readonly Point[],
  routing: EdgeRouting,
  target: Point,
  options?: { previous?: CaptionPlacement; tieDistance?: number },
): (CurveAnchor & CaptionPlacement) | undefined {
  const runs = captionRuns(points, routing);
  const previous = options?.previous;
  const previousRun = previous && runs.find(({ segment }) => segment === previous.segment);
  const previousProgress =
    previous && previousRun && Number.isFinite(previous.ratio)
      ? previousRun.start + clamp(previous.ratio) * previousRun.length
      : undefined;
  const tieDistance = options?.tieDistance ?? 1e-6;
  const window = Number.isFinite(tieDistance) ? Math.max(tieDistance, 0) : 1e-6;
  const pieces = runs.flatMap((run) => run.pieces.map((piece) => ({ run, piece })));
  const hits = pieces.flatMap(({ run, piece }, index) => {
    const before = pieces[index - 1]?.piece;
    const after = pieces[index + 1]?.piece;
    return nearestParameters(piece, target).flatMap((t) => {
      // Bend hit testing assigns the exact Q midpoint to the incoming run.
      if (t === piece.from && before?.route === piece.route) return [];
      // A clamped endpoint is not a competing branch if the adjacent piece moves closer.
      const isLocal =
        !(t === piece.from && before && distanceSlope(before, before.to, target) > 0) &&
        !(t === piece.to && after && distanceSlope(after, after.from, target) < 0);
      const length = piece.offset + arcLength(piece, t);
      return [
        { run, piece, t, isLocal, length, distance: distance(routePoint(piece.route, t), target) },
      ];
    });
  });
  let closest = hits[0];
  if (!closest) return undefined;
  for (const hit of hits) if (hit.distance < closest.distance) closest = hit;
  let best = closest;
  if (previousProgress !== undefined) {
    const progressGap = (hit: typeof closest) =>
      Math.abs(hit.run.start + hit.length - previousProgress);
    for (const hit of hits) {
      if (
        hit.isLocal &&
        hit.distance <= closest.distance + window &&
        progressGap(hit) < progressGap(best)
      )
        best = hit;
    }
  }
  return {
    ...anchorAt(best.piece, best.t),
    segment: best.run.segment,
    ratio: best.length / best.run.length,
  };
}
