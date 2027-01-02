import type { CallToolResult } from "@modelcontextprotocol/server";
export declare const MCP_BUDGET_DEFAULT: number;
export declare const MCP_BUDGET_MIN = 1024;
export declare const MCP_BUDGET_MAX: number;
/** Serialized tool-result bytes, including text compatibility content and metadata. */
export declare function mcpResultBytes(result: CallToolResult): number;
export interface McpResultBudget {
    readonly maxBytes: number;
    /** Array paths in omission order. Whole rows are removed; schemas are never cut apart. */
    readonly arrays: readonly (readonly string[])[];
    /** Recovery guidance when a successful result cannot fit the budget. */
    readonly overflow?: {
        readonly message: string;
        readonly nextAction: string;
    };
}
/** Opt-in bounded projections. Legacy full-result contracts are left to their callers. */
export declare function boundMcpResult(result: CallToolResult, options: McpResultBudget): CallToolResult;
