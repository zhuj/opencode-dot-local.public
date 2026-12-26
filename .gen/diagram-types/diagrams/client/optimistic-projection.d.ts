import type { ModelDocument, Operation, Profile } from "../contracts.js";
/** Local presentation only. Source validation and revision allocation belong to the server. */
export declare class OptimisticProjectionError extends Error {
    readonly code: "missing" | "collision" | "invalid";
    readonly objectId?: string | undefined;
    constructor(code: "missing" | "collision" | "invalid", message: string, objectId?: string | undefined);
}
export interface OptimisticAffected {
    entityIds: readonly string[];
    relationshipIds: readonly string[];
    viewIds: readonly string[];
    occurrences: readonly {
        viewId: string;
        id: string;
    }[];
}
export interface OptimisticGuard {
    path: readonly string[];
    value: unknown;
}
export interface OptimisticProjection {
    document: ModelDocument;
    affected: OptimisticAffected;
    guards: readonly OptimisticGuard[];
    writes: readonly (readonly string[])[];
}
export declare function optimisticValueAt(document: ModelDocument, path: readonly string[]): unknown;
export declare function optimisticValuesEqual(left: unknown, right: unknown): boolean;
export declare function optimisticGuardsMatch(document: ModelDocument, guards: readonly OptimisticGuard[]): boolean;
/** Working documents can differ while sharing a truthful source checksum. */
export declare function canRebaseOptimisticOperations(before: ModelDocument, latest: ModelDocument, operations: readonly Operation[], profile?: Profile): boolean;
export declare function optimisticPathsOverlap(left: readonly string[], right: readonly string[]): boolean;
/** A collection guard needs every added/removed member explained, not just one. */
export declare function optimisticGuardChangeExplained(document: ModelDocument, guard: OptimisticGuard, writes: readonly (readonly string[])[]): boolean;
/**
 * Copy-on-write operation preview. It deliberately neither parses the complete model nor
 * increments revision/checksum/generation. Only changed maps, objects and property bags are
 * copied; callers must treat documents and admitted operation values as immutable.
 * Query-backed membership is reconciled by the authoritative response.
 */
export declare function projectOptimisticOperations(document: ModelDocument, operations: readonly Operation[], profile?: Profile, options?: {
    allowObservedEffects?: boolean;
}): OptimisticProjection;
