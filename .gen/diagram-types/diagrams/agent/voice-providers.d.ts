import { AgentError, type VoiceCapability, type VoiceProviderConfig } from "./contracts.ts";
import type { VoiceFailureKind } from "./voice-command.ts";
/** Browsers only ever see this masked discovery shape (Hermes Web UI pattern). */
export interface VoiceProviderDiscovery {
    label: string;
    kind: "command" | "http" | "omni-http";
    available: boolean;
    keyConfigured?: boolean;
    capabilities: VoiceCapability[];
    actions: boolean;
}
export interface PreparedProvider {
    config: VoiceProviderConfig;
    label: string;
    resolvedCommand?: string;
    available: boolean;
    keyConfigured?: boolean;
    capabilities: VoiceCapability[];
    /** Interpret is usable only when actions are opted in per-provider. */
    canInterpret: boolean;
}
export declare function voiceProviderLabel(provider: VoiceProviderConfig): string;
export declare function effectiveCapabilities(provider: VoiceProviderConfig): VoiceCapability[];
export declare function prepareVoiceProviders(providers: VoiceProviderConfig[] | undefined, options: {
    projectRoot: string;
    enabled: boolean;
}): Promise<PreparedProvider[]>;
export declare function voiceDiscovery(prepared: PreparedProvider[]): VoiceProviderDiscovery[];
export declare function voiceFailureError(attemptedFailures: VoiceFailureKind[], attemptedExternalLabels: string[], noAttemptReason: "unavailable" | "too-large"): AgentError;
/** Resolved credential for a provider: undefined when keyless by design. */
export declare function voiceProviderKey(config: VoiceProviderConfig): string | undefined;
/** True when a configured credential is required but missing. */
export declare function voiceProviderKeyMissing(config: VoiceProviderConfig): boolean;
