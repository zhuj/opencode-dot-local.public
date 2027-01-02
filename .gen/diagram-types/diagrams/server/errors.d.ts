export declare function publicError(error: unknown): {
    status: number;
    error: {
        code: string;
        message: string;
        details: unknown[];
    };
};
/** Keep diagnostics on stderr so the same runtime remains safe for stdio MCP. */
export declare function logServerError(error: unknown, context: string, result?: {
    status: number;
    error: {
        code: string;
        message: string;
        details: unknown[];
    };
}, trace?: {
    requestId: string;
}): void;
export declare function logServerMessage(message: string, severity: string, context: string, details?: string): void;
