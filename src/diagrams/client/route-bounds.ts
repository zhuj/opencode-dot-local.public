import type { Bounds, Point } from "../contracts.js";
import { type RouteSegment, routePoint } from "./routing.js";

/** Interior extrema of one cubic coordinate, including quadratic degeneracy. */
function extrema(start: number, first: number, second: number, end: number): number[] {
  const incoming = first - start,
    middle = second - first,
    outgoing = end - second;
  let a = incoming - 2 * middle + outgoing;
  let b = 2 * (middle - incoming);
  let c = incoming;
  const scale = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  if (!scale) return [];
  // Normalizing avoids squaring very large/small coordinates in the discriminant.
  a /= scale;
  b /= scale;
  c /= scale;
  if (a === 0) return b === 0 ? [] : [-c / b];
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  // This form retains the small root when b and sqrt(discriminant) nearly cancel.
  const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant));
  return q === 0 ? [-b / (2 * a)] : [q / a, c / q];
}

function quadraticExtremum(start: number, control: number, end: number): number {
  const incoming = control - start,
    outgoing = end - control;
  return incoming / (incoming - outgoing);
}

/**
 * Bounds of the M/L/Q/C path emitted by routePath, without querying SVG layout.
 * Read the serialized coordinates so rounding (including tiny rounded corners)
 * matches the visible path. Control-point hulls would wrongly reject contained
 * curves; endpoint-only bounds would wrongly include curves that leave the box.
 * Like SVG getBBox(), these bounds exclude strokes, markers and labels.
 */
export function routePathBounds(path: string): Bounds | undefined {
  const tokens = path.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?|[^\s]/gi) ?? [];
  if (tokens[0] !== "M") return undefined;
  let index = 1;
  const point = (afterPoint = false): Point | undefined => {
    if (afterPoint && tokens[index] === ",") index++;
    const x = Number(tokens[index++]);
    if (tokens[index] === ",") index++;
    const y = Number(tokens[index++]);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
  };
  let start = point();
  if (!start) return undefined;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  const include = ({ x, y }: Point): void => {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  };
  while (index < tokens.length) {
    const kind = tokens[index++];
    if (kind !== "L" && kind !== "Q" && kind !== "C") return undefined;
    const firstControl = kind === "L" ? undefined : point();
    const secondControl = kind === "C" ? point(true) : undefined;
    const end = point(kind !== "L");
    if (!end || (kind !== "L" && !firstControl) || (kind === "C" && !secondControl))
      return undefined;
    include(start);
    include(end);
    if (firstControl) {
      const segment: RouteSegment = { start, end, firstControl, secondControl };
      const roots = secondControl
        ? [
            ...extrema(start.x, firstControl.x, secondControl.x, end.x),
            ...extrema(start.y, firstControl.y, secondControl.y, end.y),
          ]
        : [
            quadraticExtremum(start.x, firstControl.x, end.x),
            quadraticExtremum(start.y, firstControl.y, end.y),
          ];
      for (const t of roots) {
        if (t > 0 && t < 1) include(routePoint(segment, t));
      }
    }
    start = end;
  }
  return left === Infinity
    ? undefined
    : { x: left, y: top, width: right - left, height: bottom - top };
}

/** One latest path per model edge; removing the model also releases its entry. */
export class RouteBoundsCache {
  private readonly entries = new WeakMap<object, { path: string; bounds: Bounds | undefined }>();

  get(edge: object, path: string): Bounds | undefined {
    const previous = this.entries.get(edge);
    if (previous?.path === path) return previous.bounds;
    const bounds = routePathBounds(path);
    this.entries.set(edge, { path, bounds });
    return bounds;
  }
}
