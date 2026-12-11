import type { EdgeRouting, Point } from "./contracts.js";
interface CaptionPlacement {
    readonly segment: number;
    readonly ratio: number;
}
interface CurveAnchor {
    readonly point: Point;
    readonly tangent: Point;
}
/** Missing or zero-length authored runs have no visible anchor; callers can use their legacy fallback. */
export declare function curveCaptionAnchor(points: readonly Point[], routing: EdgeRouting, placement: CaptionPlacement): CurveAnchor | undefined;
/** Project onto the visible route. The tie window is in model units and defaults to 1e-6. */
export declare function nearestCurveCaptionAnchor(points: readonly Point[], routing: EdgeRouting, target: Point, options?: {
    previous?: CaptionPlacement;
    tieDistance?: number;
}): (CurveAnchor & CaptionPlacement) | undefined;
export {};
