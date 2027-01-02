export interface FileDocumentCounts {
    readonly total: number;
    /** Valid, unambiguous records; memory notes are excluded. */
    readonly records: number;
    readonly notes: number;
    readonly invalid: number;
    readonly ambiguous: number;
    /** Existing embedding accounting includes valid, unambiguous notes. */
    readonly embeddingEligible: number;
}
export type FileProviderState = "disabled" | "uninitialized" | "initializing" | "ready" | "failed";
export declare function sourceDocumentCounts(documents: readonly {
    readonly id: string | null;
    readonly valid: boolean;
    readonly note?: boolean;
}[]): FileDocumentCounts;
/** Describe observations without initializing models or treating coverage as queued work. */
export declare function fileSearchReadiness(input: {
    readonly strictReadOnly: boolean;
    readonly providerState: FileProviderState;
    readonly counts: FileDocumentCounts;
    readonly generation?: number;
    readonly lastCompleteGeneration?: number;
    readonly lastScanMillis?: number | null;
    readonly sourceComplete?: boolean;
    readonly fingerprintValidated: boolean;
    readonly embedded?: number;
    readonly pendingEmbeddings?: number;
}): {
    lexical: {
        available: boolean;
        state: "disabled-by-profile" | "incomplete-observation" | "indexed" | "not-indexed";
        indexedDocuments: number | null;
        sourceComplete: boolean | null;
        lastScanMillis: number | null;
        freshness: "returned-hits-revalidated" | "source-observation";
    };
    semantic: {
        providerState: FileProviderState;
        disabledByProfile: boolean;
        inferenceAssessed: boolean;
        coverage: {
            eligibleDocuments: number;
            coveredDocuments: number | null;
            missingDocuments: number | null;
            validated: boolean;
            state: "complete" | "empty" | "missing" | "partial" | "unverified";
            accounting: "valid-unambiguous-documents";
            meaning: string;
        };
    };
};
export type FileRefreshTool = "memory_files_refresh" | "progress_files_refresh";
export interface FileSearchRecovery {
    readonly tool: FileRefreshTool;
    readonly arguments: {
        readonly embeddings?: true;
    };
}
/** A source observation can prove there is nothing to rank, not that the index is ready. */
export declare function emptySourceSearch(scan: {
    complete: boolean;
    documents: readonly unknown[];
}): {
    readonly hits: readonly [];
    readonly effectiveMode: "fulltext";
    readonly degraded: false;
    readonly generation: 0;
    readonly staleDropped: 0;
    readonly indexState: "not-indexed";
    readonly scanComplete: true;
} | undefined;
export declare function assertFileIndexReady(generation: number, refreshTool: FileRefreshTool): void;
