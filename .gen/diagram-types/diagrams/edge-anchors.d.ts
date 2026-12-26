import type { Bounds, NodeShape, Point } from "./contracts.js";
/** Intersect the virtual center-to-neighbor ray with the current body outline. */
export declare function centerBodyAnchor(bounds: Bounds, shape: NodeShape, toward: Point, correction?: number): Point;
/** An automatic orthogonal route meets the outline at its lane's coordinate. */
export declare function orthogonalBodyAnchor(bounds: Bounds, shape: NodeShape, toward: Point): Point;
