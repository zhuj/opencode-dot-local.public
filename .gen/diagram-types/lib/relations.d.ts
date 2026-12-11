import { type RelationCycle } from "./relation-cycles.ts";
import { type InternalEdge, type RelationGraph, type RelationTraversal } from "./relation-graph.ts";
import type { AffectedObject, RelationEdge, RelationFinding, RelationKind, RelationNode } from "./types.ts";
export interface DiscoveredEdge {
    readonly edge: InternalEdge;
    readonly affects: "from" | "to" | null;
    /** True when the walk followed the stored direction of the edge. */
    readonly forward: boolean;
    readonly distance: number;
    /** The node the walk moved toward, which is the endpoint a type filter applies to. */
    readonly nextKey: string;
}
export interface GraphWalk {
    /** The edges the walk discovered, in discovery order. */
    readonly discovered: readonly DiscoveredEdge[];
    /** The nodes the walk reached, with the path that reached them. */
    readonly reached: readonly {
        readonly key: string;
        readonly node: RelationNode;
        readonly distance: number;
        readonly kind: RelationKind;
        readonly via: readonly RelationNode[];
    }[];
    /** The cycles the walk found. */
    readonly cycles: readonly RelationCycle[];
}
/**
 * Walks the graph breadth-first, so a node is reached once at its shortest distance.
 */
export declare function walkGraph(graph: RelationGraph, root: RelationNode, traversal: RelationTraversal): GraphWalk;
/** The link defects the model does not prevent, reported instead of hidden. */
export declare function relationFindings(edges: readonly InternalEdge[], cycles: readonly RelationCycle[]): RelationFinding[];
/** The affected set a walk produced, in the order the walk reached it. */
export declare function affectedObjects(reached: readonly {
    readonly key: string;
    readonly node: RelationNode;
    readonly distance: number;
    readonly kind: RelationKind;
    readonly via: readonly RelationNode[];
}[]): AffectedObject[];
export type { RelationEdge };
