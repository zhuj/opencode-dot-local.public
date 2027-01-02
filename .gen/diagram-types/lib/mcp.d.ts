import { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "./mcp-tool-context.ts";
import { type ObjectFacade } from "./types.ts";
export { effectMcpSchema } from "./mcp-input.ts";
export type { McpToolOptions } from "./mcp-tool-context.ts";
/** The host owns the facade lifetime and reserves the generated tool names. */
export declare function registerObjectTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
/** The caller owns the facade lifetime, so closing one transport does not stop other clients. */
export declare function createMcpServer(facade: ObjectFacade, info?: {
    name: string;
    version: string;
}, options?: McpToolOptions): McpServer;
