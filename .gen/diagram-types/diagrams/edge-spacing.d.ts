import type { Bounds, EdgeOverlap, Point } from "./contracts.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicNode } from "./schematic-types.js";
export declare function minimumEdgeDistance(value?: number): number;
/** Fixed ports must converge. Only this short arclength at a common node is exempt. */
export declare const edgeTerminalFanLength: (distance: number) => number;
export declare function trimRouteEnds(points: readonly Point[], from?: number, to?: number): Point[];
export interface ParallelRun extends Bounds {
    horizontal: boolean;
    line: number;
    low: number;
    high: number;
}
export declare function parallelRuns(points: readonly Point[]): ParallelRun[];
export declare function parallelRunGap(a: ParallelRun, b: ParallelRun): number | undefined;
/** Arclength intervals use the same bounded endpoint zone as spacing checks. */
export declare function sharedEndpointFans(a: SchematicRoutedEdge, b: SchematicRoutedEdge, distance: number, nodes?: ReadonlyMap<string, SchematicNode>, overlap?: EdgeOverlap): {
    a0: number;
    a1: number;
    b0: number;
    b1: number;
}[];
/** Search uses the same bounded common-node fan exemption as final validation. */
export declare function spacingOccupiedPaths(candidate: SchematicRoutedEdge["edge"], others: readonly SchematicRoutedEdge[], distance: number, nodes?: ReadonlyMap<string, SchematicNode>, overlap?: EdgeOverlap): Point[][];
export interface EdgeSpacingConflict {
    edgeId: string;
    gap: number;
    minimum: number;
}
export declare function edgeSpacingConflict(a: SchematicRoutedEdge, b: SchematicRoutedEdge, distance: number, nodes?: ReadonlyMap<string, SchematicNode>, overlap?: EdgeOverlap): EdgeSpacingConflict | undefined;
/** No semantic bundling exception: different edges must remain visually distinct. */
export declare class EdgeSpacingIndex {
    private readonly nodes?;
    private readonly overlap;
    private readonly index;
    readonly distance: number;
    constructor(distance?: number, nodes?: ReadonlyMap<string, SchematicNode> | undefined, overlap?: EdgeOverlap);
    add(route: SchematicRoutedEdge): void;
    problem(candidate: SchematicRoutedEdge): EdgeSpacingConflict | undefined;
}
