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
    major: 2;
}
export interface OpenCodeRuntimeOptions extends AgentRuntimeCallbacks {
    profile: AgentProfile;
    cwd: string;
    mcpServers: AcpMcpServer[];
    nativeSessionId?: string;
    nativeMcp?: NativeMcpDiscovery;
    signal?: AbortSignal;
}
export declare const OPEN_CODE_VERSION_REQUIREMENT = "OpenCode V2 requires a stable release from 2.7.0 up to (but not including) 3.0.0.";
export declare function isSupportedOpenCodeVersion(value: unknown): value is OpenCodeVersion;
/** No shell and no model turn: inspect the configured binary's own version. */
export declare function detectOpenCodeVersion(command: string, cwd: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<OpenCodeVersion>;
/** Check prompt prerequisites without opening a session. knownVersion reuses discovery's version check. */
export declare function probeOpenCodeProfile(profile: AgentProfile, cwd: string, signal?: AbortSignal, knownVersion?: OpenCodeVersion): Promise<AgentProfileSummary>;
/** One connection and one native session; the scheduler owns all queued follow-up prompts. */
export declare function createOpenCodeRuntime(options: OpenCodeRuntimeOptions): Promise<AgentRuntime>;
