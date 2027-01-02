import { type WatchSource } from "../../lib/vault/watcher.ts";
import type { ProjectionSourceInventoryResult } from "./projection-reconciliation.js";
export type ProjectionSourceNamespace = "diagram" | "native" | "object";
/** Shared with the durable SQLite manifest; hashes use raw bytes, without normalization. */
export declare function projectionSourceKey(namespace: ProjectionSourceNamespace, relative: string): string;
export interface ProjectionSourceInventoryOptions {
    readonly diagramRoot: string;
    /** Canonical project objects may be shared while views remain in this model. */
    readonly objectRoot?: string;
    readonly native: {
        readonly root: string;
        readonly directories: readonly string[];
        readonly maxFileBytes?: number;
        readonly confinement?: "auto" | "descriptor" | "portable";
        readonly allowedSymlinkRoots?: readonly string[];
    };
    readonly maxEntries?: number;
    /** Shared child models use the primary source's native notifications. */
    readonly watchNative?: boolean;
}
export declare const SOURCE_INVENTORY_DEFAULT_MAX_ENTRIES = 250000;
/**
 * Read-only discovery and hashing share the existing source confinement rules.
 * Directory enumeration reads names only; content hashing is explicitly per-key.
 */
export declare class ProjectionSourceInventory {
    private readonly options;
    readonly watcher: WatchSource;
    private readonly diagram;
    private readonly native;
    private readonly objects?;
    private readonly localDirectories;
    private readonly directories;
    private readonly maxEntries;
    private nativePolicy?;
    private initialized?;
    private closing?;
    constructor(options: ProjectionSourceInventoryOptions);
    private initialize;
    inventory(signal?: AbortSignal): Promise<ProjectionSourceInventoryResult>;
    fingerprint(key: string, signal?: AbortSignal): Promise<string | null>;
    close(): Promise<void>;
}
