import { type ObjectRef } from "../../lib/model/index.ts";
import type { ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
export type ObjectTraceMode = "purpose" | "tests" | "both";
export interface ObjectTraceRequest extends ObjectRef {
    readonly mode?: ObjectTraceMode;
    readonly depth?: number;
    readonly maxNodes?: number;
    readonly maxEdges?: number;
    readonly includeRetired?: boolean;
}
export interface TraceNode extends ObjectRef {
    readonly title: string;
    readonly summary: string;
    readonly role: string;
    readonly state: "resolved" | "partial" | "retired" | "missing" | "ambiguous" | "unavailable";
    readonly source?: {
        readonly path: string;
        readonly checksum: string;
    };
    /** Conflicting observations are never silently resolved; at most ten locations are shown. */
    readonly candidates?: readonly {
        readonly path: string;
        readonly checksum: string;
    }[];
}
export interface TraceEdge {
    readonly id: string;
    /** The authored relation holder; stored direction always points toward its purpose. */
    readonly source: ObjectRef;
    readonly target: ObjectRef;
    readonly field: string;
    readonly role: string;
    readonly label: string;
}
export interface TraceSection {
    readonly results: readonly ObjectRef[];
    readonly paths: readonly {
        readonly target: ObjectRef;
        readonly path: readonly ObjectRef[];
        readonly edgeIds: readonly string[];
    }[];
    readonly complete: boolean;
}
export interface TraceFrontier {
    readonly ref: ObjectRef;
    readonly direction: "purpose" | "tests";
    readonly reason: "depth" | "nodes" | "edges" | "inspection" | "source" | "unresolved" | "retired";
}
export interface TraceDiagnostic {
    readonly code: string;
    readonly message: string;
    readonly ref?: ObjectRef;
    readonly field?: string;
    readonly path?: string;
}
export interface TraceFileBinding {
    readonly origin: ObjectRef;
    readonly root: "project";
    readonly path: string;
    readonly role: "test";
    readonly symbol?: string;
}
export interface TraceCitation {
    readonly origin: ObjectRef;
    readonly id: string;
    readonly kind: "test-result";
    readonly source: {
        readonly root: "project";
        readonly path: string;
        readonly locator?: string;
    };
    readonly description: string;
    readonly recordedAt?: string;
}
export interface ObjectTraceResult {
    readonly root: TraceNode;
    readonly mode: ObjectTraceMode;
    readonly nodes: readonly TraceNode[];
    readonly edges: readonly TraceEdge[];
    readonly purpose: TraceSection;
    readonly testing: TraceSection & {
        readonly tests: readonly ObjectRef[];
        readonly files: readonly TraceFileBinding[];
        readonly citations: readonly TraceCitation[];
    };
    readonly frontier: readonly TraceFrontier[];
    readonly diagnostics: readonly TraceDiagnostic[];
    readonly complete: boolean;
    readonly source: {
        readonly complete: boolean;
        readonly observedAt: string;
        readonly consistency: "non-transactional";
        readonly observedNodes: number;
    };
    readonly limits: {
        readonly depth: number;
        readonly maxNodes: number;
        readonly maxEdges: number;
        readonly maxInspectedEdges: number;
    };
    readonly stats: {
        readonly inspectedEdges: number;
        readonly returnedNodes: number;
        readonly returnedEdges: number;
    };
    /** Linkage and historical citations are never a test execution assessment. */
    readonly executionAssessed: false;
}
/** Matching a type name alone cannot authorize application semantics for a custom schema. */
export declare function traceAvailableTypes(definitions: readonly ObjectDefinition[]): readonly string[];
/** Fresh, source-authoritative linkage. No index cache, prose inference or execution claims. */
export declare function traceObjects(facade: Pick<ObjectFacade, "definitions" | "sourceGraph">, request: ObjectTraceRequest, signal?: AbortSignal): Promise<ObjectTraceResult>;
