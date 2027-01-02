import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { type OptimisticAffected } from "./optimistic-projection.js";
export type OptimisticStatus = "queued" | "sending" | "uncertain" | "conflict" | "blocked" | "failed";
export interface OptimisticMark {
    status: OptimisticStatus;
    mutationIds: readonly string[];
    message?: string;
}
export interface OptimisticMarks {
    entities: ReadonlyMap<string, OptimisticMark>;
    relationships: ReadonlyMap<string, OptimisticMark>;
    occurrences: ReadonlyMap<string, ReadonlyMap<string, OptimisticMark>>;
    views: ReadonlyMap<string, OptimisticMark>;
}
export interface OptimisticEdit {
    readonly id: string;
    readonly operations: readonly Operation[];
    readonly status: OptimisticStatus;
    readonly error?: string;
    readonly dependsOn: readonly string[];
    readonly affected: OptimisticAffected;
}
export interface OptimisticWorkingState {
    snapshot: ModelSnapshot;
    /** A client-only presentation sequence; never an authoritative source/index version. */
    generation: number;
    pending: readonly OptimisticEdit[];
    marks: OptimisticMarks;
}
export interface OptimisticEditsOptions {
    snapshot: ModelSnapshot;
    profile?: Profile;
    maxPending?: number;
    maxIssues?: number;
    maxOperations?: number;
}
export interface PreparedOptimisticEdit {
    snapshot: ModelSnapshot;
    operations: Operation[];
}
/**
 * Ordered optimistic intent over one confirmed source snapshot. Admission and publication
 * are synchronous; transport is deliberately owned by the caller. A slow/failed request
 * never turns this store into a global editor lock. There is at most one sending request,
 * but independent queued edits may pass an unresolved/failed mutation after a fresh read.
 */
export declare class OptimisticEdits {
    private confirmedSnapshot;
    private working;
    private layers;
    private settled;
    private generation;
    private confirmedObservation;
    private localDocuments;
    private publication;
    private readonly maxPending;
    private readonly maxIssues;
    private readonly maxOperations;
    private profile?;
    constructor(options: OptimisticEditsOptions);
    get confirmed(): ModelSnapshot;
    get state(): OptimisticWorkingState;
    get size(): number;
    get(id: string): OptimisticEdit | undefined;
    enqueue(id: string, operations: readonly Operation[]): OptimisticEdit;
    /** Undo of an already dispatched edit is another guarded edit, never cancellation of a write in flight. */
    compensate(originalId: string, id: string, operations: readonly Operation[]): OptimisticEdit;
    private admit;
    /** Returns true confirmed metadata, never a speculative document/revision, for the guarded write. */
    prepare(id: string): PreparedOptimisticEdit | undefined;
    sending(id: string): void;
    /** A duplicate/late receipt settles no other layer, and cannot regress a newer confirmed base. */
    confirm(id: string, snapshot: ModelSnapshot): boolean;
    reject(id: string, error: unknown): void;
    /** Keep the visible intent and issue marker; an unknown result is never automatically retried. */
    uncertain(id: string, error: unknown): void;
    /** Caller orders epochs/request-scoped receipts. Comparable older observations are also rejected here. */
    observe(snapshot: ModelSnapshot, profile?: Profile): void;
    /** Only unsent intent can be cancelled. Sending/uncertain writes require a compensating edit. */
    cancel(id: string): boolean;
    dismiss(id: string): boolean;
    /** Explicit user resolution of a foreign conflict. Does not retry uncertain or sent mutations. */
    rebase(id: string): boolean;
    private sameModel;
    private require;
    private remember;
    private dependencies;
    private dependencyIssue;
    private rebuild;
    private status;
    private entry;
    private marks;
    private publish;
}
