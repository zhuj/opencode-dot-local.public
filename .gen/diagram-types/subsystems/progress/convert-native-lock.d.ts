/**
 * R3-C4: build the SAME cross-process coordination lock ordinary facade
 * mutations hold (FileStore's SqliteProcessLock over the configured
 * coordination database), so root-direct conversion writes fence
 * against editor/doctor writers. Returns undefined when no usable
 * coordination path can be derived from the config.
 */
export declare function createConversionCoordinationLock(config: {
    readonly root: string;
    readonly sqlite?: {
        readonly lockPath?: string;
        readonly driver?: "better-sqlite3" | "bun";
        readonly customSQLite?: string;
    };
    readonly sync?: {
        readonly lockTimeoutMs?: number;
        readonly allowedSymlinkRoots?: readonly string[];
    };
}, projectRoot: string): Promise<{
    readonly lock: <A>(work: () => Promise<A>, signal?: AbortSignal) => Promise<A>;
    readonly verify: () => Promise<void>;
    readonly close: () => Promise<void>;
} | undefined>;
