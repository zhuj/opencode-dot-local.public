import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
export interface TraceabilityToolOptions extends McpToolOptions {
    readonly projectRoot?: string;
}
/** A host supplies its trusted project root; requests never choose an arbitrary filesystem root. */
export declare function registerTraceabilityTools(server: McpServer, facade: ObjectFacade, options?: TraceabilityToolOptions): void;
