import { type SearchReranker } from "../../../lib/search-rerank.ts";
import type { ChunkingConfig, EmbeddingConfig, EmbeddingProvider } from "../../../lib/types.ts";
import { type FileSearchDegradedReason } from "../../file-query-vector.ts";
import { type FileRefreshOptions, type FileRefreshReceipt } from "../../file-refresh-flights.ts";
import { type FileProviderState, type FileSearchRecovery } from "../../file-search-readiness.ts";
import type { ObjectReferenceProjection } from "../../object-references.ts";
import { ProgressFilesCache, type RefreshReceipt } from "./cache.ts";
import type { ProgressFilesConfig } from "./config.ts";
export declare const PROGRESS_FILES_SEARCH_MAX_LIMIT = 50;
/** Service settings the composition needs beyond the app config. */
export interface ProgressFilesServiceOptions {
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
export interface ProgressFilesReadOptions {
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
    readonly priority: string | null;
    readonly tags: readonly string[];
    readonly created: string | null;
    readonly updated: string | null;
    readonly valid: boolean;
    readonly ambiguous: boolean;
    readonly checksum: string;
}
interface ProgressFilesListOptions {
    readonly mode?: "index" | "source";
    readonly statuses?: readonly string[];
    readonly priorities?: readonly string[];
    readonly tags?: readonly string[];
    readonly limit?: number;
    readonly offset?: number;
}
interface ProgressFilesListPage {
    readonly records: readonly ListedRecord[];
    readonly total: number;
    readonly limit: number;
    readonly offset: number;
}
interface ProgressFilesSourcePage extends ProgressFilesListPage {
    readonly mode: "source";
    readonly indexState?: "not-indexed";
    readonly sourcePresent: boolean;
    readonly scanComplete: boolean;
    readonly scanTruncated: boolean;
    readonly scanIssueCount: number;
    readonly generation?: never;
    readonly staleDropped?: never;
}
interface ProgressFilesIndexedPage extends ProgressFilesListPage {
    readonly mode: "index";
    readonly generation: number;
    readonly staleDropped?: number;
    readonly scanComplete?: never;
}
type ProgressFilesListResult = ProgressFilesSourcePage | ProgressFilesIndexedPage;
export declare class ProgressFilesService {
    private readonly settings;
    private readonly options;
    private cache;
    private provider;
    private providerTask;
    private providerInitializationFailed;
    private closed;
    private readonly refreshFlights;
    constructor(settings: ProgressFilesConfig, options: ProgressFilesServiceOptions);
    get root(): string;
    get cachePath(): string;
    private get strict();
    private assertCacheAvailable;
    /** Opens the derived cache on first use. Absent source storage still opens the cache. */
    cacheFor(): Promise<ProgressFilesCache>;
    private embeddingProvider;
    providerFor(): Promise<EmbeddingProvider | undefined>;
    fingerprintFor(provider: EmbeddingProvider): string;
    providerState(): FileProviderState;
    indexStatus(): Promise<Record<string, unknown>>;
    list(request: ProgressFilesListOptions): Promise<ProgressFilesListResult>;
    private sourcePage;
    private filterScan;
    /** Confined, checksum-verified read of one record. */
    read(request: ProgressFilesReadOptions): Promise<ObjectReferenceProjection & {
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
        readonly priorities?: readonly string[];
        readonly tags?: readonly string[];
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
    /** Health inspection must not initialize or download an embedding model. */
    fingerprintIfProvider(): Promise<string | undefined>;
    /** Reconcile the derived cache and report the mode that supplied this receipt. */
    refreshIndex(options: FileRefreshOptions): Promise<FileRefreshReceipt<RefreshReceipt>>;
    private refresh;
    settingsSafe(): ProgressFilesConfig;
    close(): Promise<void>;
}
export {};
