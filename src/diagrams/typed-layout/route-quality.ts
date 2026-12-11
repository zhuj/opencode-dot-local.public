import { resolveConnectionPreferences } from "../connection-preferences.js";
import type { Bounds, EdgeLengthPriority, EdgeOverlap, Point } from "../contracts.js";
import { edgeSpacingConflict, minimumEdgeDistance, sharedEndpointFans } from "../edge-spacing.js";
import {
  compareEdgeLengthSummaries,
  type EdgeLengthSummary,
  summarizeEdgeLengths,
} from "../layered-layout/metrics.js";
import { inflate, SchematicSpatialIndex, samePoint, segmentBounds } from "../schematic-geometry.js";
import { reusableSchematicPath } from "../schematic-route-validation.js";
import {
  type SchematicRoutedEdge,
  schematicSegmentCrossesBounds,
  schematicSegmentOverlap,
  schematicSharingKey,
} from "../schematic-sharing.js";
import type { SchematicNode } from "../schematic-types.js";

const epsilon = 0.001;
const precise = (value: number) => Math.round(value * 1000) / 1000;
export interface RouteQualityInput {
  minimumNodeEdgeDistance?: number;
  minimumEdgeDistance?: number;
  edgeOverlap?: EdgeOverlap;
  /** Omission scores every path; mixed-style views constrain pairs with a perpendicular edge. */
  spacingEdgeIds?: ReadonlySet<string>;
  nodes: readonly SchematicNode[];
  routes: readonly SchematicRoutedEdge[];
  protectedEdgeIds?: ReadonlySet<string>;
  /** Authored routes are protected only when explicitly requested. */
  protectManual?: boolean;
  /** Observed whole-rank extent after moving every permitted occurrence. */
  layerSpan?: LayerSpanQuality;
}
export interface LayerSpanQuality {
  target: number;
  maximum: number;
  overflow: number;
}
export interface RouteQualityBudget {
  /** Absolute deadline in the same clock domain as now(), never reset per candidate. */
  deadline?: number;
  now?: () => number;
  signal?: AbortSignal;
  shouldContinue?: () => boolean;
}
export interface RouteQuality {
  complete: boolean;
  routes: number;
  protectedRoutes: number;
  invalidRoutes: number;
  obstacleViolations: number;
  overlapLength: number;
  overlaps: number;
  spacingViolations: number;
  spacingDeficit: number;
  crossings: number;
  selfIntersections: number;
  bends: number;
  segments: number;
  length: number;
  detourLength: number;
  axisReversals: number;
  /** Whole visible graph, including protected routes and isolated node occurrences. */
  edgeLengths: EdgeLengthSummary;
  layerSpan?: LayerSpanQuality;
  /** Compatibility alias for length; decisions use the explicit lexicographic objectives. */
  cost: number;
}
export const emptyRouteQuality = (): RouteQuality => ({
  complete: true,
  routes: 0,
  protectedRoutes: 0,
  invalidRoutes: 0,
  obstacleViolations: 0,
  overlapLength: 0,
  overlaps: 0,
  spacingViolations: 0,
  spacingDeficit: 0,
  crossings: 0,
  selfIntersections: 0,
  bends: 0,
  segments: 0,
  length: 0,
  detourLength: 0,
  axisReversals: 0,
  edgeLengths: summarizeEdgeLengths([]),
  cost: 0,
});
export function routeBudgetAvailable(budget: RouteQualityBudget = {}): boolean {
  return (
    !budget.signal?.aborted &&
    (budget.deadline === undefined || (budget.now?.() ?? performance.now()) < budget.deadline) &&
    (budget.shouldContinue?.() ?? true)
  );
}
export function protectedTypedRoute(
  route: SchematicRoutedEdge,
  input: Pick<RouteQualityInput, "protectedEdgeIds" | "protectManual">,
): boolean {
  const occurrence = route.edge.occurrence;
  return (
    !!input.protectedEdgeIds?.has(occurrence.id) ||
    (input.protectManual === true &&
      (occurrence.routeMode === "manual" ||
        (occurrence.routeMode !== "auto" && !!occurrence.routingPoints?.length)))
  );
}
export function finishRouteQuality(value: RouteQuality): RouteQuality {
  value.overlapLength = precise(Math.max(0, value.overlapLength));
  value.spacingDeficit = precise(Math.max(0, value.spacingDeficit));
  value.length = precise(Math.max(0, value.length));
  value.detourLength = precise(Math.max(0, value.detourLength));
  value.cost = value.length;
  return value;
}
export function addRouteQuality(target: RouteQuality, value: RouteQuality, factor = 1): void {
  for (const field of [
    "routes",
    "protectedRoutes",
    "invalidRoutes",
    "obstacleViolations",
    "overlapLength",
    "overlaps",
    "spacingViolations",
    "spacingDeficit",
    "crossings",
    "selfIntersections",
    "bends",
    "segments",
    "length",
    "detourLength",
    "axisReversals",
  ] as const)
    target[field] += value[field] * factor;
  target.complete &&= value.complete;
}
/** Hard geometry/tracks, requested span, crossings, explicit global/local lengths, then route simplicity. */
export function compareRouteQuality(
  a: RouteQuality,
  b: RouteQuality,
  priority: EdgeLengthPriority = "longest-first",
): number {
  if (!a.complete || !b.complete) return 0;
  for (const field of [
    "invalidRoutes",
    "obstacleViolations",
    "selfIntersections",
    "spacingViolations",
    "spacingDeficit",
    "overlapLength",
  ] as const) {
    const difference = Math.round(a[field] * 1000) - Math.round(b[field] * 1000);
    if (difference) return difference < 0 ? -1 : 1;
  }
  const span =
    Math.round((a.layerSpan?.overflow ?? 0) * 1000) -
    Math.round((b.layerSpan?.overflow ?? 0) * 1000);
  if (span) return span < 0 ? -1 : 1;
  if (a.crossings !== b.crossings) return a.crossings < b.crossings ? -1 : 1;
  const length = compareEdgeLengthSummaries(a.edgeLengths, b.edgeLengths, priority);
  if (length) return length;
  for (const field of ["axisReversals", "detourLength", "bends", "segments"] as const) {
    const difference = Math.round(a[field] * 1000) - Math.round(b[field] * 1000);
    if (difference) return difference < 0 ? -1 : 1;
  }
  return 0;
}
export const isRouteQualityImprovement = (
  candidate: RouteQuality,
  current: RouteQuality,
  priority: EdgeLengthPriority = "longest-first",
): boolean =>
  candidate.complete && current.complete && compareRouteQuality(candidate, current, priority) < 0;
/** Route cleanliness only: callers must still compare reasonable placement/length alternatives. */
export function routeQualityGoodEnough(value: RouteQuality): boolean {
  return (
    value.complete &&
    !value.invalidRoutes &&
    !value.obstacleViolations &&
    !value.selfIntersections &&
    !value.spacingViolations &&
    value.overlapLength < epsilon &&
    (value.layerSpan?.overflow ?? 0) < epsilon &&
    !value.crossings &&
    !value.axisReversals &&
    value.detourLength < epsilon
  );
}

export interface TypedRouteQualityContext {
  minimumNodeEdgeDistance: number;
  minimumEdgeDistance: number;
  edgeOverlap: EdgeOverlap;
  nodes: ReadonlyMap<string, SchematicNode>;
  obstacles: SchematicSpatialIndex<Bounds & { id: string }>;
}
export function createTypedRouteQualityContext(
  nodes: readonly SchematicNode[],
  distance?: number,
  edgeOverlap: EdgeOverlap = "none",
  minimumNodeEdgeDistance?: number,
): TypedRouteQualityContext {
  const clearance = resolveConnectionPreferences(undefined, {
    minimumNodeEdgeDistance,
  }).minimumNodeEdgeDistance;
  const obstacles = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const node of nodes)
    obstacles.add({ ...inflate(node.envelope, clearance), id: node.occurrence.id });
  return {
    nodes: new Map(nodes.map((node) => [node.occurrence.id, node])),
    obstacles,
    minimumNodeEdgeDistance: clearance,
    minimumEdgeDistance: minimumEdgeDistance(distance),
    edgeOverlap,
  };
}
export interface TypedRouteSegment {
  start: Point;
  end: Point;
  span: number;
  offset: number;
  index: number;
  bounds: Bounds;
}
export interface PreparedTypedRoute {
  route: SchematicRoutedEdge;
  segments: TypedRouteSegment[];
  length: number;
  bounds: Bounds;
  sourceKey: string;
  targetKey: string;
  protected: boolean;
  validCoordinates: boolean;
  minimumEdgeDistance: number;
  edgeOverlap: EdgeOverlap;
  spacingEligible: boolean;
  spacingNodes: ReadonlyMap<string, SchematicNode>;
}
export function prepareTypedRoute(
  route: SchematicRoutedEdge,
  context: TypedRouteQualityContext,
  protection: Pick<RouteQualityInput, "protectedEdgeIds" | "protectManual" | "spacingEdgeIds"> = {},
): PreparedTypedRoute {
  const points = route.points,
    segments: TypedRouteSegment[] = [];
  let length = 0;
  const validCoordinates =
    points.length >= 2 &&
    points.length <= 130 &&
    points.every(
      (point) =>
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        Math.abs(point.x) <= 1_000_000 &&
        Math.abs(point.y) <= 1_000_000,
    );
  if (validCoordinates)
    for (let index = 1; index < points.length; index++) {
      const start = points[index - 1],
        end = points[index],
        span = Math.hypot(end.x - start.x, end.y - start.y);
      if (span > epsilon)
        segments.push({
          start,
          end,
          span,
          offset: length,
          index: index - 1,
          bounds: segmentBounds(start, end, epsilon),
        });
      length += span;
    }
  const xs = validCoordinates ? points.map((point) => point.x) : [0],
    ys = validCoordinates ? points.map((point) => point.y) : [0];
  return {
    route,
    segments,
    length,
    validCoordinates,
    minimumEdgeDistance: context.minimumEdgeDistance,
    edgeOverlap: context.edgeOverlap,
    spacingNodes: context.nodes,
    spacingEligible: protection.spacingEdgeIds?.has(route.edge.occurrence.id) ?? true,
    protected: protectedTypedRoute(route, protection),
    bounds: inflate(
      {
        x: Math.min(...xs) - epsilon,
        y: Math.min(...ys) - epsilon,
        width: Math.max(...xs) - Math.min(...xs) + 2 * epsilon,
        height: Math.max(...ys) - Math.min(...ys) + 2 * epsilon,
      },
      context.minimumEdgeDistance,
    ),
    sourceKey: schematicSharingKey(route.edge, "source", context.nodes),
    targetKey: schematicSharingKey(route.edge, "target", context.nodes),
  };
}

/** Reuses the same body/port/fan, minimum-stub and inflated-obstacle guard as the main router. */
export function validTypedRoute(
  route: SchematicRoutedEdge,
  context: TypedRouteQualityContext,
): boolean {
  if (route.points.length < 2 || route.points.length > 130) return false;
  // The fresh router can emit a straight anchor-to-anchor path without saved
  // bends. A temporary midpoint lets its existing retention guard validate the
  // exact same covered line, without manufacturing a bend in returned geometry.
  const bends =
    route.points.length === 2
      ? [
          {
            x: (route.points[0].x + route.points[1].x) / 2,
            y: (route.points[0].y + route.points[1].y) / 2,
          },
        ]
      : route.points.slice(1, -1);
  const edge = {
    ...route.edge,
    occurrence: {
      ...route.edge.occurrence,
      routing: "orthogonal-rounded" as const,
      routeMode: "auto" as const,
      routingPoints: bends,
    },
  };
  const verified = reusableSchematicPath(
    edge,
    context.nodes,
    context.obstacles,
    context.minimumEdgeDistance,
    context.minimumNodeEdgeDistance,
  );
  return (
    !!verified &&
    samePoint(verified[0], route.points[0]) &&
    samePoint(verified.at(-1)!, route.points.at(-1)!)
  );
}
const rectanglesMeet = (a: Bounds, b: Bounds) =>
  a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
function pointIntersection(
  a: TypedRouteSegment,
  b: TypedRouteSegment,
): { point: Point; aDistance: number; bDistance: number } | undefined {
  if (!rectanglesMeet(a.bounds, b.bounds)) return;
  const ax = a.end.x - a.start.x,
    ay = a.end.y - a.start.y,
    bx = b.end.x - b.start.x,
    by = b.end.y - b.start.y;
  const cross = ax * by - ay * bx;
  if (Math.abs(cross) < 1e-7) return;
  const dx = b.start.x - a.start.x,
    dy = b.start.y - a.start.y;
  const t = (dx * by - dy * bx) / cross,
    u = (dx * ay - dy * ax) / cross;
  if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return;
  return {
    point: { x: precise(a.start.x + t * ax), y: precise(a.start.y + t * ay) },
    aDistance: a.offset + t * a.span,
    bDistance: b.offset + u * b.span,
  };
}
function commonEndpoint(point: Point, a: PreparedTypedRoute, b: PreparedTypedRoute): boolean {
  for (const [first, idA] of [
    [a.route.points[0], a.route.edge.occurrence.sourceOccurrenceId],
    [a.route.points.at(-1)!, a.route.edge.occurrence.targetOccurrenceId],
  ] as const)
    for (const [second, idB] of [
      [b.route.points[0], b.route.edge.occurrence.sourceOccurrenceId],
      [b.route.points.at(-1)!, b.route.edge.occurrence.targetOccurrenceId],
    ] as const)
      if (idA === idB && samePoint(point, first) && samePoint(point, second)) return true;
  return false;
}

export function measureTypedRoute(
  value: PreparedTypedRoute,
  context: TypedRouteQualityContext,
  budget: RouteQualityBudget = {},
): RouteQuality {
  const result = emptyRouteQuality();
  result.routes = 1;
  if (value.protected) result.protectedRoutes = 1;
  if (!value.validCoordinates) {
    result.invalidRoutes = 1;
    return result;
  }
  result.length = value.length;
  if (value.protected) return finishRouteQuality(result);
  if (!validTypedRoute(value.route, context)) result.invalidRoutes++;
  result.segments = value.segments.length;
  const start = value.route.points[0],
    end = value.route.points.at(-1)!;
  result.detourLength = Math.max(
    0,
    result.length - Math.abs(end.x - start.x) - Math.abs(end.y - start.y),
  );
  let xSign = 0,
    ySign = 0;
  const selfPoints = new Set<string>();
  for (let index = 0; index < value.segments.length; index++) {
    if (!routeBudgetAvailable(budget)) {
      result.complete = false;
      break;
    }
    const segment = value.segments[index],
      dx = segment.end.x - segment.start.x,
      dy = segment.end.y - segment.start.y;
    if (Math.abs(dx) > epsilon) {
      const sign = Math.sign(dx);
      if (xSign && xSign !== sign) result.axisReversals++;
      xSign = sign;
    }
    if (Math.abs(dy) > epsilon) {
      const sign = Math.sign(dy);
      if (ySign && ySign !== sign) result.axisReversals++;
      ySign = sign;
    }
    const previous = value.segments[index - 1];
    if (previous) {
      const px = previous.end.x - previous.start.x,
        py = previous.end.y - previous.start.y;
      if (Math.abs(px * dy - py * dx) > epsilon || px * dx + py * dy < 0) result.bends++;
    }
    for (const obstacle of context.obstacles.query(segment.bounds)) {
      if (
        (segment.index === 0 && obstacle.id === value.route.edge.occurrence.sourceOccurrenceId) ||
        (segment.index === value.route.points.length - 2 &&
          obstacle.id === value.route.edge.occurrence.targetOccurrenceId)
      )
        continue;
      if (schematicSegmentCrossesBounds(segment.start, segment.end, obstacle))
        result.obstacleViolations++;
    }
    for (let second = index + 1; second < value.segments.length; second++) {
      const other = value.segments[second];
      if (!rectanglesMeet(segment.bounds, other.bounds)) continue;
      const overlap = schematicSegmentOverlap(segment.start, segment.end, other.start, other.end);
      if (overlap) {
        result.overlapLength += overlap.a1 - overlap.a0;
        result.overlaps++;
        continue;
      }
      if (second === index + 1) continue;
      const intersection = pointIntersection(segment, other);
      if (
        intersection &&
        !(samePoint(intersection.point, start) && samePoint(intersection.point, end))
      )
        selfPoints.add(JSON.stringify(intersection.point));
    }
  }
  result.selfIntersections = selfPoints.size;
  return finishRouteQuality(result);
}

/** Only the selected bounded endpoint fan policy permits shared runs. */
export function measureTypedRoutePair(
  a: PreparedTypedRoute,
  b: PreparedTypedRoute,
  budget: RouteQualityBudget = {},
): RouteQuality {
  const result = emptyRouteQuality();
  if (
    (a.protected && b.protected) ||
    !a.validCoordinates ||
    !b.validCoordinates ||
    !rectanglesMeet(a.bounds, b.bounds)
  )
    return result;
  const spacing =
    a.spacingEligible || b.spacingEligible
      ? edgeSpacingConflict(
          a.route,
          b.route,
          Math.max(a.minimumEdgeDistance, b.minimumEdgeDistance),
          a.spacingNodes,
          a.edgeOverlap,
        )
      : undefined;
  if (spacing) {
    result.spacingViolations = 1;
    result.spacingDeficit = spacing.minimum - spacing.gap;
  }
  const fans = sharedEndpointFans(
    a.route,
    b.route,
    Math.max(a.minimumEdgeDistance, b.minimumEdgeDistance),
    a.spacingNodes,
    a.edgeOverlap,
  );
  const shared = (a0: number, a1: number, b0: number, b1: number) =>
    fans.some(
      (fan) =>
        a0 >= fan.a0 - epsilon &&
        a1 <= fan.a1 + epsilon &&
        b0 >= fan.b0 - epsilon &&
        b1 <= fan.b1 + epsilon,
    );
  const intersections = new Set<string>();
  for (const first of a.segments) {
    if (!routeBudgetAvailable(budget)) {
      result.complete = false;
      break;
    }
    for (const second of b.segments) {
      if (!rectanglesMeet(first.bounds, second.bounds)) continue;
      const overlap = schematicSegmentOverlap(first.start, first.end, second.start, second.end);
      if (overlap) {
        if (
          !shared(
            first.offset + overlap.a0,
            first.offset + overlap.a1,
            second.offset + overlap.b0,
            second.offset + overlap.b1,
          )
        ) {
          result.overlapLength += overlap.a1 - overlap.a0;
          result.overlaps++;
        }
        continue;
      }
      const intersection = pointIntersection(first, second);
      if (
        !intersection ||
        commonEndpoint(intersection.point, a, b) ||
        shared(
          intersection.aDistance,
          intersection.aDistance,
          intersection.bDistance,
          intersection.bDistance,
        )
      )
        continue;
      intersections.add(JSON.stringify(intersection.point));
    }
  }
  result.crossings = intersections.size;
  return finishRouteQuality(result);
}

/** Pure complete-view score; an interrupted assessment is explicitly incomplete and cannot win. */
export function scoreTypedRoutes(
  input: RouteQualityInput,
  budget: RouteQualityBudget = {},
): RouteQuality {
  const result = emptyRouteQuality();
  if (input.layerSpan) result.layerSpan = { ...input.layerSpan };
  if (!routeBudgetAvailable(budget)) {
    result.complete = false;
    return result;
  }
  const context = createTypedRouteQualityContext(
    input.nodes,
    input.minimumEdgeDistance,
    input.edgeOverlap,
    input.minimumNodeEdgeDistance,
  );
  const index = new SchematicSpatialIndex<Bounds & { route: PreparedTypedRoute }>(512);
  const measured: PreparedTypedRoute[] = [];
  for (const route of input.routes) {
    if (!routeBudgetAvailable(budget)) {
      result.complete = false;
      break;
    }
    const prepared = prepareTypedRoute(route, context, input);
    measured.push(prepared);
    addRouteQuality(result, measureTypedRoute(prepared, context, budget));
    if (!result.complete) break;
    for (const previous of index.query(prepared.bounds)) {
      addRouteQuality(result, measureTypedRoutePair(prepared, previous.route, budget));
      if (!result.complete) break;
    }
    if (!result.complete) break;
    index.add({ ...prepared.bounds, route: prepared });
  }
  if (result.complete) result.edgeLengths = summarizeTypedRouteLengths(measured, input.nodes);
  return finishRouteQuality(result);
}

/** Maxima are recomputed from the complete retained per-edge set, never subtracted as counters. */
export function summarizeTypedRouteLengths(
  routes: readonly PreparedTypedRoute[],
  nodes: readonly SchematicNode[],
): EdgeLengthSummary {
  return summarizeEdgeLengths(
    routes.map((value) => ({
      id: value.route.edge.occurrence.id,
      sourceId: value.route.edge.occurrence.sourceOccurrenceId,
      targetId: value.route.edge.occurrence.targetOccurrenceId,
      length: value.length,
    })),
    nodes.map((node) => node.occurrence.id),
  );
}
