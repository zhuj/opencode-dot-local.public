import type { WatchSource } from "../../lib/vault/watcher.ts";
export interface PublishedProjectionSources {
    readonly generation: number;
    /** Exact SHA-256 byte hashes committed with the durable projection generation. */
    readonly fingerprints: ReadonlyMap<string, string>;
    /** An optimistic database write has not yet recorded filesystem completion. */
    readonly pendingSourceWrite?: boolean;
}
export interface ProjectionRefreshResult {
    readonly changed: boolean;
    readonly generation: number;
}
export interface ProjectionSourceInventoryResult {
    readonly keys: readonly string[];
    /** Incomplete discovery never establishes that unobserved sources were deleted. */
    readonly complete: boolean;
    readonly issueCodes?: readonly string[];
}
export interface ProjectionReconciliationHooks {
    /** Enter the repository's existing source queue; this class owns no source lock. */
    readonly schedule: <T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>;
    /** Complete, confined path inventory; never read every file's contents here. */
    readonly inventory: (signal: AbortSignal) => Promise<ProjectionSourceInventoryResult>;
    readonly fingerprint: (key: string, signal: AbortSignal) => Promise<string | null>;
    /** Read current SQLite state each time, including newer foreground publications. */
    readonly published: () => PublishedProjectionSources | undefined | Promise<PublishedProjectionSources | undefined>;
    /** Freshly observe authoritative sources and atomically publish their projection. */
    readonly refresh: (signal: AbortSignal) => Promise<ProjectionRefreshResult>;
    /** Validate the complete previous read projection; a file-hash manifest alone is insufficient. */
    readonly startupFallback?: () => {
        readonly generation: number;
        readonly inventorySize?: number;
    } | undefined | Promise<{
        readonly generation: number;
        readonly inventorySize?: number;
    } | undefined>;
}
export interface ProjectionReconciliationReport extends ProjectionRefreshResult {
    readonly sampled: number;
    readonly inventorySize: number;
    readonly invalidationGeneration: number;
}
export interface ProjectionReconciliationWarning {
    readonly component: "model-studio";
    readonly context: "projection-reconciliation";
    readonly code: string;
    readonly message: string;
    readonly phase: "watch" | "startup" | "reconcile" | "shutdown" | "observer";
}
export interface ProjectionReconciliationOptions {
    readonly watcher?: WatchSource;
    readonly debounceMs?: number;
    readonly rescanIntervalMs?: number;
    readonly batchSize?: number;
    readonly maxPasses?: number;
    readonly random?: () => number;
    readonly onChange?: (report: ProjectionReconciliationReport) => void | Promise<void>;
    /** Called after leaving the repository queue, including unchanged checks. */
    readonly onComplete?: (report: ProjectionReconciliationReport) => void | Promise<void>;
    /** Receives safe codes/context only, never source paths, contents or raw error text. */
    readonly onError?: (warning: ProjectionReconciliationWarning) => void | Promise<void>;
}
/**
 * Filesystem notifications are hints. Durable input hashes decide whether work is
 * needed; randomized sweeps recover missed changes without rereading every file.
 */
export declare class ProjectionReconciliation {
    private readonly hooks;
    private readonly options;
    private readonly debounceMs;
    private readonly rescanIntervalMs;
    private readonly batchSize;
    private readonly maxPasses;
    private readonly random;
    private readonly abort;
    private readonly pendingKeys;
    private sweep;
    private sweepKeys;
    private force;
    private periodicRequested;
    private generation;
    private failures;
    private started;
    private stopped;
    private watchActive;
    private watcherClosing?;
    private starting?;
    private running?;
    private completed?;
    private closing?;
    private debounce?;
    private periodic?;
    constructor(hooks: ProjectionReconciliationHooks, options?: ProjectionReconciliationOptions);
    get syncing(): boolean;
    get dirty(): boolean;
    get invalidationGeneration(): number;
    get watching(): boolean;
    private ensureOpen;
    private report;
    start(): Promise<ProjectionReconciliationReport>;
    private initialize;
    /** Coalesce known add/change/unlink/rename sides; inventory establishes membership. */
    invalidate(key: string): void;
    /** An explicit unknown invalidation or repair request requires a fresh observation. */
    requestResync(): void;
    resync(signal?: AbortSignal): Promise<ProjectionReconciliationReport>;
    /** One periodic batch; also useful for an operator-requested integrity check. */
    check(signal?: AbortSignal): Promise<ProjectionReconciliationReport>;
    private waitForGeneration;
    private armDebounce;
    private randomUnit;
    private armPeriodic;
    private sample;
    private pass;
    private run;
    private stopTimers;
    private closeWatcher;
    shutdown(): Promise<void>;
}
