import type { ForceLayoutGraph, ForceLayoutOptions } from "./force-layout.js";
export interface ForceHierarchyDiagnostics {
    rankCount: number;
    cyclicNodes: number;
    componentCount: number;
}
export interface ForceHierarchyPair {
    source: number;
    target: number;
    distance: number;
}
export interface ForceHierarchyPlan {
    /** Body centers, in the same order as the input nodes. */
    x: Float64Array;
    y: Float64Array;
    offsetX: Float64Array;
    offsetY: Float64Array;
    ranks: Int32Array;
    rankPairs: ForceHierarchyPair[];
    orderPairs: ForceHierarchyPair[];
    horizontal: boolean;
    sign: 1 | -1;
    diagnostics: ForceHierarchyDiagnostics;
}
/**
 * Stable directed targets for the live simulation. Directed cycles are condensed
 * before ranking; bounded virtual tracks and alternating sweeps reduce avoidable
 * crossings. This plans positions, not a guarantee about arbitrary drawn routes.
 */
export declare function forceHierarchyPlan(graph: ForceLayoutGraph, options: ForceLayoutOptions): ForceHierarchyPlan;
