import type { IncomingMessage, ServerResponse } from "node:http";
import { type ServerExtension } from "@modelcontextprotocol/server";
import { type AgentContext, type AgentRuntimeOrigin, type AgentToolInput } from "./contracts.ts";
import type { EditorMcpBroker } from "./mcp-connections.ts";
export declare function editorToolName(serverId: string, toolName: string): string;
export interface EditorToolOrigin {
    sessionId?: string;
    runId?: string;
    invocationId?: string;
    context?: AgentContext;
}
/** A revocable credential and fixed context for one owned ACP process generation. */
export declare class EditorMcpGateway {
    private readonly broker;
    private readonly readContext;
    private readonly options;
    private readonly grants;
    private origin?;
    private closed;
    constructor(broker: EditorMcpBroker, readContext: (context: AgentContext) => Promise<unknown>, options?: {
        dotLocalSkills?: ServerExtension;
        invokeTool?(input: AgentToolInput, signal?: AbortSignal, origin?: EditorToolOrigin): Promise<unknown>;
    });
    bind(origin: string): void;
    grant(context: AgentContext, allowedServers?: ReadonlySet<string>, signal?: AbortSignal, origin?: AgentRuntimeOrigin & {
        sessionId: string;
    }): Promise<{
        descriptor: {
            name: string;
            type: "http";
            url: string;
            headers: {
                name: string;
                value: string;
            }[];
        };
        diagnostics: string[];
        revoke: () => Promise<void>;
    }>;
    private register;
    handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean>;
    close(): Promise<void>;
}
