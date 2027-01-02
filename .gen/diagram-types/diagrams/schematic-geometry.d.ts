import type { Bounds, Point } from "./contracts.js";
export declare const schematicRound: (value: number) => number;
export declare const samePoint: (a: Point, b: Point) => boolean;
export declare const inflate: (rect: Bounds, gap: number) => Bounds;
export declare const overlaps: (a: Bounds, b: Bounds) => boolean;
export declare const pointInside: (point: Point, rect: Bounds) => boolean;
export declare const segmentBounds: (a: Point, b: Point, gap?: number) => Bounds;
export declare function segmentCrossesRectangle(a: Point, b: Point, rect: Bounds): boolean;
export declare function simplifyOrthogonal(points: readonly Point[]): Point[];
/** Small deterministic spatial grid; huge entries use a bounded overflow list. */
export declare class SchematicSpatialIndex<T extends Bounds> {
    private readonly cellSize;
    private readonly cells;
    private readonly large;
    constructor(cellSize?: number);
    private keys;
    add(rect: T): void;
    query(rect: Bounds): T[];
}
/** Same font scale in workers and Bun; conservative widths avoid canvas dependency. */
export declare function measureSchematicCaption(text: string): {
    width: number;
    height: number;
};
