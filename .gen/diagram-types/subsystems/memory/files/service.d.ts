import { type SearchReranker } from "../../../lib/search-rerank.ts";
import type { ChunkingConfig, EmbeddingConfig, EmbeddingProvider } from "../../../lib/types.ts";
import { type FileSearchDegradedReason } from "../../file-query-vector.ts";
import { type FileRefreshOptions, type FileRefreshReceipt } from "../../file-refresh-flights.ts";
import { type FileProviderState, type FileSearchRecovery } from "../../file-search-readiness.ts";
import type { ObjectReferenceProjection } from "../../object-references.ts";
import { MemoryFilesCache, type RefreshReceipt } from "./cache.ts";
import type { MemoryFilesConfig } from "./config.ts";
import { type ParseIssue } from "./records.ts";
export declare const MEMORY_FILES_SEARCH_MAX_LIMIT = 50;
/** Service settings the composition needs beyond the app config. */
export interface MemoryFilesServiceOptions {
    readonly projectRoot: string;
    readonly embeddings: EmbeddingConfig;
    readonly chunking: ChunkingConfig;
    readonly maxEmbeddingDocumentsPerRefresh?: number;
    readonly search: {
        readonly fulltextWeight: number;
        readonly semanticWeight: number;
        readonly rrfK: number;
    };
    /** When true, the derived cache is never opened (strict read-only hosts). */
    readonly strictReadOnly?: boolean;
    readonly driver?: "better-sqlite3" | "bun";
    /** Test seam: inject a deterministic embedding provider instead of building one. */
    readonly embeddingProvider?: EmbeddingProvider;
    readonly searchReranker?: SearchReranker;
}
export interface MemoryFilesReadOptions {
    readonly id?: string;
    readonly path?: string;
    readonly maxBytes?: number;
    readonly expectedChecksum?: string;
}
export interface ListedRecord {
    readonly path: string;
    readonly id: string | null;
    readonly title: string | null;
    readonly status: string | null;
    readonly category: string | null;
    readonly confidence: string | null;
    readonly note: boolean;
    readonly tags: readonly string[];
    readonly created: string | null;
    readonly updated: string | null;
    readonly valid: boolean;
    readonly ambiguous: boolean;
    readonly checksum: string;
    readonly documentKind: "record" | "note";
    readonly issues: readonly ParseIssue[];
    readonly issuesOmitted: number;
}
export declare class MemoryFilesService {
    private readonly settings;
    private readonly options;
    private cache;
    private provider;
    private providerTask;
    private providerInitializationFailed;
    private closed;
    private readonly refreshFlights;
    constructor(settings: MemoryFilesConfig, options: MemoryFilesServiceOptions);
    get root(): string;
    get cachePath(): string;
    private get strict();
    private assertCacheAvailable;
    /** Opens the derived cache on first use. Absent source storage still opens the cache. */
    cacheFor(): Promise<MemoryFilesCache>;
    private embeddingProvider;
    providerFor(): Promise<EmbeddingProvider | undefined>;
    fingerprintFor(provider: EmbeddingProvider): string;
    providerState(): FileProviderState;
    indexStatus(): Promise<Record<string, unknown>>;
    list(request: {
        readonly statuses?: readonly string[];
        readonly categories?: readonly string[];
        readonly tags?: readonly string[];
        readonly recordsOnly?: boolean;
        readonly limit?: number;
        readonly offset?: number;
    }): Promise<{
        readonly records: readonly ListedRecord[];
        readonly total: number;
        readonly limit: number;
        readonly offset: number;
        readonly generation: number | undefined;
        readonly staleDropped?: number;
        readonly scanComplete?: boolean;
    }>;
    private filterScan;
    /** Confined, checksum-verified read of one record. */
    read(request: MemoryFilesReadOptions): Promise<ObjectReferenceProjection & {
        readonly path: string;
        readonly id: string | null;
        readonly title: string | null;
        readonly content: string;
        readonly checksum: string;
        readonly truncated: boolean;
        readonly bytes: number;
        readonly returnedBytes: number;
    }>;
    private resolveId;
    context(request: {
        readonly id?: string;
        readonly statuses?: readonly string[];
        readonly maxRecords?: number;
        readonly maxBytes?: number;
    }): Promise<Record<string, unknown>>;
    search(request: {
        readonly query: string;
        readonly mode?: "fulltext" | "semantic" | "hybrid";
        readonly statuses?: readonly string[];
        readonly categories?: readonly string[];
        readonly tags?: readonly string[];
        readonly recordsOnly?: boolean;
        readonly limit?: number;
        readonly allowLexicalFallback?: boolean;
        readonly rerank?: boolean;
        readonly signal?: AbortSignal;
    }): Promise<{
        readonly hits: readonly Record<string, unknown>[];
        readonly effectiveMode: "fulltext" | "semantic" | "hybrid";
        readonly degraded: boolean;
        readonly degradedReason?: FileSearchDegradedReason;
        readonly recovery?: FileSearchRecovery;
        readonly generation: number;
        readonly staleDropped: number;
        readonly reranking?: {
            readonly applied: boolean;
            readonly candidates: number;
        };
        readonly indexState?: "not-indexed";
        readonly scanComplete?: boolean;
    }>;
    /** Regenerate the index.md entries/recent blocks for all folders and the derived cache. */
    refreshAll(withEmbeddings?: boolean, signal?: AbortSignal): Promise<Record<string, unknown>>;
    /** Health inspection must not initialize or download an embedding model. */
    fingerprintIfProvider(): Promise<string | undefined>;
    /** Reconcile the derived cache and report the mode that supplied this receipt. */
    refreshIndex(options: FileRefreshOptions): Promise<FileRefreshReceipt<RefreshReceipt>>;
    private refresh;
    settingsSafe(): MemoryFilesConfig;
    close(): Promise<void>;
}
