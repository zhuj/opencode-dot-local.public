import { STATUS_CODES } from "node:http";
import { MAX_TRANSCRIPT_BYTES, VoiceAttemptFailure, voiceAttemptDetail } from "./voice-command.ts";

const FORMAT_MIME: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
};

/** Streams a response body under a hard byte cap before any parsing. */
export async function readBoundedBody(response: Response, cap: number): Promise<Buffer> {
  if (!response.body) throw new VoiceAttemptFailure("failed", "empty response body");
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > cap) {
      await reader.cancel().catch(() => undefined);
      throw new VoiceAttemptFailure("failed", "response exceeded size limit");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export function httpFailureDetail(response: Response): string {
  // Use only a standard reason phrase: a provider can put arbitrary text here.
  const standard = STATUS_CODES[response.status];
  const reason = standard && response.statusText === standard ? ` ${standard}` : "";
  return `HTTP ${response.status}${reason}`;
}

export function withTimeoutSignal(
  timeoutMs: number,
  signal?: AbortSignal,
): { signal: AbortSignal; timedOut: () => boolean; cleanup: () => void } {
  const controller = new AbortController();
  let timedOut = false;
  const deadline = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(deadline);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

/**
 * Runs one OpenAI-compatible HTTP transcription provider. Redirects are
 * refused outright: a recording (and its bearer credential) must never be
 * forwarded to a destination other than the configured endpoint. The
 * response body is streamed under a hard byte cap before parsing.
 */
export async function runHttpProvider(input: {
  baseUrl: string;
  model: string;
  apiKey: string;
  language?: string;
  prompt?: string;
  timeoutMs: number;
  audio: Buffer;
  format: string;
  signal?: AbortSignal;
}): Promise<string> {
  const timed = withTimeoutSignal(input.timeoutMs, input.signal);
  try {
    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(input.audio)], {
        type: FORMAT_MIME[input.format] ?? "audio/webm",
      }),
      `clip.${input.format}`,
    );
    form.append("model", input.model);
    if (input.language && input.language !== "auto") form.append("language", input.language);
    if (input.prompt) form.append("prompt", input.prompt);
    let response: Response;
    try {
      response = await fetch(`${input.baseUrl.replace(/\/+$/, "")}/audio/transcriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${input.apiKey}` },
        body: form,
        signal: timed.signal,
        redirect: "error",
      });
    } catch (error) {
      if (timed.timedOut())
        throw new VoiceAttemptFailure(
          "timeout",
          `HTTP request timed out after ${input.timeoutMs} ms`,
        );
      if (input.signal?.aborted) throw error;
      throw new VoiceAttemptFailure("failed", voiceAttemptDetail(error, input.apiKey));
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new VoiceAttemptFailure("failed", httpFailureDetail(response));
    }
    const raw = await readBoundedBody(response, MAX_TRANSCRIPT_BYTES * 2);
    let data: { text?: unknown } | undefined;
    try {
      data = JSON.parse(raw.toString("utf8")) as { text?: unknown };
    } catch {
      throw new VoiceAttemptFailure("failed", "invalid JSON response");
    }
    const text = typeof data?.text === "string" ? data.text.trim() : "";
    if (!text) throw new VoiceAttemptFailure("empty", "provider returned no transcript text");
    if (Buffer.byteLength(text) > MAX_TRANSCRIPT_BYTES)
      throw new VoiceAttemptFailure("failed", "transcript exceeded size limit");
    return text;
  } catch (error) {
    if (error instanceof VoiceAttemptFailure) throw error;
    if (timed.timedOut())
      throw new VoiceAttemptFailure(
        "timeout",
        `HTTP request timed out after ${input.timeoutMs} ms`,
      );
    if (input.signal?.aborted) throw error;
    throw new VoiceAttemptFailure("failed", voiceAttemptDetail(error, input.apiKey));
  } finally {
    timed.cleanup();
  }
}
