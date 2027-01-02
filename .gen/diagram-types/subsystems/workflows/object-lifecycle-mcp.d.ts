import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
export declare function registerObjectLifecycleTools(server: McpServer, facade: ObjectFacade, options: McpToolOptions & {
    readonly strictReadOnly?: boolean;
}): void;
