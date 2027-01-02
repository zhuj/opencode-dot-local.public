import { type FrameworkConfigInput } from "./config.ts";
import { FrameworkError } from "./errors.ts";
import type { MutationPhase, ObjectMutationRequest, ObjectMutationResult, ObjectWriteReceiptReader } from "./mutation-types.ts";
import { ObjectRegistry } from "./registry.ts";
import { type SourceGraphSnapshot } from "./source-graph.ts";
import { type EmbeddingProvider, type FrameworkConfig, type ObjectDefinition, type ObjectFacade, type ObjectListOptions, type ObjectListResult, type ReadObject, type RelationsRequest, type RelationsResponse, type SearchFieldFilter, type SearchRequest, type SearchResponse, type SearchSourceObservation, type StoredObject, type SyncReport } from "./types.ts";
import { type OwnerBoundVaultAdmission, VAULT_ADMISSION, type VaultAdmission } from "./vault/owner-admission.ts";
import type { VaultOwnerBindingOptions } from "./vault/owner-binding.ts";
import { OWNER_BOUND_STORAGE } from "./vault/owner-storage.ts";
export type FrameworkEvent = {
    readonly kind: "object_created" | "object_updated" | "object_deleted";
    readonly source: "tool";
    readonly type: string;
    readonly id: string;
} | {
    readonly kind: "source_changed";
    readonly source: "filesystem";
    readonly path: string;
} | {
    readonly kind: "sync_completed";
    readonly source: "filesystem";
    readonly report: SyncReport;
};
interface FrameworkOptions {
    readonly config?: FrameworkConfigInput;
    readonly baseDirectory?: string;
    readonly embeddingProvider?: EmbeddingProvider;
    readonly reconciliation?: "maintenance" | "projection";
    /** Wait for startup reconciliation before returning. Defaults to true. */
    readonly waitForStartup?: boolean;
    readonly onError?: (error: FrameworkError) => void;
    /** Trusted host seam for observing or fault-testing durable publication boundaries. */
    readonly mutationObserver?: (phase: MutationPhase) => Promise<void>;
    /** Application-owned config keys carried through the strict schema verbatim; defaults to none. */
    readonly passthroughSections?: readonly string[];
}
export type CreateFrameworkOptions = FrameworkOptions & ({
    readonly registry: ObjectRegistry;
    readonly definitions?: never;
} | {
    readonly definitions: readonly ObjectDefinition[];
    readonly registry?: never;
});
export declare function normalizeIdentifiers(value: unknown): unknown;
/** Exact factory-owned core instances only; no facility to attest caller delegates. */
export declare function attestOwnerBoundFramework(facade: ObjectFacade, route: VaultOwnerBindingOptions): Promise<() => void>;
export declare class ObjectFramework implements ObjectFacade {
    private readonly reconciliation;
    private readonly onError;
    private readonly mutationObserver?;
    readonly definitions: readonly ObjectDefinition[];
    readonly registry: ObjectRegistry;
    readonly config: FrameworkConfig;
    private readonly sourceLists;
    readonly listPagination: import("./types.ts").ObjectListPagination;
    private readonly runtime;
    private readonly gate;
    private readonly lifecycle;
    private readonly inFlight;
    private readonly listeners;
    private readonly store;
    private readonly journalRetention;
    private writeReceiptScope;
    private readonly relationsFacade;
    private readonly index;
    private readonly cacheBinding;
    private readonly provider;
    private readonly fingerprint;
    private readonly synchronization;
    private closing;
    private closed;
    private closePromise;
    private lastSync;
    private lastError;
    private startupReconciliation;
    private startupPending;
    private constructor();
    static create(options: CreateFrameworkOptions): Promise<ObjectFramework>;
    static [OWNER_BOUND_STORAGE](options: CreateFrameworkOptions, admission?: OwnerBoundVaultAdmission): Promise<ObjectFramework>;
    static [VAULT_ADMISSION](options: CreateFrameworkOptions, admission: VaultAdmission): Promise<ObjectFramework>;
    private static createConfigured;
    /** Resolves with the startup reconciliation report, or rejects with its failure. */
    waitForStartup(): Promise<SyncReport>;
    private ensureOpen;
    private run;
    private trackOperation;
    private commit;
    private reportError;
    onEvent(listener: (event: FrameworkEvent) => void): () => void;
    private emit;
    requestResync(): void;
    private indexMutation;
    create(type: string, object: unknown, body?: string, signal?: AbortSignal): Promise<StoredObject>;
    get(type: string, id: string, signal?: AbortSignal): Promise<ReadObject>;
    observeSearchSources(type: string, signal?: AbortSignal): Promise<SearchSourceObservation>;
    update(type: string, id: string, object: unknown, body: string, expectedChecksum: string, signal?: AbortSignal): Promise<StoredObject>;
    delete(type: string, id: string, expectedChecksum: string, signal?: AbortSignal): Promise<{
        type: string;
        id: string;
        deleted: true;
    }>;
    mutate(request: ObjectMutationRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
    get getWriteReceipt(): ObjectWriteReceiptReader | undefined;
    private readonly readWriteReceipt;
    list(type: string, options?: ObjectListOptions, signal?: AbortSignal): Promise<ObjectListResult>;
    /**
     * Answers a question about the relation graph: which objects a change reaches, and
     * which objects justify a change. The graph is read from the Markdown sources, so the
     * answer reflects the vault as it is on disk rather than the derived search index.
     */
    relations(request: RelationsRequest, signal?: AbortSignal): Promise<RelationsResponse>;
    sourceGraph(signal?: AbortSignal, types?: readonly string[]): Promise<SourceGraphSnapshot>;
    resync(signal?: AbortSignal): Promise<SyncReport>;
    /**
     * Ensures the embedding provider can serve embeddings, fetching a missing model snapshot when the
     * configuration permits it. A failure is recorded as the last error and rethrown, so the host can
     * decide whether to keep serving the full-text path.
     */
    prepareEmbeddings(signal?: AbortSignal): Promise<void>;
    private reconcile;
    search(request: SearchRequest, signal?: AbortSignal, fieldFilters?: readonly SearchFieldFilter[]): Promise<SearchResponse>;
    status(): Record<string, unknown>;
    close(): Promise<void>;
}
export declare const createFramework: (options: CreateFrameworkOptions) => Promise<ObjectFramework>;
/** Internal composition for the coordinated cutover; public startup remains legacy. */
export declare const createOwnerBoundFramework: (options: CreateFrameworkOptions, admission?: OwnerBoundVaultAdmission) => Promise<ObjectFramework>;
/** Internal: a selected legacy proof transfers to the store; a bound proof remains caller-owned. */
export declare function createFrameworkWithAdmission(options: CreateFrameworkOptions, admission: VaultAdmission): Promise<ObjectFramework>;
export {};
