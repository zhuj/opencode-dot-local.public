import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
/** Intent tools are application-only and require the actual work-item schema and relation contract. */
export declare function registerProgressTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
