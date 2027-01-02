import { FrameworkError } from "../lib/errors.ts";
import { type LegacyVaultAdmission, type VaultAdmissionOptions } from "../lib/vault/owner-admission.ts";
export declare const isMissingStoragePath: (error: unknown) => boolean;
export declare function independentStorageRefused(cause?: unknown): FrameworkError;
/** SQLite calls synchronously and can write through an already-open handle. Check before each effect. */
export declare function assertIndependentStoragePathsSync(projectRoot: string, paths: readonly string[]): void;
export declare function openIndependentStorageProof(projectRoot: string, logicalRoot?: string): Promise<LegacyVaultAdmission>;
/** Preflight all known destinations before initiating a multi-effect operation. */
export declare function assertIndependentStorageRoutes(projectRoot: string, logicalPaths: readonly string[], selection?: VaultAdmissionOptions): Promise<void>;
/** Use the physical parent for old directory locks, including release after a logical alias moves. */
export declare function withStorageEntryEffect<T>(projectRoot: string, logical: string, physical: string, work: (target: string) => Promise<T>): Promise<T>;
export declare function resolveStoragePath(filename: string, projectRoot: string, allowMissing?: boolean): Promise<string>;
/** Validate all configured routes before synchronous SQLite initialization creates anything. */
interface StorageCacheRoutes {
    readonly root: string;
    readonly projectRoot: string;
    readonly cachePath: string;
    readonly cacheLockPath: string;
    readonly vaultAdmission?: VaultAdmissionOptions;
}
export declare function assertFileCacheSelection(config: StorageCacheRoutes): Promise<void>;
export declare function assertFileCacheEffect(config: StorageCacheRoutes, physicalDatabase: string): void;
/** Validate all configured routes before synchronous SQLite initialization creates anything. */
export declare function resolveStorageCachePaths<T extends StorageCacheRoutes>(config: T): T;
/** A source or lock directory stays bound to one physical location for the session. */
export declare class StorageDirectoryBinding {
    private readonly logical;
    private identity;
    private readonly allowed;
    private readonly physical;
    constructor(logical: string, projectRoot: string);
    verifySync(): void;
    verify(): Promise<void>;
}
export type StorageMutationGuard = (logicalPath?: string) => Promise<void>;
export declare function storageMutationGuard(root: string, lockDirectory: string, projectRoot: string, selection?: VaultAdmissionOptions): StorageMutationGuard;
export declare function authorizeStorageRoot(root: string, projectRoot?: string): Promise<{
    readonly present: true;
    readonly absolute: string;
} | {
    readonly present: false;
}>;
export interface ConfinedResolution {
    readonly absolute: string;
    readonly realRoot: string;
}
export declare function confinedResolve(root: string, relative: string, projectRoot?: string): Promise<ConfinedResolution>;
export declare function confinedRead(root: string, relative: string, maxFileBytes?: number, projectRoot?: string): Promise<{
    readonly absolute: string;
    readonly bytes: Buffer;
}>;
export declare function hasMarkdownSuffix(relative: string): boolean;
/** Authoritative ID lookup requires a complete source observation, not an index hit. */
export declare function resolveFileRecordPath(id: string, scanSource: () => Promise<{
    readonly complete: boolean;
    readonly documents: readonly {
        readonly id: string | null;
        readonly relativePath: string;
    }[];
}>): Promise<string>;
/** Only caller-supplied record paths may use the suffix alias; stored identities remain exact. */
export declare function readMarkdownPath(config: {
    readonly root: string;
    readonly projectRoot: string;
    readonly maxFileBytes: number;
}, relative: string): Promise<{
    readonly relative: string;
    readonly bytes: Buffer;
}>;
export declare function confinedMkdir(root: string, relativeSegments: readonly string[], projectRoot?: string): Promise<string>;
/** Atomic publication follows an authorized file link without replacing the link itself. */
export declare function writeStorageFileAtomic(absolute: string, content: string, projectRoot?: string, expectedChecksum?: string | null, maxFileBytes?: number, guard?: StorageMutationGuard, signal?: AbortSignal): Promise<void>;
export interface StorageScanConfig {
    readonly root: string;
    readonly projectRoot: string;
    readonly maxFileBytes: number;
    readonly maxScanDepth: number;
    readonly maxScanFiles: number;
    readonly maxScanBytes: number;
}
/** Carry logical paths independently of physical targets; only ancestors define a cycle. */
export declare function scanStorageDocuments(config: StorageScanConfig): Promise<{
    present: boolean;
    files: {
        readonly relativePath: string;
        readonly bytes: Buffer;
    }[];
    directories: string[];
    indexFiles: number;
    indexPaths: string[];
    issues: {
        readonly path: string;
        readonly code: string;
        readonly message: string;
    }[];
    complete: boolean;
    truncated: boolean;
}>;
type ParsedStorageDocument<T> = Omit<T, "relativePath"> & {
    readonly relativePath: string;
};
/** Parse admitted bytes without changing discovery status, order, or logical paths. */
export declare function scanParsedStorageDocuments<T extends object>(config: StorageScanConfig, parse: (bytes: Buffer, relativePath: string) => T): Promise<{
    present: boolean;
    directories: string[];
    indexFiles: number;
    indexPaths: string[];
    issues: {
        readonly path: string;
        readonly code: string;
        readonly message: string;
    }[];
    complete: boolean;
    truncated: boolean;
    documents: ParsedStorageDocument<T>[];
}>;
/** Count all observed non-null IDs, regardless of record validity or classification. */
export declare function countDuplicateIds(documents: readonly {
    readonly id: string | null;
}[]): {
    ids: Map<string, number>;
    ambiguous: Set<string>;
};
export {};
