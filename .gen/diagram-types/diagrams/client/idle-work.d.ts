/** Optional view maintenance only. Durable writes and edit acknowledgements never use this queue. */
export interface IdleWorkTask {
    readonly signal: AbortSignal;
    isCurrent(): boolean;
    /** Check cancellation and yield to another idle slice after the current budget is spent. */
    checkpoint(): Promise<void>;
}
export interface IdleWorkScope {
    schedule(key: string, work: (task: IdleWorkTask) => void | Promise<void>): void;
    cancel(key: string): void;
    dispose(): void;
}
export interface IdleWorkDeadline {
    timeRemaining(): number;
}
export interface IdleWorkClock {
    now(): number;
    timer(callback: () => void, delay: number): number;
    clearTimer(id: number): void;
    idle(callback: (deadline: IdleWorkDeadline) => void): number;
    cancelIdle(id: number): void;
}
export interface IdleWorkQueue extends IdleWorkScope {
    /** New input interrupts optional work, retaining only the latest job for each key. */
    activity(): void;
    clear(): void;
    scope(name: string): IdleWorkScope;
}
/** Latest job wins per key. Input or replacement aborts active work at its next yield/await.
 * Jobs must check isCurrent before publishing asynchronous results and use checkpoint in loops.
 * Every start follows the quiet interval, including the browser's bounded idle
 * fallback. Input cancels pending starts and active checkpoint continuations. */
export declare function createIdleWorkQueue(options?: {
    quietMs?: number;
    sliceMs?: number;
    clock?: IdleWorkClock;
    onError?: (error: unknown, key: string) => void;
}): IdleWorkQueue;
