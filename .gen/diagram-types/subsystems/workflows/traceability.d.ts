import type { ObjectFacade } from "../../lib/types.ts";
import { type WorkItem } from "../progress/schemas.ts";
import { type IntentTarget, type WorkIntentReference, type WorkIntentRole } from "./contracts.ts";
export interface TraceabilityFinding {
    readonly code: string;
    readonly message: string;
    readonly referenceId?: string;
    readonly workId?: string;
    readonly target?: IntentTarget;
    readonly path?: string;
}
export interface IntentReferenceInspection {
    readonly reference: WorkIntentReference;
    readonly state: "resolved" | "changed" | "retired" | "missing" | "partial" | "unverified" | "ambiguous" | "unavailable";
    readonly source?: {
        readonly type: string;
        readonly id: string;
        readonly title: string;
        readonly path: string;
        readonly checksum: string;
    };
    readonly findings: readonly TraceabilityFinding[];
}
export declare function intentReferenceDiagnostics(references: readonly WorkIntentReference[]): TraceabilityFinding[];
/** Reference identity persists through refreshes; a different relation receives a new identity. */
export declare function withIntentRefs(item: WorkItem, refs: readonly WorkIntentReference[]): WorkItem;
export declare function inspectIntentReference(facade: ObjectFacade, reference: WorkIntentReference, signal?: AbortSignal): Promise<IntentReferenceInspection>;
export declare function inspectIntentReferences(facade: ObjectFacade, refs: readonly WorkIntentReference[], signal?: AbortSignal): Promise<{
    references: IntentReferenceInspection[];
    findings: TraceabilityFinding[];
    complete: boolean;
    coverageEstablished: false;
}>;
/** Validate new links inside the writer operation. External edits can still race across files. */
export declare function guardIntentReferences(facade: ObjectFacade, refs: readonly WorkIntentReference[], signal?: AbortSignal): Promise<void>;
export declare function inspectWorkTraceability(facade: ObjectFacade, id: string, signal?: AbortSignal): Promise<{
    references: IntentReferenceInspection[];
    findings: TraceabilityFinding[];
    complete: boolean;
    coverageEstablished: false;
    id: string;
    path: string;
    checksum: string;
    consistency: string;
}>;
export declare function reverseIntentReferences(facade: ObjectFacade, request: {
    readonly target: IntentTarget;
    readonly role?: WorkIntentRole;
    readonly limit?: number;
    readonly offset?: number;
}, signal?: AbortSignal): Promise<{
    target: IntentReferenceInspection;
    items: {
        id: string;
        title: string;
        status: string;
        path: string;
        checksum: string;
        references: readonly WorkIntentReference[];
    }[];
    findings: TraceabilityFinding[];
    complete: boolean;
    coverageEstablished: false;
    source: {
        limit: number;
        offset: number;
        total: number | null;
        observedCount: number;
        continuation: {
            offset: number;
        } | null;
        issues: readonly import("../../lib/types.ts").SyncIssue[];
    };
    consistency: string;
}>;
