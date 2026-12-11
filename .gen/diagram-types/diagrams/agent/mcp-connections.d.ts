import { type AgentMcpServerConfig, type AgentToolCatalog, type AgentToolInput } from "./contracts.ts";
export interface McpToolDefinition {
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
    annotations?: Record<string, unknown>;
}
export interface EditorMcpConnection {
    listTools(cursor?: string): Promise<{
        tools: McpToolDefinition[];
        nextCursor?: string;
    }>;
    callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
    close(): Promise<void>;
}
export interface EditorMcpSource {
    id: string;
    label?: string;
    enabled?: boolean;
    connect(): Promise<EditorMcpConnection>;
}
/** A shared catalog owns connections; browsing never creates one connection per session. */
export declare class EditorMcpBroker {
    private readonly options;
    private readonly sources;
    private readonly connections;
    private cache?;
    private refreshing?;
    private active;
    private closed;
    constructor(sources: EditorMcpSource[], options?: {
        diagnostics?: string[];
        cacheMs?: number;
        maxActiveCalls?: number;
    });
    private connection;
    private drop;
    list(force?: boolean): Promise<AgentToolCatalog>;
    private discover;
    invoke(input: AgentToolInput, signal?: AbortSignal): Promise<unknown>;
    close(): Promise<void>;
}
/** Production SDK adapter. Dependency loading does not occur on disabled editor startup. */
export declare function configuredMcpSource(config: AgentMcpServerConfig, projectRoot: string): EditorMcpSource;
