import type { OpenCodeVersion } from "./adapters/opencode.ts";
import { type AgentConfig, type AgentProfile, type AgentProfileSummary } from "./contracts.ts";
/** These are the installed commands supported by the current runtime adapter. */
export declare const AUTO_AGENT_COMMANDS: readonly ["opencode2", "opencode"];
export type AutoAgentCommand = (typeof AUTO_AGENT_COMMANDS)[number];
export interface AgentDiscoveryDiagnostic {
    candidate: AutoAgentCommand | "PATH";
    status: "ready" | "missing" | "duplicate" | "unavailable" | "timeout" | "limited";
    message: string;
    command?: string;
    profileId?: string;
    version?: string;
}
export interface AgentAutoDiscovery {
    /** No supported ACP peer was found when config is absent. */
    config?: AgentConfig;
    /** Completed initialization probes, for seeding the host without probing twice. */
    summaries: AgentProfileSummary[];
    diagnostics: AgentDiscoveryDiagnostic[];
}
type Probe = (profile: AgentProfile, projectRoot: string, signal?: AbortSignal, knownVersion?: OpenCodeVersion) => Promise<AgentProfileSummary>;
type VersionDetector = (profile: AgentProfile, projectRoot: string, signal?: AbortSignal) => Promise<OpenCodeVersion>;
export interface AgentAutoDiscoveryOptions {
    projectRoot: string;
    /** PATH lookup environment only; inherited runtime secrets are never copied into generated profiles. */
    env?: NodeJS.ProcessEnv;
    signal?: AbortSignal;
    probeTimeoutMs?: number;
    detectVersion?: VersionDetector;
    probe?: Probe;
}
/** Opt-in, bounded discovery. It never writes config, installs software, creates a session or sends a prompt. */
export declare function discoverAgentConfig(options: AgentAutoDiscoveryOptions): Promise<AgentAutoDiscovery>;
export {};
