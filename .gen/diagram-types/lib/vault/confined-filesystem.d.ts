import { type Dirent } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { OwnedStage } from "./owned-stage.ts";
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
    readonly configuredRoot: string;
    readonly maxFileBytes: number;
    readonly maxScanTotalCharacters: number;
    readonly scanReadConcurrency: number;
    private readonly scanReads;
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
    private readonly confinedDirectories;
    private readonly directoryBoundaries;
    constructor(configuredRoot: string, options?: ConfinedFilesystemOptions);
    get root(): string;
    get confinement(): "descriptor" | "path";
    initialize(): Promise<void>;
    private openRoot;
    absolute(relative: string): string;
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
    private tooLarge;
    private decode;
    readText(relative: string, signal?: AbortSignal): Promise<string>;
    readBytes(relative: string, signal?: AbortSignal): Promise<Uint8Array>;
    hash(relative: string, signal?: AbortSignal): Promise<string | null>;
    stage(relative: string, raw: string, signal?: AbortSignal): Promise<OwnedStage>;
    stageBytes(relative: string, bytes: Uint8Array, signal?: AbortSignal): Promise<OwnedStage>;
    private stagePayload;
    publish(stage: OwnedStage, expectation: WriteExpectation, signal?: AbortSignal): Promise<void>;
    private publishStage;
    write(relative: string, raw: string, expectation: WriteExpectation, signal?: AbortSignal): Promise<void>;
    writeBytes(relative: string, bytes: Uint8Array, expectation: WriteExpectation, signal?: AbortSignal): Promise<void>;
    /**
     * Link publication is exclusive, unlike rename(), which can overwrite a destination.
     * An authorized file symlink is renamed as a logical entry; its target stays intact.
     */
    renameBasename(relative: string, basename: string, expectedChecksum: string, signal?: AbortSignal): Promise<BasenameRenameResult>;
    delete(relative: string, expectedChecksum: string, signal?: AbortSignal): Promise<void>;
    private mutate;
    private assertWritable;
    walk(relative?: string, signal?: AbortSignal): Promise<VaultWalkResult>;
    close(): Promise<void>;
    private dispose;
}
