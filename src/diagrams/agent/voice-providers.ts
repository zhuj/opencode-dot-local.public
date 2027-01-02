import path from "node:path";
import { AgentError, type VoiceCapability, type VoiceProviderConfig } from "./contracts.ts";
import { resolveAgentExecutable } from "./profile-config.ts";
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

export function voiceProviderLabel(provider: VoiceProviderConfig): string {
  if (provider.label) return provider.label;
  return provider.kind === "command" ? path.basename(provider.command) : provider.model;
}

export function effectiveCapabilities(provider: VoiceProviderConfig): VoiceCapability[] {
  const defaults: VoiceCapability[] =
    provider.kind === "omni-http" ? ["transcribe", "interpret"] : ["transcribe"];
  const declared = provider.capabilities ?? defaults;
  return declared.filter(
    (capability) => capability === "transcribe" || provider.actions === true,
  ) as VoiceCapability[];
}

export async function prepareVoiceProviders(
  providers: VoiceProviderConfig[] | undefined,
  options: { projectRoot: string; enabled: boolean },
): Promise<PreparedProvider[]> {
  const prepared: PreparedProvider[] = [];
  for (const config of providers ?? []) {
    const label = voiceProviderLabel(config);
    const capabilities = effectiveCapabilities(config);
    const canInterpret = config.actions === true && capabilities.includes("interpret");
    const base = { config, label, capabilities, canInterpret };
    if (config.kind === "command") {
      if (!options.enabled) {
        prepared.push({ ...base, available: false });
        continue;
      }
      try {
        const resolvedCommand = await resolveAgentExecutable(
          { command: config.command, env: config.env },
          options.projectRoot,
        );
        prepared.push({ ...base, resolvedCommand, available: true });
      } catch {
        prepared.push({ ...base, available: false });
      }
    } else {
      prepared.push({
        ...base,
        available: options.enabled,
        // No apiKeyEnv configured means keyless by design (loopback inference).
        keyConfigured:
          config.apiKeyEnv === undefined ? true : Boolean(process.env[config.apiKeyEnv]),
      });
    }
  }
  return prepared;
}

export function voiceDiscovery(prepared: PreparedProvider[]): VoiceProviderDiscovery[] {
  return prepared.map((provider) => ({
    label: provider.label,
    kind: provider.config.kind,
    available: provider.available,
    ...(provider.config.kind !== "command" ? { keyConfigured: provider.keyConfigured } : {}),
    capabilities: provider.canInterpret
      ? provider.capabilities
      : provider.capabilities.filter((capability) => capability !== "interpret"),
    actions: provider.canInterpret,
  }));
}

export function voiceFailureError(
  attemptedFailures: VoiceFailureKind[],
  attemptedExternalLabels: string[],
  noAttemptReason: "unavailable" | "too-large",
): AgentError {
  const suffix = attemptedExternalLabels.length
    ? ` The recording was sent to: ${attemptedExternalLabels.join(", ")}.`
    : "";
  if (!attemptedFailures.length) {
    if (noAttemptReason === "too-large")
      return new AgentError(
        "VOICE_AUDIO_TOO_LARGE",
        `The recording exceeds the configured voice provider size limit.${suffix}`,
        413,
      );
    return new AgentError(
      "VOICE_UNAVAILABLE",
      `No configured voice-to-text provider is available on this host.${suffix}`,
      503,
    );
  }
  if (attemptedFailures.every((failure) => failure === "empty"))
    return new AgentError(
      "VOICE_PROVIDER_EMPTY",
      `The voice provider returned no speech text.${suffix}`,
      502,
    );
  if (attemptedFailures.at(-1) === "timeout")
    return new AgentError(
      "VOICE_PROVIDER_TIMEOUT",
      `The voice-to-text provider timed out. Try a shorter recording.${suffix}`,
      504,
    );
  return new AgentError(
    "VOICE_PROVIDER_FAILED",
    `The voice-to-text provider could not transcribe this recording.${suffix}`,
    502,
  );
}

/** Resolved credential for a provider: undefined when keyless by design. */
export function voiceProviderKey(config: VoiceProviderConfig): string | undefined {
  if (config.kind === "command" || config.apiKeyEnv === undefined) return undefined;
  return process.env[config.apiKeyEnv];
}

/** True when a configured credential is required but missing. */
export function voiceProviderKeyMissing(config: VoiceProviderConfig): boolean {
  return config.kind !== "command" && config.apiKeyEnv !== undefined && !voiceProviderKey(config);
}
