import type { FrameworkConfig } from "../../lib/types.ts";
import { type PreparedChangeReceipt } from "../contracts.js";
import { type StoredPreparedChange } from "../prepared-changes.js";
import { type SourcePerformanceReporter } from "./performance.js";
import { type SourceLeaseRetryRuntime } from "./source-lease-admission.js";
export declare const SOURCE_FILE_MAX_BYTES: number;
export declare const SOURCE_TRANSACTION_MAX_BYTES: number;
export declare const SOURCE_JOURNAL_MAX_BYTES: number;
export declare const SOURCE_SCAN_MAX_ENTRIES = 150000;
export declare const hashSource: (contents: string) => string;
export interface SourceChange {
    path: string;
    expectedChecksum: string | null;
    contents: string | null;
}
export interface SourceEntry {
    path: string;
    contents: string;
    checksum: string;
}
export interface SourceFilesOptions {
    onPhase?: (phase: "prepared" | "published" | "receipted", index?: number) => Promise<void>;
    journalRetention?: FrameworkConfig["journalRetention"];
    existing?: boolean;
    ownsSource?: (path: string) => boolean;
    /** Recheck a caller-admitted parent before reading or publishing through this root. */
    verifyRoot?: () => Promise<void>;
    /** A joint journal can require another canonical store's lease during explicit recovery. */
    withRecoveryLock?: (paths: readonly string[], recover: () => Promise<void>) => Promise<void>;
    /** Internal clock seam for deterministic acquisition retry tests. */
    leaseRetryRuntime?: SourceLeaseRetryRuntime;
    onPerformance?: SourcePerformanceReporter;
}
export declare class SourceFiles {
    private readonly options;
    readonly root: string;
    journalRetention: FrameworkConfig["journalRetention"];
    private readonly receipts;
    private readonly identity;
    private readonly scope;
    private readonly performanceTrace;
    constructor(root: string, options?: SourceFilesOptions);
    /** Real storage identity, independent of an MCP connection or caller-supplied selector. */
    get workspaceId(): string;
    private preparedScope;
    private writeRecord;
    private pruneReceipts;
    storePreparedChange(record: StoredPreparedChange): Promise<void>;
    readPreparedChange(id: string): Promise<StoredPreparedChange | undefined>;
    private receiptName;
    readChangeReceipt(requestId: string): Promise<PreparedChangeReceipt | undefined>;
    private assertRoot;
    private directory;
    private contents;
    read(path: string): Promise<string | undefined>;
    scan(relativeDir: string, extensions?: readonly string[]): Promise<SourceEntry[]>;
    private reap;
    /** Preliminary admission check. Operations that read model state check again under the lease. */
    hasPendingTransaction(): Promise<boolean>;
    /** Joins an observation under this model's existing lease, without trying to re-acquire it. */
    withObservation<T>(task: () => Promise<T>): Promise<T>;
    withLock<T>(task: () => Promise<T>, options?: {
        recover?: boolean;
    }): Promise<T>;
    private busyError;
    private withLease;
    private hasPreparedJournal;
    private assertNoPreparedJournal;
    validateChanges(changes: readonly SourceChange[]): Promise<void>;
    commit(changes: readonly SourceChange[], receipt?: PreparedChangeReceipt): Promise<void>;
    private prepareChanges;
    private commitLocked;
    private recover;
    private readForRecovery;
    private finish;
    private publish;
}
