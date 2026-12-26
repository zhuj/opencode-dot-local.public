export declare class FrameworkError extends Error {
    readonly code: string;
    readonly details: Record<string, unknown>;
    constructor(code: string, message: string, details?: Record<string, unknown>, options?: ErrorOptions);
}
export declare function asFrameworkError(error: unknown, code?: string): FrameworkError;
