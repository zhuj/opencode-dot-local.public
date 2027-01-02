import type { FileStore } from "./filesystem.ts";
import type { JournalRetention } from "./journal-retention.ts";
import type { MutationPhase, ObjectMutationRequest, ObjectMutationResult, ObjectWriteReceipt, ObjectWriteReceiptRequest } from "./mutation-types.ts";
import { MUTATION_JOURNAL_DIRECTORY } from "./vault/confined-filesystem.ts";
export { MUTATION_JOURNAL_DIRECTORY };
type CommittedMutationKind = "object_created" | "object_updated" | "object_deleted";
export declare function mutationFingerprint(value: unknown): string;
/** Admit only trusted existing ancestors of the native receipt directory. */
export declare function hasMutationReceiptScope(store: FileStore): Promise<boolean>;
/** Read exactly one committed journal entry without consulting or repairing the source. */
export declare function readMutationReceipt(store: FileStore, { requestId, type, id }: ObjectWriteReceiptRequest, signal?: AbortSignal): Promise<ObjectWriteReceipt | null>;
/** Must run while holding the source process lock, including before legacy writes. */
export declare function recoverPendingMutation(store: FileStore, type: string, id: string, signal?: AbortSignal): Promise<void>;
/** Caller holds the process lock. Do not prune until the empty pending inventory is durable. */
export declare function pruneMutationJournal(store: FileStore, retention: JournalRetention, latest?: string): Promise<void>;
/** Settle publication intent before startup maintenance can rename its source path. */
export declare function recoverPendingMutations(store: FileStore, signal?: AbortSignal): Promise<void>;
/** Caller holds FileStore.withProcessLock. A prepared record is recoverable across process failure. */
export declare function executeMutation(store: FileStore, request: ObjectMutationRequest, signal?: AbortSignal, observe?: (phase: MutationPhase) => Promise<void>, onCommitted?: (kind: CommittedMutationKind) => void, onHistoricalReplayWithSuccessor?: () => void): Promise<ObjectMutationResult>;
