import { type AgentProfile, type AgentProfileSummary, type AgentRuntime, type AgentRuntimeCallbacks } from "../contracts.ts";
import { type NativeMcpDiscovery } from "../native-mcp.ts";
export type AcpMcpServer = {
    type: "http";
    name: string;
    url: string;
    headers: Array<{
        name: string;
        value: string;
    }>;
} | {
    name: string;
    command: string;
    args: string[];
    env: Array<{
        name: string;
        value: string;
    }>;
};
export interface OpenCodeVersion {
    version: string;
    major: 1 | 2;
}
export interface OpenCodeRuntimeOptions extends AgentRuntimeCallbacks {
    profile: AgentProfile;
    cwd: string;
    mcpServers: AcpMcpServer[];
    nativeSessionId?: string;
    nativeMcp?: NativeMcpDiscovery;
    signal?: AbortSignal;
}
/** No shell and no model turn: inspect the configured binary's own version. */
export declare function detectOpenCodeVersion(command: string, cwd: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<OpenCodeVersion>;
/** v1 starts a private HTTP listener; explicit flags override inherited network settings. */
export declare function openCodeLaunchArgs(profile: AgentProfile, version: OpenCodeVersion): string[];
/** Check prompt prerequisites without opening a session. knownVersion reuses discovery's version check. */
export declare function probeOpenCodeProfile(profile: AgentProfile, cwd: string, signal?: AbortSignal, knownVersion?: OpenCodeVersion): Promise<AgentProfileSummary>;
/** One connection and one native session; the scheduler owns all queued follow-up prompts. */
export declare function createOpenCodeRuntime(options: OpenCodeRuntimeOptions): Promise<AgentRuntime>;
