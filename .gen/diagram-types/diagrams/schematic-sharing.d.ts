import type { Bounds, Point } from "./contracts.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
export interface SchematicRoutedEdge {
    edge: SchematicEdge;
    points: readonly Point[];
}
export interface SchematicOverlap {
    edgeId: string;
    from: Point;
    to: Point;
}
/** Caption visibility and presentation labels never change the identity of a connection. */
export declare function schematicSharingKey(edge: SchematicEdge, end: "source" | "target", nodes: ReadonlyMap<string, SchematicNode>): string;
/** Geometric common prefix, independent of redundant collinear bend coordinates. */
export declare function schematicCommonPrefix(first: readonly Point[], second: readonly Point[]): number;
/** Positive-length collinear overlap; point crossings are intentionally not conflicts. */
export declare function schematicSegmentOverlap(a: Point, b: Point, c: Point, d: Point): {
    from: Point;
    to: Point;
    a0: number;
    a1: number;
    b0: number;
    b1: number;
} | undefined;
export declare function schematicOverlapProblem(candidate: SchematicRoutedEdge, others: readonly SchematicRoutedEdge[], nodes: ReadonlyMap<string, SchematicNode>): SchematicOverlap | undefined;
/** Terminal fans can be diagonal. Touching an obstacle boundary remains permitted. */
export declare function schematicSegmentCrossesBounds(a: Point, b: Point, bounds: Bounds): boolean;
/** Include the angular tolerance used by the exact overlap predicate in spatial lookups. */
export declare function schematicOverlapBounds(start: Point, end: Point): Bounds;
/** A routing-pass index over immutable accepted paths. Create a new index after any geometry/port change. */
export declare class SchematicOverlapIndex {
    private readonly nodes;
    private readonly index;
    private count;
    constructor(nodes: ReadonlyMap<string, SchematicNode>);
    private prepare;
    add(route: SchematicRoutedEdge): void;
    problem(candidate: SchematicRoutedEdge): SchematicOverlap | undefined;
}
