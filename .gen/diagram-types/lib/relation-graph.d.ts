import type { ObjectDefinition, ReadDocument, RelationKind, RelationNode, RelationsMode } from "./types.ts";
export interface InternalEdge {
    readonly index: number;
    readonly kind: RelationKind;
    readonly field: string;
    readonly fromKey: string;
    readonly toKey: string;
    readonly from: RelationNode;
    readonly to: RelationNode;
    readonly declaredType: string;
    /** The type that actually holds the target id, or null when the target does not exist. */
    readonly actualType: string | null;
    /** The number of types that hold the target id. */
    readonly targetOwners: number;
}
export interface RelationGraph {
    readonly edges: readonly InternalEdge[];
    /** Every object in the vault, indexed by its node key. */
    readonly nodes: ReadonlyMap<string, RelationNode>;
    /** The type of every node key the graph can name, including unresolved targets. */
    readonly nodeTypes: ReadonlyMap<string, string>;
    /** Every edge incident to a node, indexed by the node key. */
    readonly incident: ReadonlyMap<string, readonly InternalEdge[]>;
}
export interface RelationTraversal {
    readonly mode: RelationsMode;
    readonly direction: "incoming" | "outgoing" | "both";
    readonly kinds: ReadonlySet<RelationKind>;
    readonly depth: number;
}
export declare const nodeKey: (type: string, id: string) => string;
export interface Candidate {
    readonly edge: InternalEdge;
    readonly next: string;
    /** The endpoint a change to the other endpoint propagates to. */
    readonly affects: "from" | "to" | null;
    /** True when the walk followed the stored direction of the edge. */
    readonly forward: boolean;
}
/**
 * The edges that carry a change from a node. The neighbors mode follows the stored edge
 * direction; the impact mode follows the kind's impact direction, which for a usage
 * relation is the stored direction and for every other kind is its reverse.
 */
export declare function candidatesFor(graph: RelationGraph, key: string, traversal: RelationTraversal): Candidate[];
/**
 * Builds the relation graph from the source documents. The target type of an edge is
 * resolved against the objects that actually exist, because the model stores relation
 * targets as written and never checks that they name an object of the declared type.
 * A typed envelope ({targetType, targetId}) names its actual endpoint type, which
 * wins over the descriptor's declared type when ids overlap across types.
 */
export declare function buildRelationGraph(documents: readonly ReadDocument[], definitions: readonly ObjectDefinition[], excludeTarget?: (type: string, id: string) => boolean): RelationGraph;
