export type SourceRetryCode = "EAGAIN" | "EBUSY";
export type SourceRetryReport = {
    readonly state: "retrying";
    readonly code: SourceRetryCode;
    readonly attempts: number;
} | {
    readonly state: "recovered";
    readonly code: SourceRetryCode;
    readonly attempts: number;
} | {
    readonly state: "exhausted";
    readonly code: SourceRetryCode;
    readonly attempts: number;
} | {
    readonly state: "aborted";
    readonly code: "ABORTED";
    readonly attempts: number;
};
export interface SourceRetryRuntime {
    readonly now: () => number;
    readonly wait: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}
interface SourceReadRetryOptions {
    readonly signal: AbortSignal;
    readonly report: (value: SourceRetryReport) => void;
    readonly runtime?: SourceRetryRuntime;
}
export declare function retryableSourceErrorCode(error: unknown): SourceRetryCode | undefined;
export declare function withSourceReadRetryScope<A>(options: SourceReadRetryOptions, operation: () => Promise<A>): Promise<A>;
/** Retries document-file open and positional-read calls, not directory traversal operations. */
export declare function retrySourceFileOperation<A>(operation: () => Promise<A>): Promise<A>;
export {};
