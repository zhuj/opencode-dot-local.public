export interface SyntaxLimits {
    maxInputBytes: number;
    maxDepth: number;
    maxNodes: number;
}
export type JsonSyntaxErrorCode = "SYNTAX_ERROR" | "DUPLICATE_KEY" | "UNSAFE_KEY" | "LIMIT_EXCEEDED" | "LOSSY_REPAIR";
export declare class JsonSyntaxError extends Error {
    readonly code: JsonSyntaxErrorCode;
    readonly position?: number | undefined;
    constructor(message: string, code?: JsonSyntaxErrorCode, position?: number | undefined);
}
export declare function parseJsonText(input: string, limits: SyntaxLimits): {
    value: unknown;
    repaired: boolean;
    json: string;
};
