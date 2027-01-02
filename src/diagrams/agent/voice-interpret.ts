import {
  reportVoiceAttemptFailure,
  runCommandFilter,
  VoiceAttemptFailure,
  type VoiceAttemptFailureHandler,
  type VoiceFailureKind,
} from "./voice-command.ts";
import { runHttpInterpret, type VoiceActionTool, type VoiceIntent } from "./voice-omni-http.ts";
import { type PreparedProvider, voiceFailureError, voiceProviderKey } from "./voice-providers.ts";

export interface VoiceInterpretResult {
  intent: VoiceIntent | null;
  providerLabel: string;
  attemptedExternalLabels: string[];
}

const DEFAULT_TIMEOUT_MS = 120_000;

/** Tries interpret-capable providers in order; busy/toggle gating is the caller's job. */
export async function runInterpretChain(
  capable: PreparedProvider[],
  input: { transcript: string; tools: VoiceActionTool[] },
  deps: {
    projectRoot: string;
    signal?: AbortSignal;
    onAttemptFailure?: VoiceAttemptFailureHandler;
  },
): Promise<VoiceInterpretResult> {
  const signal = deps.signal;
  if (signal?.aborted) throw signal.reason ?? new Error("Aborted.");
  const attemptedFailures: VoiceFailureKind[] = [];
  const attemptedExternalLabels: string[] = [];
  for (const provider of capable) {
    if (signal?.aborted) throw signal.reason ?? new Error("Aborted.");
    try {
      let intent: VoiceIntent | null;
      if (provider.config.kind === "command") {
        if (!provider.resolvedCommand) continue;
        const prompt = provider.config.prompt ?? "";
        const raw = await runCommandFilter({
          command: provider.resolvedCommand,
          args: provider.config.args ?? [],
          env: provider.config.env,
          cwd: deps.projectRoot,
          stdin: Buffer.from(JSON.stringify({ transcript: input.transcript, prompt }), "utf8"),
          substitutions: { "{prompt}": prompt },
          timeoutMs: provider.config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          signal,
        });
        intent = parseCommandIntent(raw.toString("utf8"));
      } else {
        attemptedExternalLabels.push(provider.label);
        intent = await runHttpInterpret({
          baseUrl: provider.config.baseUrl,
          model: provider.config.model,
          apiKey: voiceProviderKey(provider.config) ?? "",
          timeoutMs: provider.config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          transcript: input.transcript,
          tools: input.tools,
          signal,
        });
      }
      return { intent, providerLabel: provider.label, attemptedExternalLabels };
    } catch (error) {
      if (signal?.aborted) throw error;
      const failure =
        error instanceof VoiceAttemptFailure ? error : new VoiceAttemptFailure("failed");
      reportVoiceAttemptFailure(
        deps.onAttemptFailure,
        { operation: "interpret", providerLabel: provider.label, kind: provider.config.kind },
        failure,
      );
      if (failure.kind === "unavailable") continue;
      attemptedFailures.push(failure.kind);
    }
  }
  throw voiceFailureError(attemptedFailures, attemptedExternalLabels, "unavailable");
}

function parseCommandIntent(stdout: string): VoiceIntent | null {
  const text = stdout.trim();
  if (!text) throw new VoiceAttemptFailure("empty", "command returned no intent");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new VoiceAttemptFailure("failed", "invalid JSON intent response");
  }
  if (!parsed || typeof parsed !== "object")
    throw new VoiceAttemptFailure("failed", "malformed intent");
  const record = parsed as { name?: unknown; args?: unknown; action?: unknown };
  const action =
    record.action && typeof record.action === "object"
      ? (record.action as { name?: unknown; args?: unknown })
      : record.action === null
        ? null
        : record;
  if (action === null) return null;
  if (typeof action.name !== "string" || !action.name)
    throw new VoiceAttemptFailure("failed", "malformed intent");
  const args = action.args;
  if (!args || typeof args !== "object" || Array.isArray(args))
    throw new VoiceAttemptFailure("failed", "malformed intent");
  return { name: action.name, args: args as Record<string, unknown> };
}
