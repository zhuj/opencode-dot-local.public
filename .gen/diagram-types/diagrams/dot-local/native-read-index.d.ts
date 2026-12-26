import type { Database } from "./native.js";
import type { SourceList, SourceObject, SourceReadOptions } from "./storage-contracts.js";
export declare const nativeReadIndexSqlNames: readonly ["studio_native_read_state", "studio_native_read_objects", "studio_native_read_identity", "studio_native_read_visible"];
export interface NativeReadSnapshot {
    readonly modelId: string;
    readonly objects: readonly SourceObject[];
    /** Native-only exact byte hashes keyed by the same opaque paths as SourceObject.path. */
    readonly fingerprints: ReadonlyMap<string, string>;
    readonly observedAt: string;
    readonly complete: boolean;
    /** Omitted means every observed object is visible; legacy direct reads include hidden objects. */
    readonly visiblePaths?: ReadonlySet<string>;
}
export interface NativeReadStatus {
    readonly modelId: string;
    readonly generation: number;
    readonly sourceFingerprint: string;
    readonly sourceCount: number;
    readonly visibleCount: number;
    readonly observedAt: string;
    readonly complete: boolean;
}
export interface NativeReadPublishResult extends NativeReadStatus {
    readonly changed: boolean;
    /** Captured while the publication still holds its SQLite write transaction. */
    readonly observationToken: string;
}
export interface NativeReadListOptions extends SourceReadOptions {
    readonly type?: string;
    readonly text?: string;
    readonly limit?: number;
    readonly offset?: number;
    readonly includeHidden?: boolean;
}
/**
 * An independent SQLite source projection. Its publication can succeed even
 * when diagram validation/capacity fails, without advancing the graph generation.
 * The host owns the connection and authoritative source acquisition.
 */
export declare class NativeReadIndex {
    private readonly database;
    private readonly modelId?;
    constructor(database: Database, modelId?: string | undefined);
    initialize(): void;
    private state;
    private requireState;
    private fingerprints;
    status(): NativeReadStatus | undefined;
    /**
     * Short-lived reuse guard for an already published, freshly verified read set.
     * Generation alone misses raw repairs/corruption and changes by SQLite peers.
     * This token never establishes source freshness; the caller still scans files.
     */
    observationToken(): string | undefined;
    private tokenFor;
    publishedSources(): {
        generation: number;
        fingerprints: ReadonlyMap<string, string>;
        complete: boolean;
    } | undefined;
    publish(snapshot: NativeReadSnapshot, options?: {
        expectedGeneration?: number;
    }): NativeReadPublishResult;
    private decode;
    private requireReadState;
    read(type: string, id: string, options?: SourceReadOptions): SourceObject;
    all(options?: SourceReadOptions & {
        includeHidden?: boolean;
    }): SourceObject[];
    list(options?: NativeReadListOptions): SourceList;
}
