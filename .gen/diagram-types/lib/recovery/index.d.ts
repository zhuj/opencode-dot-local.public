import { type RecoveryDirectory } from "./directory.ts";
import type { ListOptions, ListResult, ReadRangeOptions, ReadResult, RecoveryFailure } from "./types.ts";
export * from "./types.ts";
/** Owns the root handle. close() rejects new work, drains active calls, and is
 * idempotent. Cancellation is cooperative between filesystem calls, not a syscall deadline. */
export declare class RecoveryRoot {
    private readonly directory;
    private closing;
    private active;
    private drained;
    constructor(directory: RecoveryDirectory);
    get confinement(): "descriptor" | "portable-checked";
    readRange(options: ReadRangeOptions): Promise<ReadResult>;
    listDirectory(options?: ListOptions): Promise<ListResult>;
    close(): Promise<void>;
}
export type OpenRecoveryResult = {
    readonly version: 1;
    readonly status: "opened";
    readonly root: RecoveryRoot;
} | RecoveryFailure;
export interface OpenRecoveryRootOptions {
    readonly confinement?: "auto" | "descriptor" | "portable";
    readonly allowedSymlinkRoots?: readonly string[];
}
export declare function openRecoveryRoot(root: string, options?: OpenRecoveryRootOptions): Promise<OpenRecoveryResult>;
