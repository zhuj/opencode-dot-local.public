import type { EdgeGeometryPatch, EdgeLengthPriority, Point } from "../contracts.js";
import { samePoint, schematicRound, simplifyOrthogonal } from "../schematic-geometry.js";
import type { SchematicRoutedEdge } from "../schematic-sharing.js";
import {
  addRouteQuality,
  createTypedRouteQualityContext,
  finishRouteQuality,
  isRouteQualityImprovement,
  measureTypedRoute,
  measureTypedRoutePair,
  type PreparedTypedRoute,
  prepareTypedRoute,
  type RouteQuality,
  type RouteQualityBudget,
  type RouteQualityInput,
  routeBudgetAvailable,
  scoreTypedRoutes,
  summarizeTypedRouteLengths,
  type TypedRouteQualityContext,
  validTypedRoute,
} from "./route-quality.js";

export interface RouteRefinementProgress {
  routes: readonly SchematicRoutedEdge[];
  /** Only changed automatic routes; source occurrences themselves are never modified. */
  edges: Record<string, EdgeGeometryPatch>;
  quality: RouteQuality;
  attempts: number;
  accepted: number;
}
export interface RouteRefinementOptions extends RouteQualityBudget {
  trackGap?: number;
  maxCandidates?: number;
  maxPasses?: number;
  edgeLengthPriority?: EdgeLengthPriority;
  checkpoint?: () => Promise<void>;
  onImprovement?: (progress: RouteRefinementProgress) => void | Promise<void>;
}
export interface RouteRefinementResult {
  routes: readonly SchematicRoutedEdge[];
  edges: Record<string, EdgeGeometryPatch>;
  before: RouteQuality;
  after: RouteQuality;
  attempts: number;
  accepted: number;
  stopped?: "deadline" | "aborted" | "candidate-limit" | "work-budget";
}
const epsilon = 0.001;
const orthogonal = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < epsilon || Math.abs(a.y - b.y) < epsilon;
const samePath = (a: readonly Point[], b: readonly Point[]) =>
  a.length === b.length && a.every((point, index) => samePoint(point, b[index]));
const point = (x: number, y: number): Point => ({ x: schematicRound(x), y: schematicRound(y) });

/** Keep normal stubs and any short diagonal fan unchanged. The writable range is between their outer ends. */
function coreRange(points: readonly Point[]): { start: number; end: number } {
  let start = 1,
    end = points.length - 2;
  if (points.length > 3 && !orthogonal(points[1], points[2])) start = 2;
  if (points.length > 3 && !orthogonal(points.at(-3)!, points.at(-2)!)) end--;
  return { start, end };
}
function normalized(points: readonly Point[]): Point[] {
  const { start, end } = coreRange(points);
  if (start > end) return points.map((value) => ({ ...value }));
  return [
    ...points.slice(0, start).map((value) => ({ ...value })),
    ...simplifyOrthogonal(points.slice(start, end + 1)),
    ...points.slice(end + 1).map((value) => ({ ...value })),
  ];
}
function spliceCore(
  points: readonly Point[],
  start: number,
  end: number,
  bridge: readonly Point[],
): Point[] {
  return normalized([...points.slice(0, start), ...bridge, ...points.slice(end + 1)]);
}
function* orthogonalBridges(a: Point, b: Point): Generator<Point[]> {
  if (orthogonal(a, b)) yield [a, b];
  yield [a, point(b.x, a.y), b];
  yield [a, point(a.x, b.y), b];
}
function channelCoordinates(
  route: PreparedTypedRoute,
  context: TypedRouteQualityContext,
  trackGap: number,
  axis: "x" | "y",
): number[] {
  const { start, end } = coreRange(route.route.points),
    a = route.route.points[start],
    b = route.route.points[end];
  if (!a || !b) return [];
  const values = new Set<number>([
    (a[axis] + b[axis]) / 2,
    a[axis] - trackGap,
    a[axis] + trackGap,
    b[axis] - trackGap,
    b[axis] + trackGap,
  ]);
  for (const value of route.route.points) values.add(value[axis]);
  // Closest obstacle faces supply compact alternatives to an arbitrarily remote excursion.
  const corridor = {
    x: Math.min(a.x, b.x) - trackGap * 2,
    y: Math.min(a.y, b.y) - trackGap * 2,
    width: Math.abs(b.x - a.x) + trackGap * 4,
    height: Math.abs(b.y - a.y) + trackGap * 4,
  };
  for (const obstacle of context.obstacles.query(corridor)) {
    values.add(obstacle[axis] - trackGap);
    values.add(obstacle[axis] + (axis === "x" ? obstacle.width : obstacle.height) + trackGap);
  }
  const distance = (value: number) =>
    Math.max(0, Math.min(a[axis], b[axis]) - value, value - Math.max(a[axis], b[axis]));
  return [...values]
    .filter(Number.isFinite)
    .sort((left, right) => distance(left) - distance(right) || left - right)
    .slice(0, 20)
    .map(schematicRound);
}

function editableRoute(route: PreparedTypedRoute): PreparedTypedRoute {
  const [a, b] = route.route.points;
  if (route.route.points.length !== 2 || !orthogonal(a, b) || route.length < 20) return route;
  const distance = Math.min(18, route.length / 3),
    dx = (b.x - a.x) / route.length,
    dy = (b.y - a.y) / route.length;
  return {
    ...route,
    route: {
      ...route.route,
      points: [
        a,
        point(a.x + dx * distance, a.y + dy * distance),
        point(b.x - dx * distance, b.y - dy * distance),
        b,
      ],
    },
  };
}

/** A bounded neighborhood: collapse needless excursions, shorten subpaths, then try distinct tracks. */
function* candidates(
  route: PreparedTypedRoute,
  context: TypedRouteQualityContext,
  trackGap: number,
): Generator<Point[]> {
  route = editableRoute(route);
  const points = route.route.points,
    { start, end } = coreRange(points);
  if (start >= end) return;
  yield normalized(points);
  for (const bridge of orthogonalBridges(points[start], points[end]))
    yield spliceCore(points, start, end, bridge);
  const xs = channelCoordinates(route, context, trackGap, "x"),
    ys = channelCoordinates(route, context, trackGap, "y");
  for (const x of xs)
    yield spliceCore(points, start, end, [
      points[start],
      point(x, points[start].y),
      point(x, points[end].y),
      points[end],
    ]);
  for (const y of ys)
    yield spliceCore(points, start, end, [
      points[start],
      point(points[start].x, y),
      point(points[end].x, y),
      points[end],
    ]);
  for (let span = end - start - 1; span >= 2; span--)
    for (let first = start; first + span <= end; first++) {
      const last = first + span;
      for (const bridge of orthogonalBridges(points[first], points[last]))
        yield spliceCore(points, first, last, bridge);
    }
  for (let index = start; index < end; index++) {
    const a = points[index],
      b = points[index + 1];
    if (!orthogonal(a, b) || samePoint(a, b)) continue;
    const horizontal = Math.abs(a.y - b.y) < epsilon;
    for (const offset of [
      trackGap,
      -trackGap,
      trackGap * 2,
      -trackGap * 2,
      trackGap * 3,
      -trackGap * 3,
    ]) {
      const shiftedA = horizontal ? point(a.x, a.y + offset) : point(a.x + offset, a.y);
      const shiftedB = horizontal ? point(b.x, b.y + offset) : point(b.x + offset, b.y);
      // Existing neighboring orthogonal segments can stretch rather than acquire two extra bends.
      if (index > start && index + 1 < end) {
        const changed = points.map((value) => ({ ...value }));
        changed[index] = shiftedA;
        changed[index + 1] = shiftedB;
        yield normalized(changed);
      }
      yield spliceCore(points, index, index + 1, [a, shiftedA, shiftedB, b]);
    }
  }
}

function routeContribution(
  route: PreparedTypedRoute,
  routes: readonly PreparedTypedRoute[],
  context: TypedRouteQualityContext,
  budget: RouteQualityBudget,
): { quality: RouteQuality; pairs: Map<string, RouteQuality> } {
  const quality = measureTypedRoute(route, context, budget),
    pairs = new Map<string, RouteQuality>();
  if (!quality.complete) return { quality, pairs };
  for (const other of routes) {
    if (!routeBudgetAvailable(budget)) {
      quality.complete = false;
      break;
    }
    if (other.route.edge.occurrence.id === route.route.edge.occurrence.id) continue;
    const pair = measureTypedRoutePair(route, other, budget);
    pairs.set(other.route.edge.occurrence.id, pair);
    addRouteQuality(quality, pair);
    if (!quality.complete) break;
  }
  return { quality: finishRouteQuality(quality), pairs };
}

/**
 * Geometry-only local search. A candidate must pass the authoritative route guard,
 * never worsen protected-track conflicts, and strictly improve a complete score.
 * Deadline/cancellation returns only the last completely verified result.
 */
export async function refineTypedRoutes(
  input: RouteQualityInput,
  options: RouteRefinementOptions = {},
): Promise<RouteRefinementResult> {
  const trackGap = Math.max(options.trackGap ?? 18, input.minimumEdgeDistance ?? 18),
    maximum = options.maxCandidates ?? 2400,
    maxPasses = options.maxPasses ?? 3;
  if (!Number.isFinite(trackGap) || trackGap < 2 || trackGap > 200)
    throw new RangeError("Route refinement track spacing must be between 2 and 200.");
  if (
    !Number.isSafeInteger(maximum) ||
    maximum < 0 ||
    !Number.isSafeInteger(maxPasses) ||
    maxPasses < 0
  )
    throw new RangeError(
      "Route refinement candidate and pass limits must be non-negative integers.",
    );
  if (options.deadline !== undefined && Number.isNaN(options.deadline))
    throw new RangeError("Route refinement requires a valid absolute deadline.");
  const before = scoreTypedRoutes(input, options);
  let after = { ...before },
    attempts = 0,
    accepted = 0,
    stopped: RouteRefinementResult["stopped"];
  const current = new Map(input.routes.map((route) => [route.edge.occurrence.id, route]));
  const edges: Record<string, EdgeGeometryPatch> = {};
  const ordered = () => input.routes.map((route) => current.get(route.edge.occurrence.id)!);
  const stopReason = (): RouteRefinementResult["stopped"] =>
    options.signal?.aborted
      ? "aborted"
      : options.deadline !== undefined && (options.now?.() ?? performance.now()) >= options.deadline
        ? "deadline"
        : "work-budget";
  const result = (): RouteRefinementResult => ({
    routes: ordered(),
    edges,
    before,
    after,
    attempts,
    accepted,
    ...(stopped ? { stopped } : {}),
  });
  if (!before.complete || !routeBudgetAvailable(options)) {
    stopped = stopReason();
    return result();
  }
  if (!maximum || !maxPasses) {
    stopped = "candidate-limit";
    return result();
  }
  const context = createTypedRouteQualityContext(
    input.nodes,
    input.minimumEdgeDistance,
    input.edgeOverlap,
    input.minimumNodeEdgeDistance,
  );
  const prepared = new Map(
    input.routes.map((route) => [
      route.edge.occurrence.id,
      prepareTypedRoute(route, context, input),
    ]),
  );
  const checkpoint = async () => {
    if (options.checkpoint) await options.checkpoint();
    else await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (!routeBudgetAvailable(options)) {
      stopped = stopReason();
      return false;
    }
    return true;
  };
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    const order = [...prepared.values()]
      .filter((route) => !route.protected && route.validCoordinates)
      .sort((a, b) => {
        const distance = (value: PreparedTypedRoute) => {
          const start = value.route.points[0],
            end = value.route.points.at(-1)!;
          return value.length - Math.abs(end.x - start.x) - Math.abs(end.y - start.y);
        };
        return (
          (options.edgeLengthPriority === "total-first"
            ? distance(b) - distance(a)
            : b.length - a.length) ||
          distance(b) - distance(a) ||
          (a.route.edge.occurrence.id < b.route.edge.occurrence.id ? -1 : 1)
        );
      })
      .map((route) => route.route.edge.occurrence.id);
    for (const id of order) {
      if (!routeBudgetAvailable(options)) {
        stopped = stopReason();
        return result();
      }
      let route = prepared.get(id)!;
      let contribution = routeContribution(route, [...prepared.values()], context, options);
      if (!contribution.quality.complete) {
        stopped = stopReason();
        return result();
      }
      const seen = new Set<string>();
      // Restarting after a win exposes shortcuts enabled by its simpler geometry.
      let restart = true;
      while (restart) {
        restart = false;
        for (const points of candidates(route, context, trackGap)) {
          if (!routeBudgetAvailable(options)) {
            stopped = stopReason();
            return result();
          }
          if (attempts >= maximum) {
            stopped = "candidate-limit";
            return result();
          }
          const signature = JSON.stringify(points);
          if (seen.has(signature) || samePath(points, route.route.points)) continue;
          seen.add(signature);
          attempts++;
          if (attempts % 16 === 0 && !(await checkpoint())) return result();
          const candidate: SchematicRoutedEdge = { edge: route.route.edge, points };
          if (!validTypedRoute(candidate, context)) continue;
          const candidatePrepared = prepareTypedRoute(candidate, context, input);
          const next = routeContribution(
            candidatePrepared,
            [...prepared.values()],
            context,
            options,
          );
          if (!next.quality.complete) {
            stopped = stopReason();
            return result();
          }
          if (
            next.quality.invalidRoutes ||
            next.quality.obstacleViolations ||
            next.quality.selfIntersections
          )
            continue;
          if (
            [...prepared.values()].some(
              (other) =>
                other.protected &&
                (() => {
                  const a = next.pairs.get(other.route.edge.occurrence.id),
                    b = contribution.pairs.get(other.route.edge.occurrence.id);
                  return (
                    !!a &&
                    !!b &&
                    (a.spacingViolations > b.spacingViolations ||
                      a.spacingDeficit > b.spacingDeficit + epsilon ||
                      a.overlapLength > b.overlapLength + epsilon ||
                      a.crossings > b.crossings)
                  );
                })(),
            )
          )
            continue;
          const quality = { ...after };
          addRouteQuality(quality, contribution.quality, -1);
          addRouteQuality(quality, next.quality);
          finishRouteQuality(quality);
          quality.edgeLengths = summarizeTypedRouteLengths(
            [...prepared.values()].map((value) =>
              value.route.edge.occurrence.id === id ? candidatePrepared : value,
            ),
            input.nodes,
          );
          quality.length = quality.edgeLengths.totalLength;
          finishRouteQuality(quality);
          // A shorter path is never purchased with a new crossing or a longer unwanted shared track.
          if (
            quality.spacingViolations > after.spacingViolations ||
            quality.spacingDeficit > after.spacingDeficit + epsilon ||
            quality.crossings > after.crossings ||
            quality.overlapLength > after.overlapLength + epsilon ||
            !isRouteQualityImprovement(quality, after, options.edgeLengthPriority)
          )
            continue;
          current.set(id, candidate);
          prepared.set(id, candidatePrepared);
          route = candidatePrepared;
          contribution = next;
          edges[id] = {
            ...(route.route.edge.occurrence.routing === undefined
              ? {}
              : { routing: route.route.edge.occurrence.routing }),
            routeMode: "auto",
            routingPoints: points.slice(1, -1).map((value) => ({ ...value })),
            labelPlacement: null,
          };
          after = quality;
          accepted++;
          changed = true;
          restart = true;
          if (options.onImprovement)
            await options.onImprovement({
              routes: ordered(),
              edges: structuredClone(edges),
              quality: { ...after },
              attempts,
              accepted,
            });
          if (!(await checkpoint())) return result();
          break;
        }
      }
    }
    if (!changed) break;
  }
  return result();
}
