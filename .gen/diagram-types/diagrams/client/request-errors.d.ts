import type { Diagnostic } from "../contracts.js";
export interface RequestContext {
    method: string;
    path: string;
    requestId?: string;
}
export declare class ApiError extends Error {
    readonly details: Diagnostic[];
    readonly status: number;
    readonly code: string;
    readonly request: RequestContext;
    constructor(message: string, details: Diagnostic[], status: number, code: string, request: RequestContext);
}
/** Keep the server's reason and request context instead of reducing every 409 to a conflict. */
export declare function readApiResponse<T>(response: Response, request: RequestContext): Promise<T>;
export declare function describeError(error: unknown): string;
/** Log once at the failing request, even if a caller handles the error without a banner. */
export declare function logClientError(error: unknown, context?: string): void;
export declare function isVersionConflict(error: unknown): boolean;
