import { type AgentConfig, type AgentProfile, type VoiceProviderConfig } from "./contracts.ts";
export declare function parseAgentProfile(value: unknown): AgentProfile;
/** Parse ordered CLI provider specs using the same validation as agent config. */
export declare function parseVoiceProviderSpecs(specs: readonly string[]): VoiceProviderConfig[];
/** Parse only explicitly provided configuration. This function performs no discovery or launches. */
export declare function parseAgentConfig(value: unknown): AgentConfig;
export declare function loadAgentConfig(filename: string, options: {
    projectRoot: string;
}): Promise<AgentConfig>;
/** Resolve a trusted profile once; browsers never supply this command or PATH. */
export declare function resolveAgentExecutable(profile: Pick<AgentProfile, "command" | "env">, projectRoot: string): Promise<string>;
