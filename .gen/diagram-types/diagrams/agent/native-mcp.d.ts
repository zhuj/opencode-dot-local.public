import type { AgentMcpServerConfig, AgentProfile } from "./contracts.ts";
export interface NativeMcpEntry {
    id: string;
    source: string;
    /** Raw file syntax, not the executable's product version. */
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
export declare function discoverOpenCodeMcp(cwd: string, profile: AgentProfile): Promise<NativeMcpDiscovery>;
/** V2 inline overlay. Original files and credentials are never modified. */
export declare function prepareNativeMcpOverride(discovery: NativeMcpDiscovery, env: NodeJS.ProcessEnv): {
    env: Record<string, string>;
    applied: boolean;
    diagnostics: string[];
};
