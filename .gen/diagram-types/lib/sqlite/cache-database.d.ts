import type { FrameworkConfig, SyncIssue } from "../types.ts";
import { Database } from "./database.ts";
import { IndexedTable } from "./index-table.ts";
import { Table } from "./table.ts";
import { VectorIndex, type VectorRow } from "./vector-index.ts";
export interface MetadataRow {
    object_key: string;
    object_type: string;
    id: string;
    name: string;
    title: string;
    path: string;
    checksum: string;
    json: string;
    raw: string;
    body: string;
    embedding_fingerprint: string | null;
    embedding_checksum: string | null;
    embedding_dimensions: number | null;
    embedding_chunks: number;
}
/** Canonical JSON retains exact JavaScript strings; the other TEXT columns are search projections. */
declare class ObjectMetadataTable extends IndexedTable<MetadataRow> {
    readonly tableName = "object_meta";
    constructor(database: Database);
    initialize(): void;
    keys(): string[];
    statistics(activeFingerprint?: string): {
        objects: number;
        cached_embedded: number;
        embedded: number;
    };
}
declare class EmbeddingTable extends Table<VectorRow> {
    readonly tableName = "embeddings";
    constructor(database: Database);
    initialize(): void;
    count(): number;
}
interface StateRow {
    singleton: number;
    generation: number;
}
declare class CacheStateTable extends Table<StateRow> {
    readonly tableName = "cache_state";
    constructor(database: Database);
    initialize(): void;
    generation(): number;
    bump(): void;
}
declare class SyncIssuesTable extends Table<SyncIssue> {
    readonly tableName = "sync_issues";
    constructor(database: Database);
    replaceAll(issues: readonly SyncIssue[]): void;
}
/** Owns one derived cache. It never opens or modifies an object Markdown file. */
export declare class CacheDatabase extends Database {
    readonly objects: ObjectMetadataTable;
    readonly embeddings: EmbeddingTable;
    readonly state: CacheStateTable;
    readonly issues: SyncIssuesTable;
    readonly vectors: VectorIndex<MetadataRow>;
    constructor(config: FrameworkConfig["sqlite"]);
    protected initializeSchema(): void;
    private assertCacheOwnership;
}
export {};
