import type { EdgeType, Properties } from "./contracts.js";
/** Placement follows relationship semantics, not the choice of line markers. */
export declare function isFlexibleHierarchyEdge(type: EdgeType, properties: Properties): boolean;
type PlacementEdge = {
    source: string;
    target: string;
};
interface CondensedComponent {
    readonly id: string;
    readonly hardRank: number;
}
interface FlexibleHierarchy {
    /** Longest-path ranks of the directed condensation in the active flow direction. */
    readonly components: readonly CondensedComponent[];
    readonly edges: readonly PlacementEdge[];
    readonly preferredRoots?: readonly string[];
    readonly reverse?: boolean;
}
/** Use (hard rank, flexible depth) to orient placement arcs without introducing cycles. */
export declare function orientFlexibleHierarchyEdges(input: FlexibleHierarchy): PlacementEdge[];
export {};
