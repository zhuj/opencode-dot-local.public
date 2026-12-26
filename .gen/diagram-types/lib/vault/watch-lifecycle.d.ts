import type { FileChange, WatchSource } from "./watcher.ts";
export declare class WatchStoppedError extends Error {
    constructor();
}
export interface WatchLifecycleOptions<Report> {
    readonly watcher?: WatchSource | undefined;
    readonly debounceMs?: number;
    readonly rescanIntervalMs?: number;
    readonly maxPasses?: number;
    readonly onChange?: (change: FileChange) => void;
    readonly onComplete?: (report: Report) => void;
    readonly onError?: (error: unknown) => void;
}
/** Owns automatic reconciliation and its waiters; the host owns cancellation of the actual work. */
export declare class WatchLifecycle<Report> {
    private readonly reconcile;
    private readonly options;
    private readonly debounceMs;
    private readonly rescanIntervalMs;
    private readonly maxPasses;
    private running;
    private startPromise;
    private shutdownPromise;
    private debounce;
    private periodic;
    private changed;
    private started;
    private stopped;
    constructor(reconcile: () => Promise<Report>, options?: WatchLifecycleOptions<Report>);
    get syncing(): boolean;
    get dirty(): boolean;
    private ensureOpen;
    private reportError;
    start(): Promise<Report>;
    private initialize;
    private startPeriodicResync;
    /**
     * Periodic recovery must not wait for the event debounce: a debounce longer than the
     * rescan interval would otherwise reset the pending timer on every tick forever.
     */
    private requestPeriodicResync;
    requestResync(): void;
    resync(signal?: AbortSignal): Promise<Report>;
    private stopTimers;
    shutdown(): Promise<void>;
}
export declare function waitForShared<Value>(promise: Promise<Value>, signal?: AbortSignal): Promise<Value>;
