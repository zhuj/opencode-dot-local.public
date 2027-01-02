import type { Bounds, EdgeLabelPlacement, Point } from "./contracts.js";
import { type SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicNode } from "./schematic-types.js";
/** All penalties are equivalent lengths in diagram units, never lexicographic objectives. */
export declare const BALANCED_ROUTING_DEFAULTS: Readonly<{
    bendPenalty: 24;
    crossingPenalty: 80;
    crossingClusterPenalty: 40;
    minimumCrossingAngle: 30;
    crossingClearance: 18;
    crossingClusterDistance: 36;
    captionClearance: 3;
    curveTolerance: 0.05;
    maximumCurveDepth: 14;
    maximumRoutePieces: 8192;
    workLimit: 12000000;
}>;
export interface BalancedGeometryOptions {
    minimumNodeEdgeDistance?: number;
    minimumEdgeDistance?: number;
    unresolvedRoutes?: number;
}
export interface BalancedRoutingMetrics {
    totalLength: number;
    cleanCrossings: number;
    overlaps: number;
    nodeCollisions: number;
    captionCollisions: number;
    unresolvedRoutes: number;
    invalidRoutes: number;
    invalidCrossings: number;
    selfIntersections: number;
    spacingViolations: number;
    bends: number;
    cost: number;
}
export interface BalancedGeometryProblem {
    edgeId: string;
    reason: string;
    otherEdgeId?: string;
}
export interface BalancedPiece {
    start: Point;
    end: Point;
    length: number;
    offset: number;
    original: number;
    curved: boolean;
    bounds: Bounds;
}
export interface PreparedBalancedRoute {
    route: SchematicRoutedEdge;
    pieces: BalancedPiece[];
    length: number;
    bends: Point[];
    caption?: Bounds;
    /** Includes the relationship caption and any rendered multiplicity/influence annotations. */
    captions: Bounds[];
    valid: boolean;
    problem?: string;
    markers: {
        point: Point;
        reserve: number;
        bounds: Bounds[];
        nodeId: string;
        portId?: string;
        end: boolean;
    }[];
}
export interface BalancedPairResult {
    overlaps: number;
    invalidCrossings: number;
    cleanCrossings: number;
    spacingViolations: number;
    captionCollisions: number;
    crossingCost: number;
    crossings: Point[];
    problem?: string;
}
/** Match both SVG and editor label placement, including the multiline baseline shift. */
export declare function balancedRouteCaption(route: SchematicRoutedEdge, placement?: EdgeLabelPlacement | null | undefined): Bounds | undefined;
export declare function prepareBalancedRoute(route: SchematicRoutedEdge, nodes: readonly SchematicNode[]): PreparedBalancedRoute;
export declare function prepareBalancedRoute(route: SchematicRoutedEdge): PreparedBalancedRoute;
/** Coincident hits belong to a multiway join, not several isolated crossings. */
export declare function coincidentCrossingPoints(points: readonly Point[]): Point[];
export declare function balancedCaptionMeetsRoute(caption: Bounds, route: PreparedBalancedRoute): boolean;
export declare function measureBalancedPair(a: PreparedBalancedRoute, b: PreparedBalancedRoute, gap?: number): BalancedPairResult;
export declare function balancedRouteProblems(route: PreparedBalancedRoute, nodes: readonly SchematicNode[], options?: BalancedGeometryOptions, onNodeCollisions?: (nodeIds: ReadonlySet<string>) => void): {
    nodeCollisions: number;
    selfIntersections: number;
    captionCollisions: number;
    overlaps: number;
    invalidRoutes: number;
    problem?: string;
};
/** Complete visible-view metrics; protected and unresolved retained routes remain in the count. */
export declare function measureBalancedRoutes(nodes: readonly SchematicNode[], routes: readonly SchematicRoutedEdge[], options?: BalancedGeometryOptions): BalancedRoutingMetrics;
/** Rectangles for search hints; validation above always uses rendered geometry. */
export declare function balancedFeatureObstacles(route: PreparedBalancedRoute): Bounds[];
