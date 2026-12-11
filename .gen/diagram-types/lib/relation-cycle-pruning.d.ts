import { type Candidate, type RelationGraph, type RelationTraversal } from "./relation-graph.ts";
export declare function candidateAdjacency(graph: RelationGraph, distances: ReadonlyMap<string, number>, traversal: RelationTraversal): Map<string, Candidate[]>;
/** Keeps only edges that can belong to a directed cycle, using iterative Tarjan SCCs. */
export declare function directedCycleEdges(adjacency: ReadonlyMap<string, readonly Candidate[]>): Set<number>;
/** Keeps only non-bridge edges using an iterative low-link walk of the neighbor graph. */
export declare function undirectedCycleEdges(adjacency: ReadonlyMap<string, readonly Candidate[]>): Set<number>;
