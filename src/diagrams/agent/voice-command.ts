import { spawn } from "node:child_process";

export type VoiceFailureKind = "unavailable" | "failed" | "timeout" | "empty" | "too-large";

export class VoiceAttemptFailure extends Error {
  constructor(
    readonly kind: VoiceFailureKind,
    readonly detail?: string,
  ) {
    super(kind);
  }
}

export interface VoiceAttemptFailureInfo {
  readonly operation: "transcribe" | "interpret";
  readonly providerLabel: string;
  readonly kind: "command" | "http" | "omni-http";
  readonly failure: VoiceFailureKind;
  readonly detail?: string;
}

export type VoiceAttemptFailureHandler = (info: VoiceAttemptFailureInfo) => void;

export function voiceLogLine(text: string): string {
  return text
    .replace(/[\s\p{Cc}\p{Cf}]+/gu, " ")
    .trim()
    .slice(0, 240)
    .trimEnd();
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;
  return typeof error.code === "string" && /^[A-Z][A-Z0-9_]{1,63}$/.test(error.code)
    ? error.code
    : undefined;
}

/** For runtime errors only, never errors from parsing provider output. */
export function voiceAttemptDetail(error: unknown, sensitiveValue?: string): string {
  if (!(error instanceof Error)) return "unexpected provider error";
  const cause: unknown = error.cause;
  const code = errorCode(cause) ?? errorCode(error);
  const summary = (message: string): string => {
    // Fetch errors can embed a URL or describe an invalid request header.
    if (/\b(?:authorization|bearer|headers?)\b/i.test(message)) return "request header error";
    const redacted = sensitiveValue ? message.replaceAll(sensitiveValue, "[redacted]") : message;
    return redacted.replace(/\bhttps?:\/\/[^\s"'<>]+/gi, "[url]");
  };
  const message = summary(error.message) || "unexpected provider error";
  const reason =
    code ?? (cause instanceof Error ? summary(cause.message.split(/\r?\n/, 1)[0] ?? "") : "");
  return voiceLogLine(reason && !message.includes(reason) ? `${message} (${reason})` : message);
}

export function reportVoiceAttemptFailure(
  handler: VoiceAttemptFailureHandler | undefined,
  attempt: Omit<VoiceAttemptFailureInfo, "failure" | "detail">,
  failure: VoiceAttemptFailure,
): void {
  try {
    handler?.({
      ...attempt,
      failure: failure.kind,
      ...(failure.detail ? { detail: failure.detail } : {}),
    });
  } catch {
    // Diagnostics must not interrupt the attempt chain.
  }
}

export const MAX_TRANSCRIPT_BYTES = 64 * 1024;

export function transcriptFromStdout(raw: Buffer): string {
  const text = raw.toString("utf8").trim();
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { text?: unknown };
      if (typeof parsed.text === "string") return parsed.text.trim();
    } catch {
      // Plain-text providers are the common case; fall through.
    }
  }
  return text;
}

/**
 * Runs one local CLI provider as a stdin→stdout filter. The promise settles
 * only once the process has exited: on timeout/abort/oversize the process
 * group is terminated (SIGTERM, then SIGKILL) and the recorded failure is
 * reported from the close event, so fallback never starts while the old
 * provider still runs.
 */
export async function runCommandFilter(input: {
  command: string;
  args: string[];
  env?: Record<string, string>;
  cwd: string;
  stdin: Buffer;
  substitutions?: Record<string, string>;
  timeoutMs: number;
  signal?: AbortSignal;
  maxOutputBytes?: number;
}): Promise<Buffer> {
  const substitutions = input.substitutions ?? {};
  const argv = input.args.map((arg) => {
    let out = arg;
    for (const [token, value] of Object.entries(substitutions)) out = out.replaceAll(token, value);
    return out;
  });
  const cap = input.maxOutputBytes ?? MAX_TRANSCRIPT_BYTES;
  return await new Promise<Buffer>((resolve, reject) => {
    const child = spawn(input.command, argv, {
      cwd: input.cwd,
      env: { ...process.env, ...input.env },
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    let failure: VoiceAttemptFailure | null = null;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(
      () => terminate("timeout", `command timed out after ${input.timeoutMs} ms`),
      input.timeoutMs,
    );
    deadline.unref?.();
    const killGroup = (signal: NodeJS.Signals) => {
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        // Process group already gone; the close event settles the attempt.
      }
    };
    function terminate(kind: VoiceFailureKind, detail?: string): void {
      if (settled || failure) return;
      failure = new VoiceAttemptFailure(kind, detail);
      killGroup("SIGTERM");
      killTimer = setTimeout(() => killGroup("SIGKILL"), 250);
      killTimer.unref?.();
    }
    const onAbort = () => terminate("failed");
    input.signal?.addEventListener("abort", onAbort, { once: true });
    const settle = (text: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      if (killTimer) clearTimeout(killTimer);
      input.signal?.removeEventListener("abort", onAbort);
      resolve(text);
    };
    const settleFailure = () => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      if (killTimer) clearTimeout(killTimer);
      input.signal?.removeEventListener("abort", onAbort);
      reject(failure ?? new VoiceAttemptFailure("failed"));
    };
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > cap) {
        terminate("failed", "output exceeded size limit");
        return;
      }
      chunks.push(chunk);
    });
    // Diagnostics are drained and discarded: stderr may carry credentials.
    child.stderr.on("data", () => undefined);
    child.stdin.on("error", () => terminate("failed", "stdin write failed"));
    child.on("error", (error) => {
      if (!failure)
        failure = new VoiceAttemptFailure("unavailable", voiceAttemptDetail(error, input.command));
      settleFailure();
    });
    child.on("close", (code, signal) => {
      if (!failure && code !== 0) {
        failure = new VoiceAttemptFailure(
          "failed",
          signal
            ? `terminated by ${signal}`
            : code === null
              ? "command exited without a code"
              : `exit code ${code}`,
        );
      }
      if (failure) {
        settleFailure();
        return;
      }
      settle(Buffer.concat(chunks));
    });
    child.stdin.end(input.stdin);
  });
}

export async function runCommandProvider(input: {
  command: string;
  args: string[];
  env?: Record<string, string>;
  cwd: string;
  audio: Buffer;
  format: string;
  language: string;
  prompt: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<string> {
  const raw = await runCommandFilter({
    command: input.command,
    args: input.args,
    env: input.env,
    cwd: input.cwd,
    stdin: input.audio,
    substitutions: {
      "{format}": input.format,
      "{language}": input.language,
      "{prompt}": input.prompt,
    },
    timeoutMs: input.timeoutMs,
    signal: input.signal,
  });
  const text = transcriptFromStdout(raw);
  if (!text) throw new VoiceAttemptFailure("empty", "command returned no transcript text");
  return text;
}
