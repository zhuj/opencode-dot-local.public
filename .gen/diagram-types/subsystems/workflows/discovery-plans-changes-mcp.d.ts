import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
/** Workflow records are application contracts and never installed on a generic custom registry. */
export declare function registerDiscoveryPlanChangeTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
