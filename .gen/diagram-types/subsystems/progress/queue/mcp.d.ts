import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
export interface TasksToolOptions extends McpToolOptions {
    /** Trusted host configuration, never an LLM-selected filesystem root. */
    readonly projectRoot?: string;
}
/** Task intent tools compose existing projects, source storage, workflow claims and verification. */
export declare function registerTasksTools(server: McpServer, facade: ObjectFacade, options?: TasksToolOptions): void;
