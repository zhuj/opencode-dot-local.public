import type { AgentMcpServerConfig, AgentProfile } from "./contracts.ts";
export interface NativeMcpEntry {
    id: string;
    source: string;
    shape: "v1" | "v2";
    definition: Record<string, unknown>;
    delegated: boolean;
    managed: boolean;
}
export interface NativeMcpDiscovery {
    servers: AgentMcpServerConfig[];
    diagnostics: string[];
    complete: boolean;
    sources: string[];
    /** Host-only configuration: may contain credentials. Do not send this to the browser. */
    entries: NativeMcpEntry[];
}
/** JSONC parser preserving strings while removing comments and trailing commas. */
export declare function parseJsonc(source: string): unknown;
/** A bounded snapshot of known native configuration files; never executes them. */
export declare function discoverOpenCodeMcp(cwd: string, profile: AgentProfile, options?: {
    major?: 1 | 2;
}): Promise<NativeMcpDiscovery>;
/** Version-specific inline overlay. Original files and credentials are never modified. */
export declare function prepareNativeMcpOverride(major: 1 | 2, discovery: NativeMcpDiscovery, env: NodeJS.ProcessEnv): {
    env: Record<string, string>;
    applied: boolean;
    diagnostics: string[];
};
