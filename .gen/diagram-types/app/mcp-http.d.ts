import type { IncomingMessage, ServerResponse } from "node:http";
import { type McpServerFactory } from "@modelcontextprotocol/server";
/** Adapt the same server factory used by stdio; protocol instances remain request-scoped. */
export declare function createMcpHttpEndpoint(factory: McpServerFactory): {
    handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
    close(): Promise<void>;
};
