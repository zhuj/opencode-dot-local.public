import type { FileStore } from "./filesystem.ts";
import type { JournalRetention } from "./journal-retention.ts";
import type { MutationPhase, ObjectMutationRequest, ObjectMutationResult } from "./mutation-types.ts";
/** Authoritative recovery records: never put this directory in the disposable index. */
export declare const MUTATION_JOURNAL_DIRECTORY = ".object-mcp-operations";
type CommittedMutationKind = "object_created" | "object_updated" | "object_deleted";
export declare function mutationFingerprint(value: unknown): string;
/** Must run while holding the source process lock, including before legacy writes. */
export declare function recoverPendingMutation(store: FileStore, type: string, id: string, signal?: AbortSignal): Promise<void>;
/** Caller holds the process lock. A receipted write may still have a pending pointer. */
export declare function pruneMutationJournal(store: FileStore, retention: JournalRetention, latest?: string): Promise<void>;
/** Settle publication intent before startup maintenance can rename its source path. */
export declare function recoverPendingMutations(store: FileStore, signal?: AbortSignal): Promise<void>;
/** Caller holds FileStore.withProcessLock. A prepared record is recoverable across process failure. */
export declare function executeMutation(store: FileStore, request: ObjectMutationRequest, signal?: AbortSignal, observe?: (phase: MutationPhase) => Promise<void>, onCommitted?: (kind: CommittedMutationKind) => void): Promise<ObjectMutationResult>;
export {};
