import { type ChangeSet, type ModelRepository, type ModelSnapshot } from "../contracts.js";
import type { ViewReconciliationPlan, ViewReconciliationReceipt } from "./contracts.js";
export interface StoredViewPlan {
    version: 1;
    plan: ViewReconciliationPlan;
    base: ModelSnapshot;
    revertedReceiptId?: string;
}
export interface ViewUpdateIntent {
    version: 1;
    modelId: string;
    requestId: string;
    payloadHash: string;
    planId: string;
    viewIds: string[];
    before: ModelSnapshot;
    proposed: ModelSnapshot;
    change: ChangeSet;
    preparedId?: string;
    durableRequestId: string;
    recordedAt: string;
    automatic?: boolean;
    profileDigest: string;
    reservedReceiptBytes: number;
    revertedReceiptId?: string;
}
export declare const viewJournalLimits: {
    readonly entryBytes: number;
    readonly planBytes: number;
    readonly plans: 32;
    readonly receiptBytes: number;
    readonly receipts: 128;
    readonly pendingBytes: number;
    readonly pending: 64;
    readonly minimumReceiptAgeMs: number;
};
type Kind = "plan" | "intent" | "receipt";
/** Journals are bounded recovery records, separate from both source files and disposable indexes. */
export declare class ViewEvolutionJournal {
    private readonly repository;
    private directory?;
    private writes;
    constructor(repository: ModelRepository);
    private root;
    private invalidStorage;
    private key;
    private readFile;
    read<T>(kind: Kind, modelId: string, id: string): Promise<T | undefined>;
    private entries;
    private syncDirectory;
    private remove;
    private reserveReceipt;
    write(kind: Kind, modelId: string, id: string, value: unknown): Promise<boolean>;
    prunePlans(modelId: string): Promise<void>;
    receipts(modelId: string, limit?: number): Promise<ViewReconciliationReceipt[]>;
    /** Yield one pending command at a time: recovery inventory never loads many full snapshots together. */
    pending(modelId: string): AsyncGenerator<ViewUpdateIntent>;
}
export {};
