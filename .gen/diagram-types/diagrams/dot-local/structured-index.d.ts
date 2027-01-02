import type { NativeSourceDefinition } from "../../app/source-catalog.ts";
import { type Diagnostic, type ModelDocument, type ModelSnapshot, type Profile, type Scalar, type ViewSourceRetention } from "../contracts.js";
import { type DatabaseConfig } from "./native.js";
import { type NativeReadListOptions, type NativeReadSnapshot } from "./native-read-index.js";
import type { SourceObject, SourceReadOptions } from "./storage-contracts.js";
import { type StructuredIndexRow, type StructuredIndexTable } from "./tables/structured-schema.js";
export type { StructuredIndexColumn, StructuredIndexRow, StructuredIndexTable, } from "./tables/structured-schema.js";
export interface StructuredIndexSource {
    path: string;
    checksum: string;
    kind: "entity" | "relationship" | "view" | "config" | "dot-local" | "annotation";
    objectType?: string;
    objectId?: string;
    /** Semantic diagram entity ID when a dot-local source also appears as an entity. */
    entityId?: string;
    /** Encoded source JSON supplied by the authoritative file reader. */
    data?: Record<string, unknown>;
    body?: string;
}
export interface StructuredIndexSnapshot {
    document: ModelDocument;
    profile: Profile;
    sourceFingerprint: string;
    sources: readonly StructuredIndexSource[];
    issues?: readonly Diagnostic[];
    /** Prepared source bytes may be published independently while their file commit is running. */
    pendingSourceWrite?: boolean;
    /** Exact input digests, including native files excluded from the visible graph. */
    sourceFingerprints?: ReadonlyMap<string, string>;
    readProjection?: {
        retainedViews: Record<string, ViewSourceRetention>;
        sourceObjects: readonly SourceObject[];
        sourceObservedAt: string;
    };
}
export interface StructuredReadProjection {
    snapshot: ModelSnapshot;
    profile: Profile;
    retainedViews: Record<string, ViewSourceRetention>;
    sourceObjects: SourceObject[];
    sourceObservedAt: string;
    generation: number;
    issues: Diagnostic[];
    pendingSourceWrite: boolean;
}
export interface PublishedSourceManifest {
    generation: number;
    fingerprints: ReadonlyMap<string, string>;
    pendingSourceWrite: boolean;
}
export interface StructuredIndexStatus {
    generation: number;
    sourceFingerprint: string | null;
    modelId: string | null;
    revision: number | null;
    nodeCount: number;
    edgeCount: number;
    sourceCount: number;
}
export type StructuredIndexFilterOperator = "eq" | "neq" | "in" | "gt" | "gte" | "lt" | "lte" | "contains" | "isNull" | "isNotNull";
export interface StructuredIndexPredicate {
    field: string;
    op: StructuredIndexFilterOperator;
    value?: Scalar | readonly Scalar[];
    /** Nested segments of a JSON column. Numeric segments index arrays. */
    path?: readonly (string | number)[];
}
export interface StructuredIndexQuery {
    table: string;
    columns?: readonly string[];
    where?: readonly StructuredIndexPredicate[];
    limit?: number;
    offset?: number;
}
export interface StructuredIndexQueryResult {
    table: string;
    columns: string[];
    rows: StructuredIndexRow[];
    limit: number;
    offset: number;
    status: StructuredIndexStatus;
}
export interface StructuredIndexOptions extends Omit<DatabaseConfig, "driver" | "busyTimeoutMs"> {
    driver?: DatabaseConfig["driver"];
    modelId?: string;
    sourceDefinitions?: readonly NativeSourceDefinition[];
    busyTimeoutMs?: number;
}
/** An opaque, single-use capability; the owned snapshot and rows remain private to this index. */
export interface PreparedStructuredPublication {
    readonly kind: "prepared-studio-publication";
}
/** Read-only projections in a dedicated Studio database using the native Table API. */
export declare class StructuredIndex {
    private readonly db;
    private readonly state;
    private readonly readProjection;
    private readonly nativeRead;
    private readonly base;
    private readonly sourceCatalog;
    private readonly modelId;
    private publishedQueryTables?;
    private cachedSnapshot?;
    private readonly preparedPublications;
    constructor({ path, busyTimeoutMs, driver, customSQLite, modelId, sourceDefinitions, }: StructuredIndexOptions);
    private assertOwnership;
    private createIndex;
    private readState;
    private dynamicTables;
    private tablesFor;
    status(): StructuredIndexStatus;
    describe(): StructuredIndexTable[];
    publishNative(snapshot: NativeReadSnapshot, options?: {
        expectedGeneration?: number;
    }): import("./native-read-index.js").NativeReadPublishResult;
    readNative(type: string, id: string, options?: SourceReadOptions): SourceObject;
    listNative(options?: NativeReadListOptions): import("./storage-contracts.js").SourceList;
    nativeObjects(options?: SourceReadOptions): SourceObject[];
    nativeStatus(): import("./native-read-index.js").NativeReadStatus | undefined;
    nativeObservationToken(): string | undefined;
    /** Publication ordering is scoped to one durable serving-cache incarnation. */
    publicationVersion(): {
        epoch: string;
        generation: number;
        sourceFingerprint: string;
    } | undefined;
    private dataVersion;
    /** Keep just the verified snapshot, not the profile, source objects or mutable caller data. */
    readSnapshot(): Pick<StructuredReadProjection, "snapshot" | "pendingSourceWrite"> | undefined;
    /** Read one atomic generation without opening or locking source storage. */
    readModel(): StructuredReadProjection | undefined;
    /** Lightweight durable hashes let watcher events recognize writes already published here. */
    publishedSources(): PublishedSourceManifest | undefined;
    private assertReadProjection;
    /** Confirmation is a separate local transaction; no SQLite transaction spans file I/O. */
    confirmSourceWrite(generation: number): void;
    private projectionHeaderSteps;
    /** CPU preparation is disposable and cooperative; it never opens a SQLite writer transaction. */
    preparePublication(snapshot: StructuredIndexSnapshot, signal?: AbortSignal): Promise<PreparedStructuredPublication>;
    /** Only the short guarded row/payload/metadata publication remains synchronous and atomic. */
    publishPrepared(handle: PreparedStructuredPublication, options?: {
        expectedGeneration?: number;
        expectedEpoch?: string;
    }): StructuredIndexStatus;
    sync(snapshot: StructuredIndexSnapshot, options?: {
        expectedGeneration?: number;
        expectedEpoch?: string;
    }, preparation?: PreparedStructuredPublication): StructuredIndexStatus;
    query(input: StructuredIndexQuery): StructuredIndexQueryResult;
    close(): void;
}
