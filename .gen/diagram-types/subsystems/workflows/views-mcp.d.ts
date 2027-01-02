import { type McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
/** Strict input avoids adding unbudgeted repair metadata to the bounded context result. */
export declare function registerWorkflowViewTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions, host?: {
    readonly projectRoot?: string;
}): void;
