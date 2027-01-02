import type { EdgeRouting, Point } from "../contracts.js";

export interface RouteSegment {
  start: Point;
  end: Point;
  /** One control is quadratic; two controls are cubic. */
  firstControl?: Point;
  secondControl?: Point;
  /** The original polyline run, or the incoming run of a midpoint quadratic. */
  original?: { index: number; start: Point; end: Point };
  /** The original polyline run for the second half of a midpoint quadratic. */
  outgoingOriginal?: RouteSegment["original"];
}

const mix = (start: Point, end: Point, t: number): Point => ({
  x: start.x + (end.x - start.x) * t,
  y: start.y + (end.y - start.y) * t,
});
const delta = (end: Point, start: Point): Point => ({ x: end.x - start.x, y: end.y - start.y });
const magnitude = ({ x, y }: Point): number => Math.hypot(x, y);

function smoothSegments(points: readonly Point[]): RouteSegment[] {
  // Repeated points do not make a visible run. Keep the indices of the runs
  // that do, so editing the curve still inserts into the unchanged polyline.
  const [source, ...targets] = points;
  if (!source) return [];
  const originals: NonNullable<RouteSegment["original"]>[] = [];
  let previous = source;
  for (const [index, end] of targets.entries()) {
    if (previous.x !== end.x || previous.y !== end.y)
      originals.push({ index, start: previous, end });
    previous = end;
  }
  const [first, ...remaining] = originals;
  if (!first) return [{ start: source, end: previous }];
  if (!remaining.length) return [{ start: first.start, end: first.end, original: first }];

  let start = first.start,
    original = first;
  return remaining.map((outgoingOriginal, index) => {
    const end =
      index === remaining.length - 1
        ? outgoingOriginal.end
        : mix(outgoingOriginal.start, outgoingOriginal.end, 0.5);
    const segment = { start, end, firstControl: original.end, original, outgoingOriginal };
    start = end;
    original = outgoingOriginal;
    return segment;
  });
}

export const ORTHOGONAL_CORNER_RADIUS = 10;

/** Round the joins without moving endpoints or renumbering persisted segments.
 * Schematic terminal fans can be diagonal even when the main runs are orthogonal. */
function roundedSegments(points: readonly Point[]): RouteSegment[] {
  // A repeated bend has no visible run of its own. Ignore it for corner geometry,
  // while each remaining run keeps its original index for labels and hit testing.
  const originals = points.slice(1).flatMap((end, index) => {
    const start = points[index];
    return magnitude(delta(end, start)) > 0 ? [{ index, start, end }] : [];
  });
  if (!originals.length)
    return [
      {
        start: points[0],
        end: points.at(-1)!,
        original: { index: 0, start: points[0], end: points[1] },
      },
    ];
  const corners = originals.slice(1).map((next, index) => {
    const previous = originals[index],
      point = next.start;
    const incoming = delta(previous.end, previous.start),
      outgoing = delta(next.end, next.start);
    const previousLength = magnitude(incoming),
      nextLength = magnitude(outgoing);
    const before = { x: incoming.x / previousLength, y: incoming.y / previousLength };
    const after = { x: outgoing.x / nextLength, y: outgoing.y / nextLength };
    const cross = before.x * after.y - before.y * after.x;
    // A straight run has no corner; an exact reversal is degenerate backtracking,
    // not a reason to invent a loop outside the authored route.
    if (cross === 0) return undefined;
    const dot = before.x * after.x + before.y * after.y;
    const turn = Math.atan2(Math.abs(cross), dot);
    const trim = Math.min(
      ORTHOGONAL_CORNER_RADIUS * (dot === 0 ? 1 : Math.tan(turn / 2)),
      previousLength / 2,
      nextLength / 2,
    );
    if (!(trim > 0)) return undefined;
    // Use the same interpolation from either end when neighboring corners meet
    // at a run's midpoint, avoiding a phantom near-zero straight piece.
    const entry = mix(previous.start, point, 1 - trim / previousLength);
    const exit = mix(point, next.end, trim / nextLength);
    // Cubic circular-arc handles, expressed as a fraction of the cutback so
    // shallow and nearly perpendicular turns stay numerically well behaved.
    const halfCosine = Math.cos(turn / 2);
    const k = ((4 / 3) * halfCosine) / (1 + halfCosine);
    const first = mix(entry, point, k),
      second = mix(exit, point, k);
    // Split the arc at its midpoint so each visible half retains the
    // index of the original segment it belongs to (hit testing / label dragging).
    const a = mix(entry, first, 0.5),
      b = mix(first, second, 0.5),
      c = mix(second, exit, 0.5);
    const d = mix(a, b, 0.5),
      e = mix(b, c, 0.5),
      middle = mix(d, e, 0.5);
    return {
      entry,
      exit,
      incoming: { start: entry, end: middle, firstControl: a, secondControl: d },
      outgoing: { start: middle, end: exit, firstControl: e, secondControl: c },
    };
  });
  const result: RouteSegment[] = [];
  for (const [index, original] of originals.entries()) {
    const start = corners[index - 1],
      end = corners[index];
    if (start) result.push({ ...start.outgoing, original });
    const from = start?.exit ?? original.start,
      to = end?.entry ?? original.end;
    if (magnitude(delta(to, from)) > 0) result.push({ start: from, end: to, original });
    if (end) result.push({ ...end.incoming, original });
  }
  return result;
}

export function routeSegments(
  points: readonly Point[],
  routing: boolean | EdgeRouting,
): RouteSegment[] {
  if (points.length < 2) return [];
  if (routing === "orthogonal-rounded") return roundedSegments(points);
  if (routing === true || routing === "smooth") return smoothSegments(points);
  return points.slice(1).map((end, index) => ({ start: points[index], end }));
}

const coordinate = (value: number, precision: number) => {
  if (precision > 12) return String(value);
  const scale = 10 ** precision;
  return String(Math.round(value * scale) / scale);
};
const coordinates = ({ x, y }: Point, precision: number): string =>
  `${coordinate(x, precision)},${coordinate(y, precision)}`;

function pathPrecision(segments: readonly RouteSegment[]): number {
  // Keep plain polylines at their existing precision. Curved routes need
  // enough precision to keep short runs and their tangents visible.
  const needsPrecision = segments.some(
    (segment) => segment.original || (segment.firstControl && !segment.secondControl),
  );
  if (!needsPrecision) return 3;
  let shortest = Infinity;
  for (const segment of segments) {
    const controls = [
      segment.start,
      segment.firstControl,
      segment.secondControl,
      segment.end,
    ].filter((point): point is Point => !!point);
    for (let index = 1; index < controls.length; index++) {
      const length = magnitude(delta(controls[index], controls[index - 1]));
      if (length > 0) shortest = Math.min(shortest, length);
    }
  }
  return shortest < 1 ? Math.max(3, 3 - Math.floor(Math.log10(shortest))) : 3;
}

export function routePath(segments: readonly RouteSegment[]): string {
  if (!segments.length) return "";
  const precision = pathPrecision(segments);
  return (
    "M " +
    coordinates(segments[0].start, precision) +
    segments
      .map(({ end, firstControl, secondControl }) => {
        const terminal = coordinates(end, precision);
        if (!firstControl) return ` L ${terminal}`;
        const control = coordinates(firstControl, precision);
        return secondControl
          ? ` C ${control} ${coordinates(secondControl, precision)} ${terminal}`
          : ` Q ${control} ${terminal}`;
      })
      .join("")
  );
}

export function routePoint(segment: RouteSegment, t: number): Point {
  const { start, end, firstControl, secondControl } = segment;
  if (!firstControl) return mix(start, end, t);
  if (!secondControl) {
    if (t === 0) return { ...start };
    if (t === 1) return { ...end };
    return mix(mix(start, firstControl, t), mix(firstControl, end, t), t);
  }
  return mix(
    mix(mix(start, firstControl, t), mix(firstControl, secondControl, t), t),
    mix(mix(firstControl, secondControl, t), mix(secondControl, end, t), t),
    t,
  );
}

export function routeTangent(segment: RouteSegment, t: number): Point {
  const { start, end, firstControl, secondControl } = segment;
  if (!firstControl) return delta(end, start);
  const before = delta(firstControl, start);
  const after = delta(end, secondControl ?? firstControl);
  if (!secondControl)
    return { x: (1 - t) * before.x + t * after.x, y: (1 - t) * before.y + t * after.y };
  const middle = delta(secondControl, firstControl);
  const direction = mix(mix(before, middle, t), mix(middle, after, t), t);
  return magnitude(direction) > 0 ? direction : delta(end, start);
}

export interface RouteHit {
  segmentIndex: number;
  t: number;
  point: Point;
  distance: number;
}

export function nearestRoutePoint(
  segments: readonly RouteSegment[],
  pointer: Point,
): RouteHit | undefined {
  let closest: RouteHit | undefined;
  const detect = (segment: RouteSegment, segmentIndex: number, t: number, point: Point) => {
    const distance = magnitude(delta(point, pointer));
    if (!closest || distance < closest.distance) {
      const original = (t > 0.5 ? segment.outgoingOriginal : undefined) ?? segment.original;
      if (original) {
        const direction = delta(original.end, original.start);
        const denominator = direction.x * direction.x + direction.y * direction.y;
        const offset = delta(point, original.start);
        t =
          denominator === 0
            ? 0
            : Math.min(
                1,
                Math.max(0, (offset.x * direction.x + offset.y * direction.y) / denominator),
              );
        segmentIndex = original.index;
      }
      closest = { segmentIndex, t, point, distance };
    }
  };

  segments.forEach((segment, index) => {
    if (!segment.firstControl) {
      const { x, y } = delta(segment.end, segment.start);
      const denominator = x * x + y * y;
      const offset = delta(pointer, segment.start);
      const t =
        denominator === 0
          ? 0
          : Math.min(1, Math.max(0, (offset.x * x + offset.y * y) / denominator));
      detect(segment, index, t, mix(segment.start, segment.end, t));
      return;
    }
    // Sample along the visible curve before refining the nearest parameter;
    // the straight chord alone cannot locate hits near the bend.
    const samples = 24;
    let bestT = 0;
    let bestDistance = Infinity;
    for (let step = 0; step <= samples; step++) {
      const t = step / samples;
      const distance = magnitude(delta(routePoint(segment, t), pointer));
      if (distance < bestDistance) {
        bestDistance = distance;
        bestT = t;
      }
    }
    let low = Math.max(0, bestT - 1 / samples);
    let high = Math.min(1, bestT + 1 / samples);
    for (let step = 0; step < 16; step++) {
      const left = low + (high - low) / 3;
      const right = high - (high - low) / 3;
      if (
        magnitude(delta(routePoint(segment, left), pointer)) <
        magnitude(delta(routePoint(segment, right), pointer))
      )
        high = right;
      else low = left;
    }
    detect(segment, index, bestT, routePoint(segment, bestT));
    const t = (low + high) / 2;
    detect(segment, index, t, routePoint(segment, t));
  });
  return closest;
}
