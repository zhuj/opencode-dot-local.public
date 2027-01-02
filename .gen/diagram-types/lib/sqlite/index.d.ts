import type { EmbeddedChunk, FrameworkConfig, ReadDocument, SearchCandidateResponse, SearchFieldFilter, SearchRequest, SyncIssue } from "../types.ts";
export { literalFtsQuery } from "./fts-index.ts";
export interface IndexedMetadata {
    readonly key: string;
    readonly type: string;
    readonly id: string;
    readonly name: string;
    readonly title: string;
    readonly path: string;
    readonly checksum: string;
    readonly json: Record<string, unknown>;
    readonly raw: string;
    readonly body: string;
    readonly embeddingFingerprint: string | null;
    readonly embeddingChecksum: string | null;
    readonly embeddingDimensions: number | null;
    readonly embeddingChunks: number;
}
export interface IndexStatus {
    readonly driver: FrameworkConfig["sqlite"]["driver"];
    readonly path: string;
    readonly sqliteVersion: string;
    readonly vectorVersion: string;
    readonly generation: number;
    readonly objects: number;
    readonly cachedEmbeddedObjects: number;
    readonly embeddedObjects: number;
    readonly embeddingRows: number;
    readonly pendingEmbeddings: number;
    readonly issues: readonly SyncIssue[];
}
/** All tables are derived data; no method writes to the Markdown source. */
export declare class SqliteIndex {
    private readonly config;
    private readonly searchConfig;
    private readonly database;
    private readonly db;
    private readonly sqliteVersion;
    private readonly vectorVersion;
    private closed;
    constructor(config: FrameworkConfig["sqlite"], searchConfig: FrameworkConfig["search"]);
    upsertDocument(document: ReadDocument): boolean;
    /** A provider result is only publishable while its source checksum is current. */
    replaceEmbeddings(key: string, checksum: string, fingerprint: string, chunks: readonly EmbeddedChunk[]): boolean;
    needsEmbeddings(key: string, checksum: string, fingerprint: string): boolean;
    getMetadata(key: string): IndexedMetadata | undefined;
    removeMissing(keys: Iterable<string>): number;
    removeKeys(keys: Iterable<string>): number;
    search(request: SearchRequest, queryVector?: Float32Array, fingerprint?: string, fieldFilters?: readonly SearchFieldFilter[]): SearchCandidateResponse;
    setIssues(issues: readonly SyncIssue[]): void;
    status(activeFingerprint?: string): IndexStatus;
    close(): void;
    private lexical;
    private semantic;
    private matchExcerpt;
    private getRow;
    private generation;
    private bumpGeneration;
    private assertOpen;
}
