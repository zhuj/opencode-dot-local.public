import type { Column } from "./column.ts";
import type { Database } from "./database.ts";
import type { WhereFilter } from "./filter.ts";
import { FTSIndex, type FTSIndexOptions } from "./fts-index.ts";
import { MutationRevisions, type PreparedMutation } from "./prepared-mutation.ts";
import { Table } from "./table.ts";
import { VectorIndex, type VectorIndexOptions, type VectorSearchResult } from "./vector-index.ts";
export interface IndexedTableOptions<Row extends object> {
    readonly primaryKey?: string | readonly string[];
    readonly constraints?: readonly string[];
    readonly withoutRowid?: boolean;
    readonly vector?: VectorIndexOptions<Row>;
    readonly fts?: FTSIndexOptions<Row>;
}
type TableKey<Row extends object> = Parameters<Table<Row>["readSync"]>[0];
/**
 * Synchronous CRUD updates FTS and invalidates affected vectors. Prepared mutations
 * additionally compute embeddings before committing; no provider work runs in SQLite transactions.
 */
export declare abstract class IndexedTable<Row extends object> extends Table<Row> {
    readonly vectorIndex: VectorIndex<Row> | undefined;
    readonly ftsIndex: FTSIndex<Row> | undefined;
    private mutationRevisions;
    protected constructor(database: Database, columns: readonly Column[], options?: IndexedTableOptions<Row>);
    initialize(): void;
    get revisions(): MutationRevisions;
    insertSync(key: TableKey<Row>, row: Partial<Row>): void;
    updateSync(key: TableKey<Row>, updates: Partial<Row>): void;
    deleteSync(key: TableKey<Row>): boolean;
    sync(id: string, updates: Partial<Row>, signal?: AbortSignal): Promise<void>;
    prepareIndexRepair(id: string, signal?: AbortSignal): Promise<PreparedMutation<void>>;
    prepareCreate(raw: Partial<Row>, signal?: AbortSignal): Promise<PreparedMutation<Row>>;
    prepareUpdate(id: string, updates: Partial<Row>, signal?: AbortSignal): Promise<PreparedMutation<void>>;
    prepareUpsert(id: string, updates: Partial<Row>, overwrite?: boolean, signal?: AbortSignal): Promise<PreparedMutation<boolean>>;
    prepareDelete(id: string, signal?: AbortSignal): PreparedMutation<boolean>;
    text(row: Row): string;
    searchIdByEmbedding(embedding: Float32Array, filter?: WhereFilter, limit?: number): VectorSearchResult<{
        id: string;
    }>[];
    searchIdByText(text: string, filter?: WhereFilter, limit?: number, signal?: AbortSignal): Promise<VectorSearchResult<{
        id: string;
    }>[]>;
    searchByEmbedding(embedding: Float32Array, filter?: WhereFilter, limit?: number): VectorSearchResult<Row>[];
    searchByText(text: string, filter?: WhereFilter, limit?: number, signal?: AbortSignal): Promise<VectorSearchResult<Row>[]>;
    searchFTS(query: string, filter?: WhereFilter, limit?: number): import("./fts-index.ts").FTSResult[];
    hybridSearch(text: string, filter?: WhereFilter, top?: number, limit?: number, alpha?: number, signal?: AbortSignal): Promise<{
        row: Row;
        distance: number;
        rank?: number;
        combined: number;
    }[]>;
    private snapshot;
    private prepareIndices;
    private writeManualFts;
    private rowId;
    private identityColumn;
    private assertStableIdentity;
}
export {};
