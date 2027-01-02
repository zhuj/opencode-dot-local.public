import type { EmbeddedChunk } from "../types.ts";
import type { EmbeddingProvider } from "./embeddings.ts";
import { type WhereFilter } from "./filter.ts";
import { Table } from "./table.ts";
export interface VectorIndexChunkOptions {
    /** Unicode code points per retrieval chunk. */
    readonly size?: number;
    /** Overlap fraction; 0.1 is ten percent. */
    readonly overlap?: number;
}
/** The regular-table layout preserves document/chunk identity and permits transactional foreign keys. */
export interface VectorRow {
    object_key: string;
    chunk_index: number;
    checksum: string;
    fingerprint: string;
    dimensions: number;
    start_offset: number;
    end_offset: number;
    chunk_text: string;
    vector: Uint8Array;
}
export interface VectorFreshnessColumns {
    readonly checksum: string;
    readonly fingerprint?: string;
    readonly dimensions?: string;
    readonly embeddingChecksum?: string;
}
export interface VectorIndexOptions<Row extends object> {
    readonly storage?: Table<VectorRow>;
    readonly indexName?: string;
    readonly sourceKey?: string;
    /** Omit to allow model changes to use a different dimension in the same derived table. */
    readonly dimensions?: number;
    readonly fingerprint?: string;
    readonly affects?: (updates: Partial<Row>) => boolean;
    readonly extractor?: (row: Row) => string;
    readonly embedder?: (text: string, purpose?: "query" | "document", signal?: AbortSignal) => Promise<Float32Array>;
    readonly provider?: EmbeddingProvider;
    readonly chunks?: VectorIndexChunkOptions;
    readonly freshness?: VectorFreshnessColumns;
    readonly orderBy?: readonly string[];
}
export interface VectorSearchResult<Row extends object> {
    readonly row: Row;
    readonly distance: number;
}
/**
 * The source row and the ranking metadata occupy separate namespaces. A source column may
 * legally be named like a ranking field, so the ranking is never merged into the source row.
 */
export interface VectorSearchRow<Row extends object> {
    readonly row: Row;
    readonly distance: number;
    readonly chunk_index: number;
    readonly start_offset: number;
    readonly end_offset: number;
    readonly chunk_text: string;
}
export interface PreparedVectorChunk {
    readonly chunk: EmbeddedChunk;
    readonly bytes: Buffer;
}
export interface VectorWriteMetadata {
    readonly checksum: string;
    readonly fingerprint: string;
}
export interface VectorSearchOptions {
    /** Filters apply to the source table, whose SQL alias is m. */
    readonly filter?: WhereFilter;
    readonly fingerprint?: string;
    readonly limit?: number;
}
/** sqlite-vec cosine scoring is exact; filtering and chunk reduction happen before top-N objects. */
export declare class VectorIndex<Row extends object> {
    readonly table: Table<Row>;
    readonly options: VectorIndexOptions<Row>;
    private vectorStorage;
    private mutationRevisions;
    readonly sourceKey: string;
    constructor(table: Table<Row>, options: VectorIndexOptions<Row>);
    get storage(): Table<VectorRow>;
    get tableName(): string;
    initialize(): void;
    needsUpdate(updates: Partial<Row>): boolean;
    text(row: Row): string;
    /** Provider calls finish before the caller enters a write transaction. */
    prepareRow(row: Row, signal?: AbortSignal): Promise<readonly PreparedVectorChunk[]>;
    prepareChunks(chunks: readonly EmbeddedChunk[]): PreparedVectorChunk[];
    metadataForRow(row: Row): VectorWriteMetadata;
    insertRow(row: Row, signal?: AbortSignal): Promise<void>;
    /**
     * Publishes the configured freshness markers next to the vectors they describe. The markers
     * are written through the source-only update path, because the ordinary source update hook
     * would delete the very vectors this insertion just wrote.
     */
    publishFreshness(id: string, prepared: readonly PreparedVectorChunk[], metadata: VectorWriteMetadata): void;
    /** Metadata freshness publication belongs to the enclosing source-table transaction. */
    replaceSync(id: string, prepared: readonly PreparedVectorChunk[], metadata: VectorWriteMetadata): void;
    delete(id: string): void;
    deleteSync(id: string): void;
    searchRows(vector: Float32Array, options?: VectorSearchOptions): VectorSearchRow<Row>[];
    searchIdByEmbedding(embedding: Float32Array, filter?: WhereFilter, limit?: number): VectorSearchResult<{
        id: string;
    }>[];
    searchIdByText(text: string, filter?: WhereFilter, limit?: number, signal?: AbortSignal): Promise<VectorSearchResult<{
        id: string;
    }>[]>;
    embedQuery(text: string, signal?: AbortSignal): Promise<Float32Array>;
    private embedMany;
    private chunkOptions;
    private defaultFingerprint;
    private rowKey;
    private get revisions();
    private assertSourceColumn;
}
export declare function validateVector(vector: Float32Array): void;
/** Store explicitly little-endian bytes, independently of the platform's typed-array byte order. */
export declare function vectorBytes(vector: Float32Array): Buffer;
export declare function prepareVectorChunks(chunks: readonly EmbeddedChunk[]): PreparedVectorChunk[];
