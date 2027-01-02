import { AgentError, type VoiceProviderConfig } from "./contracts.ts";
import {
  reportVoiceAttemptFailure,
  runCommandProvider,
  VoiceAttemptFailure,
  type VoiceAttemptFailureHandler,
  type VoiceFailureKind,
} from "./voice-command.ts";
import { runHttpProvider } from "./voice-http.ts";
import { runInterpretChain } from "./voice-interpret.ts";
import { runOmniTranscribe, type VoiceActionTool, type VoiceIntent } from "./voice-omni-http.ts";
import {
  type PreparedProvider,
  prepareVoiceProviders,
  type VoiceProviderDiscovery,
  voiceDiscovery,
  voiceFailureError,
  voiceProviderKey,
  voiceProviderKeyMissing,
} from "./voice-providers.ts";

export { type VoiceAttemptFailureInfo, voiceLogLine } from "./voice-command.ts";
export type { VoiceActionTool, VoiceIntent } from "./voice-omni-http.ts";
export type { VoiceProviderDiscovery } from "./voice-providers.ts";

export interface VoiceTranscription {
  text: string;
  providerLabel: string;
  kind: "command" | "http" | "omni-http";
  /** Labels of http providers that received the audio before this result (fallback disclosure). */
  attemptedExternalLabels: string[];
}

export interface VoiceInterpretResult {
  intent: VoiceIntent | null;
  providerLabel: string;
  attemptedExternalLabels: string[];
}

export interface VoiceTranscriber {
  providers: VoiceProviderDiscovery[];
  maxAudioBytes: number;
  /** Sum of provider budgets plus slack; clients size their upload timeout from this. */
  totalTimeoutMs: number;
  /** True when at least one provider can interpret commands right now. */
  actionsAvailable: boolean;
  /** Reserve the single transcription slot before reading a request body. */
  begin(): boolean;
  end(): void;
  transcribe(input: {
    audio: Buffer;
    format: string;
    language?: string;
    signal?: AbortSignal;
    preAcquired?: boolean;
  }): Promise<VoiceTranscription>;
  interpret(input: {
    transcript: string;
    tools: VoiceActionTool[];
    signal?: AbortSignal;
    preAcquired?: boolean;
  }): Promise<VoiceInterpretResult>;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_AUDIO_BYTES = 26_214_400;

const MAX_ANNOTATION_LENGTH = 256;
const VOICE_MODIFIER = /\{\{\{(?:(?!\{\{\{|\}\}\})[\s\S])*\}\}\}/g;
const ANNOTATION_TOKENS = new RegExp(`${VOICE_MODIFIER.source}|${/[()[\]]/.source}`, "g");
const SOUND_CAPTION = /^(?:the )?sounds? of [^.!?\r\n[\](){}]+[.!?]?$/i;
const NO_SPEECH_RESPONSES = new Set([
  "no speech",
  "no spoken words",
  "nothing spoken",
  "silence",
  "a person speaks",
  "a person speaking",
  "a person is speaking",
  "someone speaks",
  "someone speaking",
  "someone is speaking",
  "somebody speaks",
  "somebody speaking",
  "no one speaks",
  "no one is speaking",
  "nobody speaks",
  "nobody is speaking",
  "there is no speech",
  "no audio",
  "inaudible",
]);

function normalizeVoiceAnnotations(text: string): string {
  const parts: string[] = [];
  const closers: string[] = [];
  let start = 0;
  let copied = 0;
  let flat = false;
  // Track the entire bracket group so an inner pair is never rewritten on its own.
  for (const { 0: token, index } of text.matchAll(ANNOTATION_TOKENS)) {
    if (token === "[" || token === "(") {
      flat = closers.length === 0;
      if (flat) start = index;
      closers.push(token === "[" ? "]" : ")");
    } else if (closers.length && token === closers.at(-1)) {
      closers.pop();
      if (!flat || index - start - 1 > MAX_ANNOTATION_LENGTH) continue;
      const inner = text
        .slice(start + 1, index)
        .trim()
        .replace(/\s+/g, " ");
      if (!inner || /[{}]/.test(inner)) continue;
      parts.push(text.slice(copied, start), `{{{${inner}}}}`);
      copied = index + 1;
    } else if (closers.length) {
      flat = false;
    }
  }
  parts.push(text.slice(copied));
  return parts.join("");
}

export function normalizeVoiceTranscript(text: string): string {
  const parts = normalizeVoiceAnnotations(text).split(new RegExp(`(${VOICE_MODIFIER.source})`));
  const result = [parts[0].replace(/[ \t]+/g, " ")];
  for (let index = 1; index < parts.length; index += 2) {
    const modifier = parts[index];
    if (modifier === parts[index - 2] && !parts[index - 1].trim()) {
      result.pop();
    } else {
      result.push(modifier);
    }
    result.push(parts[index + 1].replace(/[ \t]+/g, " "));
  }
  const transcript = result.join("").trim();
  return SOUND_CAPTION.test(transcript) ? `{{{${transcript}}}}` : transcript;
}

export function stripVoiceModifiers(text: string): string {
  return text.replace(VOICE_MODIFIER, " ").replace(/\s+/g, " ").trim();
}

export function spokenOnlyTranscript(text: string): string {
  const spoken = stripVoiceModifiers(normalizeVoiceTranscript(text));
  return NO_SPEECH_RESPONSES.has(spoken.toLowerCase().replace(/[.!?]+$/, "")) ? "" : spoken;
}

function combineSignals(
  a: AbortSignal | undefined,
  b: AbortSignal | undefined,
): AbortSignal | undefined {
  if (!a) return b;
  if (!b) return a;
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  if (typeof anyFn === "function") return anyFn([a, b]);
  const controller = new AbortController();
  const forward = () => controller.abort();
  if (a.aborted || b.aborted) controller.abort();
  a.addEventListener("abort", forward, { once: true });
  b.addEventListener("abort", forward, { once: true });
  return controller.signal;
}

export async function createVoiceTranscriber(
  providers: VoiceProviderConfig[] | undefined,
  options: {
    projectRoot: string;
    signal?: AbortSignal;
    enabled?: boolean;
    modifiersEnabled?: boolean;
    onAttemptFailure?: VoiceAttemptFailureHandler;
  },
): Promise<VoiceTranscriber> {
  const enabled = options.enabled !== false;
  const modifiersEnabled = options.modifiersEnabled === true;
  const prepared = await prepareVoiceProviders(providers, {
    projectRoot: options.projectRoot,
    enabled,
  });
  const maxAudioBytes = prepared.reduce(
    (max, provider) => Math.max(max, provider.config.maxAudioBytes ?? DEFAULT_MAX_AUDIO_BYTES),
    0,
  );
  const totalTimeoutMs =
    prepared.reduce((sum, provider) => sum + (provider.config.timeoutMs ?? DEFAULT_TIMEOUT_MS), 0) +
    30_000;
  let busy = false;
  const begin = (): boolean => {
    if (busy) return false;
    busy = true;
    return true;
  };

  return {
    providers: voiceDiscovery(prepared),
    maxAudioBytes,
    totalTimeoutMs,
    actionsAvailable: prepared.some(
      (provider) =>
        provider.canInterpret &&
        provider.available &&
        (provider.config.kind === "command" || provider.keyConfigured === true),
    ),
    begin,
    end() {
      busy = false;
    },
    async transcribe(input) {
      if (!prepared.length)
        throw new AgentError("VOICE_UNAVAILABLE", "No voice-to-text provider is configured.", 503);
      const preAcquired = input.preAcquired === true;
      if (!preAcquired && !begin())
        throw new AgentError(
          "VOICE_BUSY",
          "A transcription is already in progress. Try again in a moment.",
          429,
        );
      try {
        const signal = combineSignals(input.signal, options.signal);
        if (signal?.aborted) throw signal.reason ?? new Error("Aborted.");
        const attemptedFailures: VoiceFailureKind[] = [];
        const attemptedExternalLabels: string[] = [];
        let sawAvailableOversize = false;
        for (const provider of prepared) {
          if (signal?.aborted) throw signal.reason ?? new Error("Aborted.");
          if (!provider.capabilities.includes("transcribe")) continue;
          if (!provider.available) continue;
          // A configured-but-missing credential is unavailability, never an
          // oversize skip or an unauthenticated upload. No apiKeyEnv in
          // config means keyless by design (loopback inference).
          const key = voiceProviderKey(provider.config);
          if (voiceProviderKeyMissing(provider.config)) continue;
          const cap = provider.config.maxAudioBytes ?? DEFAULT_MAX_AUDIO_BYTES;
          if (input.audio.byteLength > cap) {
            sawAvailableOversize = true;
            continue;
          }
          const language =
            provider.config.language && provider.config.language !== "auto"
              ? provider.config.language
              : input.language;
          try {
            let text: string;
            if (provider.config.kind === "command") {
              if (!provider.resolvedCommand) continue;
              text = await runCommandProvider({
                command: provider.resolvedCommand,
                args: provider.config.args ?? [],
                env: provider.config.env,
                cwd: options.projectRoot,
                audio: input.audio,
                format: input.format,
                language: language ?? "auto",
                prompt: provider.config.prompt ?? "",
                timeoutMs: provider.config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
                signal,
              });
            } else if (provider.config.kind === "http") {
              attemptedExternalLabels.push(provider.label);
              text = await runHttpProvider({
                baseUrl: provider.config.baseUrl,
                model: provider.config.model,
                apiKey: key as string,
                language,
                prompt: provider.config.prompt,
                timeoutMs: provider.config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
                audio: input.audio,
                format: input.format,
                signal,
              });
            } else {
              attemptedExternalLabels.push(provider.label);
              text = await runOmniTranscribe({
                markModifiers: modifiersEnabled,
                baseUrl: provider.config.baseUrl,
                model: provider.config.model,
                apiKey: key as string,
                language,
                timeoutMs: provider.config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
                audio: input.audio,
                format: input.format,
                signal,
              });
            }
            const transcript = modifiersEnabled
              ? normalizeVoiceTranscript(text)
              : spokenOnlyTranscript(text);
            if (!modifiersEnabled && !transcript)
              throw new VoiceAttemptFailure("empty", "provider response contained no spoken words");
            return {
              text: transcript,
              providerLabel: provider.label,
              kind: provider.config.kind,
              attemptedExternalLabels,
            };
          } catch (error) {
            if (signal?.aborted) throw error;
            const failure =
              error instanceof VoiceAttemptFailure ? error : new VoiceAttemptFailure("failed");
            reportVoiceAttemptFailure(
              options.onAttemptFailure,
              {
                operation: "transcribe",
                providerLabel: provider.label,
                kind: provider.config.kind,
              },
              failure,
            );
            if (failure.kind === "unavailable") continue;
            attemptedFailures.push(failure.kind);
          }
        }
        throw voiceFailureError(
          attemptedFailures,
          attemptedExternalLabels,
          sawAvailableOversize ? "too-large" : "unavailable",
        );
      } finally {
        if (!preAcquired) busy = false;
      }
    },
    async interpret(input) {
      const capable = prepared.filter(
        (provider) =>
          provider.canInterpret &&
          provider.available &&
          (provider.config.kind === "command" || provider.keyConfigured === true),
      );
      if (!capable.length)
        throw new AgentError(
          "VOICE_UNAVAILABLE",
          "No configured voice provider can interpret commands on this host.",
          503,
        );
      const preAcquired = input.preAcquired === true;
      if (!preAcquired && !begin())
        throw new AgentError(
          "VOICE_BUSY",
          "A transcription is already in progress. Try again in a moment.",
          429,
        );
      try {
        const signal = combineSignals(input.signal, options.signal);
        if (signal?.aborted) throw signal.reason ?? new Error("Aborted.");
        const transcript = stripVoiceModifiers(input.transcript);
        if (!transcript) throw voiceFailureError(["empty"], [], "unavailable");
        return await runInterpretChain(
          capable,
          { transcript, tools: input.tools },
          {
            projectRoot: options.projectRoot,
            signal,
            onAttemptFailure: options.onAttemptFailure,
          },
        );
      } finally {
        if (!preAcquired) busy = false;
      }
    },
  };
}

export type { PreparedProvider };
