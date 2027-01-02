import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import { type ObjectFacade } from "../../lib/types.ts";
import type { FileBackend } from "../file-tools.ts";
export interface WorkflowHostFeatures {
    readonly validation?: boolean;
    readonly materialization?: boolean;
    readonly doctor?: boolean;
    readonly sourceRepair?: boolean;
}
/** Compact discovery avoids serializing or hashing every registered object schema. */
export declare function describeWorkflowCapabilitySummary(facade: ObjectFacade, server?: McpServer): Record<string, unknown>;
export declare function registerFileBackend(server: McpServer, kind: "memory" | "progress", backend: FileBackend): void;
export declare function registerWorkflowHostFeatures(facade: ObjectFacade, features: WorkflowHostFeatures): void;
/** Describe effective behavior, never credentials or inferred deployment guarantees. */
export declare function describeWorkflowCapabilities(facade: ObjectFacade, server?: McpServer): Record<string, unknown>;
export declare function registerWorkflowCapabilities(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
