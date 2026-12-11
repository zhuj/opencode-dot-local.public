import type { Bounds } from "../contracts.js";
import type { TypedLayoutArrangement, TypedLayoutCell, TypedLayoutContext, TypedLayoutNode } from "./contracts.js";
export interface LayoutArc {
    source: string;
    target: string;
}
export declare const compareLayoutIds: (left: string, right: string) => number;
/** Invariant check for a value indexed from the same visible-node set. */
export declare function layoutValue<T>(map: ReadonlyMap<string, T>, id: string): T;
/** Read an index whose existence follows from the graph algorithm's bounds. */
export declare function layoutItem<T>(items: readonly T[], index: number): T;
/** Stable SCC condensation ranks. Cycles remain visible together instead of losing a root. */
export declare function graphRanks(nodeIds: readonly string[], arcs: readonly LayoutArc[]): {
    ranks: Map<string, number>;
    cycles: string[][];
};
/** Four bounded barycentric sweeps reorder within fixed bands without changing semantic ranks. */
export declare function crossingOrder(ids: readonly string[], bands: ReadonlyMap<string, number>, arcs: readonly LayoutArc[]): Map<string, number>;
export declare function hierarchyCells(context: TypedLayoutContext, arcs: readonly LayoutArc[], axis?: "right" | "down"): TypedLayoutArrangement;
/** Categorical bands are presentation only; they never manufacture a dependency or sequence. */
export declare function bandCells(context: TypedLayoutContext, band: (node: TypedLayoutNode) => number, axis?: "right" | "down", arcs?: readonly LayoutArc[]): TypedLayoutCell[];
/** Equal row/column cells are intentional: the common packer stacks occurrences by order. */
export declare function matrixCells(context: TypedLayoutContext, column: (node: TypedLayoutNode) => number, row: (node: TypedLayoutNode) => number, arcs?: readonly LayoutArc[]): TypedLayoutCell[];
export declare function uniqueNeighbors(context: TypedLayoutContext, id: string, allowed: (node: TypedLayoutNode) => boolean, accepts: (edge: TypedLayoutContext["edges"][number]) => boolean): TypedLayoutNode[];
/** Only a descriptor-declared rank/band axis may be folded. Matrix coordinates never enter here. */
export declare function typedLayerGroups(cells: readonly TypedLayoutCell[], axis: "row" | "column"): TypedLayoutCell[][];
/** The automatic target depends on measured members of the largest layer, not inferred relationships. */
export declare function typedLayerTarget(cells: readonly TypedLayoutCell[], envelopes: ReadonlyMap<string, Bounds>, axis: "row" | "column", spacing: number): number;
/** Stable contiguous shelves expand one rank at a time; later ranks never interleave with it. */
export declare function packTypedLayers(cells: readonly TypedLayoutCell[], envelopes: ReadonlyMap<string, Bounds>, axis: "row" | "column", spacing: number, target: number, check?: () => void): {
    positions: Map<string, Bounds>;
    wrappedLayers: number;
};
/** Re-measure the actual final placement, including protected/pinned occurrences. */
export declare function measureTypedLayerSpan(cells: readonly TypedLayoutCell[], envelopes: ReadonlyMap<string, Bounds>, axis: "row" | "column", target: number): {
    target: number;
    maximum: number;
    overflow: number;
};
