import type { EdgeRouting, Point } from "../contracts.js";
export interface RouteSegment {
    start: Point;
    end: Point;
    /** One control is quadratic; two controls are cubic. */
    firstControl?: Point;
    secondControl?: Point;
    /** The original polyline run, or the incoming run of a midpoint quadratic. */
    original?: {
        index: number;
        start: Point;
        end: Point;
    };
    /** The original polyline run for the second half of a midpoint quadratic. */
    outgoingOriginal?: RouteSegment["original"];
}
export declare const ORTHOGONAL_CORNER_RADIUS = 10;
export declare function routeSegments(points: readonly Point[], routing: boolean | EdgeRouting): RouteSegment[];
export declare function routePath(segments: readonly RouteSegment[]): string;
export declare function routePoint(segment: RouteSegment, t: number): Point;
export declare function routeTangent(segment: RouteSegment, t: number): Point;
export interface RouteHit {
    segmentIndex: number;
    t: number;
    point: Point;
    distance: number;
}
export declare function nearestRoutePoint(segments: readonly RouteSegment[], pointer: Point): RouteHit | undefined;
