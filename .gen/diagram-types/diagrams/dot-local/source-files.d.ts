import type { FrameworkConfig } from "../../lib/types.ts";
import { type OwnerBoundVaultAdmission } from "../../lib/vault/owner-admission.ts";
import { DomainError, type PreparedChangeReceipt } from "../contracts.js";
import { type StoredPreparedChange } from "../prepared-changes.js";
import { type DoctorWorkItemEffects } from "./diagram-vault-publication.js";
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
    /** Staged composition with an existing canonical vault, never an enrollment request. */
    /** Exact native admission retained by an explicit entrypoint. */
    ownerAdmission?: OwnerBoundVaultAdmission;
    ownerVault?: FrameworkConfig;
    /** Admitted graph state when a project-level joint journal is outside that state. */
    managedGraphState?: string;
    /** Internal clock seam for deterministic acquisition retry tests. */
    leaseRetryRuntime?: SourceLeaseRetryRuntime;
    onPerformance?: SourcePerformanceReporter;
}
interface SettledSourceJournal {
    readonly protocol: "source-journal" | "outer-merge-receipt";
    readonly id: string;
    readonly workspaceId: string;
    readonly receipt?: PreparedChangeReceipt;
}
/** A known outcome does not authorize removal of an unverifiable source lease. */
export declare class SettledDiagramLeaseOwnershipError extends DomainError {
    readonly durableOutcome: {
        readonly status: "committed";
        readonly protocol: SettledSourceJournal["protocol"];
        readonly receiptDigest?: string;
        readonly journalId?: string;
        readonly sourceChecksum?: string;
    };
    constructor(settled: SettledSourceJournal);
}
export interface OuterMergeLease {
    verify(): Promise<void>;
    settleReceipt(evidence: {
        readonly digest: string;
        readonly verify: () => Promise<void>;
    }): Promise<void>;
}
export interface DiagramRecoveryChange {
    readonly path: string;
    readonly before: {
        readonly contents: string;
    } | null;
    readonly after: {
        readonly contents: string;
    } | null;
}
type RecoveryAdmission = (changes: readonly DiagramRecoveryChange[]) => Promise<() => Promise<void>>;
/** Available only while an explicit recovery command holds this pinned diagram lease. */
export interface PendingDiagramRecovery {
    hasPending(): Promise<boolean>;
    verifyHeld(): Promise<void>;
    replay(modelId: string | undefined, prepareAdmission: RecoveryAdmission): Promise<void>;
}
export type DoctorPublicationPhase = "backups-started" | "backups-durable" | "journal-linked" | "committed";
interface DoctorPublication {
    readonly backupDirectory: string;
    readonly backups: readonly {
        readonly path: string;
        readonly contents: string;
    }[];
    readonly verifyEvidence: () => Promise<void>;
    readonly verifyAdmission: () => Promise<void>;
    readonly onEffect: (phase: DoctorPublicationPhase) => void;
    readonly signal?: AbortSignal;
}
export declare class SourceFiles {
    private readonly options;
    readonly root: string;
    journalRetention: FrameworkConfig["journalRetention"];
    private readonly receipts;
    private readonly identity;
    private readonly scope;
    private readonly legacy;
    private readonly performanceTrace;
    private readonly ownerPublication?;
    private readonly reopenedForRecovery;
    constructor(root: string, options?: SourceFilesOptions, admitted?: SourceFiles);
    /** Real storage identity, independent of an MCP connection or caller-supplied selector. */
    get workspaceId(): string;
    reopenForStagedRecovery(options: SourceFilesOptions): SourceFiles;
    private withLegacyAdmission;
    private verifyLegacyEffect;
    private legacyFilesystem;
    private assertLegacySources;
    private preparedScope;
    /** Recheck the existing source lease before an associated metadata effect. */
    verifyWriterLease(): Promise<void>;
    /** Prove the current name still designates the inode linked by this acquisition. */
    private verifyNamedLease;
    private verifyMetadataLease;
    private withMetadata;
    private writeRecord;
    private recordDigest;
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
        existingJournal?: true;
        verifyCommitAdmission?: () => Promise<void>;
    }): Promise<T>;
    /** Acquire without replay while the command takes the rest of the writer's diagram leases. */
    withRecoveryLease<T>(work: (pending: PendingDiagramRecovery) => Promise<T>): Promise<T>;
    /** A visible unlink is not enough to report clean, even if the previous process exited. */
    confirmRecoveryClean(): Promise<void>;
    /** The outer journal alone acknowledges the exact durable receipt and paired intent cleanup. */
    withOuterMergeLease<T>(work: (lease: OuterMergeLease) => Promise<T>): Promise<T>;
    private withSourceLease;
    private busyError;
    /** Release only this legacy lock through the directory retained at acquisition. */
    private releaseDetachedLegacyLease;
    private withLease;
    private hasPreparedJournal;
    private assertNoPreparedJournal;
    validateChanges(changes: readonly SourceChange[]): Promise<void>;
    commit(changes: readonly SourceChange[], receipt?: PreparedChangeReceipt): Promise<void>;
    private prepareChanges;
    /** A joint mutation already holds this journal's diagram lease. */
    withNativePublication<T>(work: () => Promise<T>, legacy: () => Promise<T>, signal?: AbortSignal): Promise<T>;
    /** A clean, existing diagram journal is already held by the staged Doctor. */
    withDoctorNativeConversion<T>(collection: string, work: (effect: DoctorWorkItemEffects) => Promise<T>, signal?: AbortSignal): Promise<T>;
    doctorEvidence(signal?: AbortSignal): Promise<string>;
    /** Exact model-local backups and a non-replayable Doctor intent, under this journal's owner lease. */
    commitDoctorRepair(changes: readonly SourceChange[], effect: DoctorPublication): Promise<void>;
    /** Check exact paths before an optimistic projection or a preceding migration write. */
    checkPublicationTargets(paths: readonly string[]): Promise<void>;
    private withPublication;
    private commitLocked;
    /** Before linking a staged v1 intent, keep existing model admission stable. */
    private stagedManifestCheck;
    private stagedWriteAdmission;
    private publishJournal;
    private recover;
    private readForRecovery;
    private finish;
    private confirmSource;
    private publish;
}
export {};
