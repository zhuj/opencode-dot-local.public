import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import { type ObjectFacade } from "../../lib/types.ts";
/** Application-only tools require the actual memory schema and its relation semantics. */
export declare function registerMemoryTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
