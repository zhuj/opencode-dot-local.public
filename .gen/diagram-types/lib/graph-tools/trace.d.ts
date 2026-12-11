import { type ObjectRef } from "../model/index.ts";
export type TraceDirection = "outgoing" | "incoming";
export interface TraceLink {
    readonly id: string;
    readonly source: ObjectRef;
    readonly target: ObjectRef;
}
export interface TracePath {
    readonly target: ObjectRef;
    /** Ordered from the requested root, independently of the stored edge direction. */
    readonly path: readonly ObjectRef[];
    readonly edgeIds: readonly string[];
}
export interface TraceBoundary {
    readonly ref: ObjectRef;
    readonly direction: TraceDirection;
    readonly reason: "depth" | "nodes" | "edges" | "inspection" | "blocked";
}
export interface TraceIndex<Node extends ObjectRef, Edge extends TraceLink> {
    resolve(ref: ObjectRef): Node | undefined;
    adjacent(ref: ObjectRef, direction: TraceDirection): readonly Edge[];
}
/**
 * Index once, then visit only incident edges. The caller supplies all relation semantics;
 * an edge may be traversable in one direction without authorizing the reverse traversal.
 * Identities must already be resolved or represented by explicit ambiguity placeholders.
 */
export declare function createTraceIndex<Node extends ObjectRef, Edge extends TraceLink>(nodes: readonly Node[], edges: readonly Edge[], canTraverse?: (edge: Edge, direction: TraceDirection) => boolean, signal?: AbortSignal): TraceIndex<Node, Edge>;
export interface BoundedTraceOptions<Node extends ObjectRef> {
    readonly directions: readonly TraceDirection[];
    readonly depth: number;
    readonly maxNodes: number;
    readonly maxEdges: number;
    readonly maxInspectedEdges: number;
    /** False retains a visible boundary node but never traverses through it. */
    readonly canExpand?: (node: Node) => boolean;
    readonly signal?: AbortSignal;
}
export interface DirectionTrace {
    readonly refs: readonly ObjectRef[];
    readonly paths: readonly TracePath[];
    readonly complete: boolean;
}
export interface BoundedTrace<Node extends ObjectRef, Edge extends TraceLink> {
    readonly nodes: readonly Node[];
    readonly edges: readonly Edge[];
    readonly directions: Readonly<Record<TraceDirection, DirectionTrace>>;
    readonly frontier: readonly TraceBoundary[];
    readonly inspectedEdges: number;
}
/**
 * Independent breadth-first traversals share a bounded output, never their visited sets.
 * Alternating incident edges gives both directions access to a shared budget. Node,
 * edge and inspection limits are enforced while expanding, not after building a closure.
 */
export declare function boundedTrace<Node extends ObjectRef, Edge extends TraceLink>(index: TraceIndex<Node, Edge>, root: ObjectRef, options: BoundedTraceOptions<Node>): BoundedTrace<Node, Edge>;
