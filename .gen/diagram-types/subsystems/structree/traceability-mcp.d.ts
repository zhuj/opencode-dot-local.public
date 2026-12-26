import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
/** Application semantics are additive; custom registries do not acquire this tool by name. */
export declare function registerObjectTraceabilityTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
