import { type Dirent } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { ConfinedDirectory } from "./confined-directory.ts";
import { OwnedStage } from "./owned-stage.ts";
import { LEGACY_VAULT_EFFECTS, type LegacyVaultAdmission } from "./owner-admission.ts";
import { OWNER_BOUND_STORAGE, type VaultMutationScope } from "./owner-storage.ts";
export declare const MUTATION_JOURNAL_DIRECTORY = ".object-mcp-operations";
export declare const NATIVE_LEGACY_RECOVERY: unique symbol;
export type ReadBufferOperation = (handle: FileHandle, buffer: Buffer, offset: number, length: number, position: number) => Promise<{
    readonly bytesRead: number;
}>;
export interface ConfinedFilesystemOptions {
    readonly maxFileBytes?: number;
    /** Total decoded characters (UTF-16 code units) a single walk() may collect before producing an incomplete scan. */
    readonly maxScanTotalCharacters?: number;
    /** Shared limit for fresh file reads across concurrent walks; bounded read-ahead preserves result order. */
    readonly scanReadConcurrency?: number;
    readonly confinement?: "auto" | "descriptor" | "portable";
    readonly readOnly?: boolean;
    readonly createRoot?: boolean;
    /** Explicit trusted roots for resolving the configured root and descendant symlinks. */
    readonly allowedSymlinkRoots?: readonly string[];
    /** Set false to authorize only the configured root route while keeping descendant entries strict. */
    readonly followSymlinks?: boolean;
    /** Logical directory boundaries. Their own routes may be linked, but descendants must stay in the pinned physical directory. */
    readonly confinedDirectories?: readonly string[];
    /** Additional host validation immediately before publication, rename, or deletion. */
    readonly verifyMutation?: () => Promise<void>;
    /** Internal portable recovery must prove the existing legacy writer lock. */
    readonly [NATIVE_LEGACY_RECOVERY]?: () => Promise<void>;
    readonly [OWNER_BOUND_STORAGE]?: () => VaultMutationScope;
    readonly [LEGACY_VAULT_EFFECTS]?: LegacyVaultAdmission | (() => Promise<LegacyVaultAdmission>);
    /** Positional file-content read adapter; only accepted for read-only instances. */
    readonly readBuffer?: ReadBufferOperation;
}
export interface VaultFile {
    readonly path: string;
    readonly raw: string;
    readonly checksum: string;
}
export interface VaultIssue {
    readonly path: string;
    readonly code: string;
    readonly message: string;
}
export interface VaultWalkResult {
    readonly files: readonly VaultFile[];
    readonly issues: readonly VaultIssue[];
    readonly complete: boolean;
    readonly scanned: number;
}
export interface WriteExpectation {
    /** null requires an absent destination; a checksum requires exactly those existing bytes. */
    readonly expectedChecksum: string | null;
}
export type BasenameRenameResult = "renamed" | "equivalent";
export declare class ConfinedFilesystem {
    #private;
    readonly configuredRoot: string;
    readonly maxFileBytes: number;
    readonly maxScanTotalCharacters: number;
    readonly scanReadConcurrency: number;
    private readonly scanReads;
    private readonly trustedUid;
    private directoryRoot;
    private initialization;
    private stopping;
    private leases;
    private drained;
    private closeResult;
    private mutationTail;
    private readonly stages;
    private readonly requestedConfinement;
    private readonly readOnly;
    private readonly createRoot;
    private readonly readBuffer;
    private readonly allowedSymlinkRoots;
    private readonly followSymlinks;
    private readonly verifyMutation;
    private readonly verifyPortableRecovery;
    private readonly captureMutation;
    private readonly confinedDirectories;
    private readonly directoryBoundaries;
    constructor(configuredRoot: string, options?: ConfinedFilesystemOptions);
    get root(): string;
    get confinement(): "descriptor" | "path";
    initialize(): Promise<void>;
    private openRoot;
    absolute(relative: string): string;
    /** Give the owner admission a scoped view of the root already pinned by this filesystem. */
    [OWNER_BOUND_STORAGE](check: (root: ConfinedDirectory) => Promise<void>): Promise<void>;
    private retain;
    private directory;
    /** Narrow an admitted route once, then retain its identity for the filesystem session. */
    private confineDirectory;
    ensureDirectory(relative: string, create?: boolean): Promise<string>;
    /** Enumerate an authorized directory while retaining its descriptor and logical binding. */
    readDirectory(relative?: string): Promise<Dirent[]>;
    readDirectory(relative: string, options: {
        readonly encoding: "buffer";
    }): Promise<Buffer[]>;
    private parent;
    private fileTarget;
    private readFrom;
    private readRegularFrom;
    private readHandle;
    private tooLarge;
    private decode;
    readText(relative: string, signal?: AbortSignal): Promise<string>;
    /** Check the existing descriptor chain without creating missing directories. */
    hasTrustedDirectoryScope(relative: string): Promise<boolean>;
    /** Read one owner-controlled file without descendant links or retries. */
    readTextWithoutLinks(relative: string, signal?: AbortSignal): Promise<string>;
    private withTrustedDirectory;
    readBytes(relative: string, signal?: AbortSignal): Promise<Uint8Array>;
    hash(relative: string, signal?: AbortSignal): Promise<string | null>;
    private verifyJournalDirectory;
    /** Pin the canonical ancestry, including the existing parent of a missing name. */
    private withRecoveryDirectories;
    private withRecoveryFile;
    private recoveryAbsent;
    /** Read only the actual native request/pointer contract, with no symlink or hard-link fallback. */
    readNativeMutationRecord(relative: string, signal?: AbortSignal, strictCustody?: boolean): Promise<{
        raw: string;
        revision: string;
    } | null>;
    listNativeMutationPointers(): Promise<Dirent[]>;
    private recoveryBarrierError;
    private verifyRecoveryAccess;
    /** Barrier for pending inventory, including a visible empty directory after interrupted cleanup. */
    confirmNativeMutationPendingEmpty(signal?: AbortSignal): Promise<void>;
    /** Confirm exact bytes or actual absence under the caller's existing publication lock. */
    confirmRecoveryDurability(relative: string, expectedChecksum: string | null, signal?: AbortSignal): Promise<void>;
    stage(relative: string, raw: string, signal?: AbortSignal): Promise<OwnedStage>;
    stageBytes(relative: string, bytes: Uint8Array, signal?: AbortSignal): Promise<OwnedStage>;
    private stagePayload;
    private verifyLegacyTarget;
    private prepareStage;
    publish(stage: OwnedStage, expectation: WriteExpectation, signal?: AbortSignal): Promise<void>;
    private publishStage;
    private writeStaged;
    write(relative: string, raw: string, expectation: WriteExpectation, signal?: AbortSignal): Promise<void>;
    writeBytes(relative: string, bytes: Uint8Array, expectation: WriteExpectation, signal?: AbortSignal): Promise<void>;
    /**
     * Link publication is exclusive, unlike rename(), which can overwrite a destination.
     * An authorized file symlink is renamed as a logical entry; its target stays intact.
     */
    renameBasename(relative: string, basename: string, expectedChecksum: string, signal?: AbortSignal): Promise<BasenameRenameResult>;
    delete(relative: string, expectedChecksum: string, signal?: AbortSignal): Promise<void>;
    private scopedMutation;
    private mutate;
    private assertWritable;
    walk(relative?: string, signal?: AbortSignal): Promise<VaultWalkResult>;
    close(): Promise<void>;
    private dispose;
}
