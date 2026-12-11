import type { Bounds, Point } from "../contracts.js";
export interface GridSettings {
    enabled: boolean;
    size: number;
    visible: boolean;
}
export declare function snapCoordinate(value: number, grid?: GridSettings): number;
export declare function snapPoint(point: Point, grid?: GridSettings): Point;
export declare function nodeCenter(bounds: Bounds): Point;
/** Positions remain top-left coordinates; only the placement anchor is snapped. */
export declare function snapNodePosition(position: Point, size: Pick<Bounds, "width" | "height">, grid?: GridSettings): Point;
export declare function moveOffset(anchor: Point, delta: Point, grid?: GridSettings): Point;
/** Keyboard movement must not pull the untouched axis onto the grid. */
export declare function nudgeOffset(bounds: Bounds, delta: Point, grid?: GridSettings): Point;
export declare function resizeBounds(original: Bounds, side: string, delta: Point, aspect: boolean, centered: boolean, grid?: GridSettings): Bounds;
