import { type InternalEdge, type RelationGraph, type RelationTraversal } from "./relation-graph.ts";
/** A closed walk that repeats a node, with the edges that close it. */
export interface RelationCycle {
    readonly edges: readonly InternalEdge[];
    readonly node: string;
}
/**
 * Finds the genuine cycles within the hop budget.
 *
 * A cycle is reported when the walk can go around it within the budget: the walk
 * reaches a node of the cycle at distance d, and going around a cycle of length L
 * costs L more hops, so the cycle is reported when d + L stays within the depth.
 *
 * Directed cycles share one reverse BFS per reachable start. Bidirectional neighbors
 * remove bridges first, then use a bounded BFS that excludes the first edge. This
 * distinguishes cycles from retracing and avoids path searches through acyclic regions.
 */
export declare function findCycles(graph: RelationGraph, rootKey: string, traversal: RelationTraversal): RelationCycle[];
