import type { Bounds, EdgeLengthPriority, EdgeOverlap, Point } from "../contracts.js";
import { type EdgeLengthSummary } from "../layered-layout/metrics.js";
import { SchematicSpatialIndex } from "../schematic-geometry.js";
import { type SchematicRoutedEdge } from "../schematic-sharing.js";
import type { SchematicNode } from "../schematic-types.js";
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
export declare const emptyRouteQuality: () => RouteQuality;
export declare function routeBudgetAvailable(budget?: RouteQualityBudget): boolean;
export declare function protectedTypedRoute(route: SchematicRoutedEdge, input: Pick<RouteQualityInput, "protectedEdgeIds" | "protectManual">): boolean;
export declare function finishRouteQuality(value: RouteQuality): RouteQuality;
export declare function addRouteQuality(target: RouteQuality, value: RouteQuality, factor?: number): void;
/** Hard geometry/tracks, requested span, crossings, explicit global/local lengths, then route simplicity. */
export declare function compareRouteQuality(a: RouteQuality, b: RouteQuality, priority?: EdgeLengthPriority): number;
export declare const isRouteQualityImprovement: (candidate: RouteQuality, current: RouteQuality, priority?: EdgeLengthPriority) => boolean;
/** Route cleanliness only: callers must still compare reasonable placement/length alternatives. */
export declare function routeQualityGoodEnough(value: RouteQuality): boolean;
export interface TypedRouteQualityContext {
    minimumNodeEdgeDistance: number;
    minimumEdgeDistance: number;
    edgeOverlap: EdgeOverlap;
    nodes: ReadonlyMap<string, SchematicNode>;
    obstacles: SchematicSpatialIndex<Bounds & {
        id: string;
    }>;
}
export declare function createTypedRouteQualityContext(nodes: readonly SchematicNode[], distance?: number, edgeOverlap?: EdgeOverlap, minimumNodeEdgeDistance?: number): TypedRouteQualityContext;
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
export declare function prepareTypedRoute(route: SchematicRoutedEdge, context: TypedRouteQualityContext, protection?: Pick<RouteQualityInput, "protectedEdgeIds" | "protectManual" | "spacingEdgeIds">): PreparedTypedRoute;
/** Reuses the same body/port/fan, minimum-stub and inflated-obstacle guard as the main router. */
export declare function validTypedRoute(route: SchematicRoutedEdge, context: TypedRouteQualityContext): boolean;
export declare function measureTypedRoute(value: PreparedTypedRoute, context: TypedRouteQualityContext, budget?: RouteQualityBudget): RouteQuality;
/** Only the selected bounded endpoint fan policy permits shared runs. */
export declare function measureTypedRoutePair(a: PreparedTypedRoute, b: PreparedTypedRoute, budget?: RouteQualityBudget): RouteQuality;
/** Pure complete-view score; an interrupted assessment is explicitly incomplete and cannot win. */
export declare function scoreTypedRoutes(input: RouteQualityInput, budget?: RouteQualityBudget): RouteQuality;
/** Maxima are recomputed from the complete retained per-edge set, never subtracted as counters. */
export declare function summarizeTypedRouteLengths(routes: readonly PreparedTypedRoute[], nodes: readonly SchematicNode[]): EdgeLengthSummary;
