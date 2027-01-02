import type { SourceLeaseRetryRuntime } from "../dot-local/source-lease-admission.js";
export interface ObjectMergeJournalOptions {
    artifactDirectory: string;
    now?: () => number;
    maxEntryBytes?: number;
    maxStorageBytes?: number;
    maxPlans?: number;
    maxReceipts?: number;
    maxPending?: number;
    minimumReceiptAgeMs?: number;
    /** Internal timing seam for deterministic source-lease admission tests. */
    leaseRetryRuntime?: SourceLeaseRetryRuntime;
}
type Kind = "plan" | "intent" | "receipt";
/** Immutable, bounded review/recovery records. Source models and historical artifacts live elsewhere. */
export declare class ObjectMergeJournal {
    private readonly options;
    readonly directory: string;
    readonly maxEntryBytes: number;
    private readonly maxStorageBytes;
    private readonly now;
    private ready?;
    constructor(options: ObjectMergeJournalOptions);
    private writable;
    private exists;
    private initialize;
    private filename;
    lock<T>(key: string, work: (verify: () => Promise<void>) => Promise<T>): Promise<T>;
    private lockWithSettlement;
    private withMetadata;
    private parseEnvelope;
    private readEnvelope;
    read<T>(kind: Kind, modelId: string, id: string): Promise<T | undefined>;
    private entries;
    private assertCoupledIntent;
    private remove;
    private pruneReceipt;
    private finishReceipt;
    /** A retry may return a historical receipt only after completing its exact intent cleanup. */
    settleReceipt(modelId: string, id: string, value: unknown): Promise<void>;
    write(kind: Kind, modelId: string, id: string, value: unknown): Promise<void>;
}
export {};
