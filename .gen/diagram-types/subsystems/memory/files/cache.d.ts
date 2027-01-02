import { type SearchReranker } from "../../../lib/search-rerank.ts";
import { Database } from "../../../lib/sqlite/database.ts";
import { IndexedTable } from "../../../lib/sqlite/index-table.ts";
import { Table } from "../../../lib/sqlite/table.ts";
import { VectorIndex } from "../../../lib/sqlite/vector-index.ts";
import type { ChunkingConfig, EmbeddingProvider } from "../../../lib/types.ts";
import type { FileDocumentCounts } from "../../file-search-readiness.ts";
import type { MemoryFilesConfig } from "./config.ts";
export interface DocumentRow {
    document_key: string;
    path: string;
    entry_id: string | null;
    title: string | null;
    status: string | null;
    category: string | null;
    confidence: string | null;
    note: number;
    tags: string | null;
    exact_tags: string | null;
    created: string | null;
    updated: string | null;
    checksum: string;
    body: string;
    raw: string;
    valid: number;
    ambiguous: number;
    embedding_fingerprint: string | null;
    embedding_checksum: string | null;
    embedding_dimensions: number | null;
    embedding_chunks: number;
}
/** Only invalid rows need parsing again; issue details come from checksum-verified source bytes. */
export declare function memoryRowPresentation(row: DocumentRow, source: Buffer): {
    documentKind: "note" | "record";
    valid: boolean;
    ambiguous: boolean;
    issues: import("./records.ts").ParseIssue[];
    issuesOmitted: number;
};
declare class MemoryFilesTable extends IndexedTable<DocumentRow> {
    readonly tableName = "memory_files";
    constructor(database: Database);
    initialize(): void;
    keys(): string[];
    statistics(activeFingerprint?: string): {
        documents: number;
        embedded: number;
        pendingEmbeddings: number;
        documentCounts: FileDocumentCounts;
    };
}
interface ScanStateRow {
    singleton: number;
    generation: number;
    last_complete_generation: number;
    last_scan_millis: number | null;
}
declare class ScanStateTable extends Table<ScanStateRow> {
    readonly tableName = "scan_state";
    constructor(database: Database);
    initialize(): void;
    state(): ScanStateRow;
    bump(complete: boolean): ScanStateRow;
}
declare class BindingTable extends Table<{
    singleton: number;
    source_root: string;
    source_id: string;
}> {
    readonly tableName = "memory_files_binding";
    constructor(database: Database);
    initializeScoped(sourceRoot: string): void;
}
declare class ScanIssuesTable extends Table<{
    path: string;
    code: string;
    message: string;
}> {
    readonly tableName = "scan_issues";
    constructor(database: Database);
    replaceAll(issues: readonly {
        path: string;
        code: string;
        message: string;
    }[]): void;
}
export declare class MemoryFilesCacheDatabase extends Database {
    private readonly fileConfig;
    readonly documents: MemoryFilesTable;
    readonly vectors: VectorIndex<DocumentRow>;
    readonly state: ScanStateTable;
    readonly binding: BindingTable;
    readonly issues: ScanIssuesTable;
    constructor(fileConfig: MemoryFilesConfig, driver: "better-sqlite3" | "bun");
    protected initializeSchema(): void;
    private assertCacheOwnership;
}
/** Fingerprint covering the provider model, chunking parameters and the projection version. */
export declare function memoryFilesFingerprint(provider: EmbeddingProvider, chunking: ChunkingConfig): string;
export interface RefreshReceipt {
    readonly generation: number;
    readonly complete: boolean;
    readonly discovered: number;
    readonly indexed: number;
    readonly embedded: number;
    readonly pendingEmbeddings: number;
    readonly ambiguousIds: readonly string[];
    readonly issues: readonly {
        path: string;
        code: string;
        message: string;
    }[];
    readonly scanCompleteGeneration: number;
}
/** Owns the derived cache. Reads and writers go through this seam; the source never sees it. */
export declare class MemoryFilesCache {
    private readonly config;
    private readonly searchConfig;
    readonly sqlitePath: string;
    private readonly database;
    private readonly routeBinding;
    private readonly sourceBinding;
    private readonly embeddingDocumentLimit;
    private closed;
    private embeddingBusy;
    constructor(config: MemoryFilesConfig, driver: "better-sqlite3" | "bun", searchConfig: {
        readonly fulltextWeight: number;
        readonly semanticWeight: number;
        readonly rrfK: number;
    }, sharedEmbeddingDocumentLimit?: number);
    private verifyStorage;
    get generation(): number;
    scanIssues(): readonly {
        path: string;
        code: string;
        message: string;
    }[];
    statistics(fingerprint?: string): {
        documents: number;
        embedded: number;
        pendingEmbeddings: number;
        issues: number;
        generation: number;
        lastCompleteGeneration: number;
        lastScanMillis: number | null;
        documentCounts: FileDocumentCounts;
    };
    private upsertScan;
    refresh(options: {
        readonly withEmbeddings?: boolean;
        readonly provider?: EmbeddingProvider;
        readonly chunking?: ChunkingConfig;
        readonly signal?: AbortSignal;
    }): Promise<RefreshReceipt>;
    private replaceEmbeddingsIfCurrent;
    private embeddingProviderHolder;
    /** Lazily resolve the configured provider; null when disabled upstream. */
    embeddingProviderFor(): Promise<EmbeddingProvider | undefined>;
    setEmbeddingProvider(provider: EmbeddingProvider | undefined): void;
    embeddingsInFlight(): boolean;
    private buildFilter;
    private lexical;
    /** Re-reads each candidate against the source and drops anything whose checksum no longer matches. */
    private revalidate;
    search(request: {
        readonly query: string;
        readonly mode: "fulltext" | "semantic" | "hybrid";
        readonly limit: number;
        readonly statuses?: readonly string[];
        readonly categories?: readonly string[];
        readonly tags?: readonly string[];
        readonly recordsOnly?: boolean;
        readonly queryVector?: Float32Array;
        readonly fingerprint?: string;
        readonly allowLexicalFallback?: boolean;
        readonly rerank?: {
            readonly scorer: SearchReranker;
            readonly maxLimit: number;
            readonly signal?: AbortSignal;
        };
    }): Promise<{
        readonly hits: readonly Record<string, unknown>[];
        readonly effectiveMode: "fulltext" | "semantic" | "hybrid";
        readonly degraded: boolean;
        readonly generation: number;
        readonly staleDropped: number;
        readonly reranking?: {
            readonly applied: boolean;
            readonly candidates: number;
        };
    }>;
    /** Raw read-only SQL access through the derived cache connection. Intended for service-internal projections. */
    queryRows<T extends object>(sql: string, values?: readonly (string | number)[]): T[];
    queryOne<T extends object>(sql: string, values?: readonly (string | number)[]): T | undefined;
    readById(id: string): string[];
    getDocument(key: string): DocumentRow | undefined;
    close(): void;
}
export {};
