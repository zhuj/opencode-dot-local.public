import { type McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
export declare const KNOWLEDGE_GRAPH_META = "object-mcp/knowledge-graph";
export declare const KNOWLEDGE_GRAPH_RESOURCE_URI = "memory://knowledge-graph";
export declare function registerKnowledgeGraphTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions & {
    readonly strictReadOnly?: boolean;
}): void;
