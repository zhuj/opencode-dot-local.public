/** A replacement or cancellation can never publish an obsolete query result. */
export declare class LatestQueryTask<T> {
    private generation;
    private controller?;
    private closed;
    get pending(): boolean;
    run(work: (signal: AbortSignal) => Promise<T>): Promise<T | undefined>;
    cancel(): void;
    dispose(): void;
}
