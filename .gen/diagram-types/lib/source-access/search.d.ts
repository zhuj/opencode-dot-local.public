import type { ReadDocument, SearchHit, SearchMode, SearchRequest, SyncIssue } from "../types.ts";
interface SourceSearchResultInput {
    readonly documents: readonly ReadDocument[];
    readonly request: SearchRequest;
    readonly requestedMode: SearchMode;
    readonly complete: boolean;
    readonly observedCount: number;
    readonly issues: readonly SyncIssue[];
    readonly recoveryCode: "SOURCE_ONLY" | "CAPABILITY_STARTING" | "CAPABILITY_FAILED" | "DERIVED_SEARCH_FAILED" | "INDEX_NOT_READY" | "SEMANTIC_INDEX_NOT_READY";
    readonly signal?: AbortSignal;
}
export declare function validateSourceSearchQuery(query: string): void;
export declare function searchSourceDocuments({ documents, request, requestedMode, complete, observedCount, issues, recoveryCode, signal, }: SourceSearchResultInput): Promise<{
    mode: "source";
    requestedMode: SearchMode;
    hits: SearchHit[];
    indexGeneration: null;
    complete: boolean;
    observedCount: number;
    issues: readonly SyncIssue[];
    recovery: {
        state: "degraded";
        code: "CAPABILITY_FAILED" | "CAPABILITY_STARTING" | "DERIVED_SEARCH_FAILED" | "INDEX_NOT_READY" | "SEMANTIC_INDEX_NOT_READY" | "SOURCE_ONLY";
    };
}>;
export {};
