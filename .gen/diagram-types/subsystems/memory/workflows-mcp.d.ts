import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
/** Compact intent tools; generic CRUD remains available for advanced authored fields. */
export declare function registerMemoryWorkflowTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
