export interface SourcePerformanceEvent {
    /** Milliseconds since the Unix epoch, captured when the stage completes. */
    readonly timestamp: number;
    readonly component: "model-studio";
    readonly context: "source-performance";
    readonly operationId: string;
    readonly stage: string;
    /** Inclusive wall time. Nested stages must not be added together. */
    readonly durationMs: number;
    readonly outcome: "ok" | "error";
    readonly counts?: Readonly<Record<string, number>>;
    readonly code?: string;
}
export type SourcePerformanceReporter = (event: SourcePerformanceEvent) => void | Promise<void>;
/** Correlates repository/service spans with the server-generated X-Request-ID. */
export declare function traceSourceRequest<T>(requestId: string, work: () => T): T;
/** Call after JSON serialization and before headers are sent. */
export declare function sourcePerformanceHeaders(bytes: number): Record<string, string>;
/** Optional structured logs and bounded HTTP timings; neither changes operation outcomes. */
export declare class SourcePerformanceTrace {
    private readonly context;
    private readonly reporter;
    constructor(reporter?: SourcePerformanceReporter, enabled?: boolean);
    measure<T>(stage: string, work: () => T, counts?: (result: Awaited<T>) => Readonly<Record<string, number>>): T;
    /** Measures only time until a queued/locked callback starts, excluding its work. */
    queue<T>(stage: string, enqueue: (start: () => Promise<T>) => Promise<T>, work: () => Promise<T>): Promise<T>;
    private record;
}
