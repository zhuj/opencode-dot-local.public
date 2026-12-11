import {
  MAX_TRANSCRIPT_BYTES,
  runCommandFilter,
  VoiceAttemptFailure,
  voiceAttemptDetail,
} from "./voice-command.ts";
import { httpFailureDetail, readBoundedBody, withTimeoutSignal } from "./voice-http.ts";

async function postJson(
  url: string,
  payload: unknown,
  apiKey: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const timed = withTimeoutSignal(timeoutMs, signal);
  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: timed.signal,
        redirect: "error",
      });
    } catch (error) {
      if (timed.timedOut())
        throw new VoiceAttemptFailure("timeout", `HTTP request timed out after ${timeoutMs} ms`);
      if (signal?.aborted) throw error;
      throw new VoiceAttemptFailure("failed", voiceAttemptDetail(error, apiKey));
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new VoiceAttemptFailure("failed", httpFailureDetail(response));
    }
    const raw = await readBoundedBody(response, MAX_TRANSCRIPT_BYTES * 4);
    try {
      return JSON.parse(raw.toString("utf8")) as unknown;
    } catch {
      throw new VoiceAttemptFailure("failed", "invalid JSON response");
    }
  } catch (error) {
    if (error instanceof VoiceAttemptFailure) throw error;
    if (timed.timedOut())
      throw new VoiceAttemptFailure("timeout", `HTTP request timed out after ${timeoutMs} ms`);
    if (signal?.aborted) throw error;
    throw new VoiceAttemptFailure("failed", voiceAttemptDetail(error, apiKey));
  } finally {
    timed.cleanup();
  }
}

function messageText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string")
        parts.push((part as { text: string }).text);
    }
    return parts.join("").trim();
  }
  return "";
}

function firstMessage(payload: unknown): Record<string, unknown> | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return undefined;
  const message = (choices[0] as { message?: unknown }).message;
  return message && typeof message === "object" ? (message as Record<string, unknown>) : undefined;
}

/** Transcribes through an omni chat model (audio as an `input_audio` part). */
export async function runOmniTranscribe(input: {
  baseUrl: string;
  model: string;
  apiKey?: string;
  language?: string;
  markModifiers?: boolean;
  timeoutMs: number;
  audio: Buffer;
  format: string;
  signal?: AbortSignal;
}): Promise<string> {
  let { audio, format } = input;
  if (format !== "wav" && format !== "mp3") {
    // Omni audio loaders may not support browser containers such as WebM/Opus.
    audio = await runCommandFilter({
      command: "ffmpeg",
      args: ["-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"],
      cwd: process.cwd(),
      stdin: audio,
      timeoutMs: input.timeoutMs,
      signal: input.signal,
      maxOutputBytes: Math.min(audio.byteLength * 10 + 1_048_576, 33_554_432),
    });
    if (!audio.length) throw new VoiceAttemptFailure("failed", "ffmpeg returned no WAV audio");
    format = "wav";
  }
  const payload = await postJson(
    `${input.baseUrl.replace(/\/+$/, "")}/chat/completions`,
    {
      model: input.model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "input_audio",
              input_audio: {
                data: audio.toString("base64"),
                format,
              },
            },
            {
              type: "text",
              text: input.markModifiers
                ? "Transcribe only the words a person speaks, verbatim. Do not describe, name, or explain any non-speech sounds such as breathing, wind, or noise. If a non-speech sound is prominent, note it only as a short phrase enclosed in triple braces, for example {{{breathing}}}, separate from the spoken words. Output only the transcript."
                : "Transcribe only the words a person speaks, verbatim. Do not describe, name, or explain any non-speech sounds such as breathing, wind, or noise. If nobody speaks, output nothing. Do not repeat these instructions. Output only the transcript.",
            },
          ],
        },
      ],
      max_tokens: 1024,
      ...(input.language && input.language !== "auto" ? { language: input.language } : {}),
    },
    input.apiKey ?? "",
    input.timeoutMs,
    input.signal,
  );
  const text = messageText(firstMessage(payload));
  if (!text)
    throw new VoiceAttemptFailure("empty", "provider response contained no transcript text");
  if (Buffer.byteLength(text) > MAX_TRANSCRIPT_BYTES)
    throw new VoiceAttemptFailure("failed", "transcript exceeded size limit");
  return text;
}

export interface VoiceActionTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface VoiceIntent {
  name: string;
  args: Record<string, unknown>;
}

/**
 * Interprets already-transcribed text into at most one allowlisted tool
 * call. Returns null when the model produced no tool call (dictation
 * fallback). The caller validates the intent against its schema.
 */
export async function runHttpInterpret(input: {
  baseUrl: string;
  model: string;
  apiKey?: string;
  timeoutMs: number;
  transcript: string;
  tools: VoiceActionTool[];
  signal?: AbortSignal;
}): Promise<VoiceIntent | null> {
  const payload = await postJson(
    `${input.baseUrl.replace(/\/+$/, "")}/chat/completions`,
    {
      model: input.model,
      messages: [
        {
          role: "user",
          content: `The user spoke this editor command: ${JSON.stringify(input.transcript)}`,
        },
      ],
      tools: input.tools.map((tool) => ({
        type: "function",
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      })),
      tool_choice: "auto",
      max_tokens: 256,
    },
    input.apiKey ?? "",
    input.timeoutMs,
    input.signal,
  );
  const message = firstMessage(payload);
  const calls = message?.tool_calls;
  if (!Array.isArray(calls) || !calls.length) return null;
  const first = calls[0] as { function?: { name?: unknown; arguments?: unknown } } | undefined;
  const name = first?.function?.name;
  if (!first?.function) throw new VoiceAttemptFailure("failed", "malformed tool call");
  if (typeof name !== "string" || !name)
    throw new VoiceAttemptFailure("failed", "invalid tool call name");
  let args: Record<string, unknown> = {};
  const rawArgs = first.function.arguments;
  if (typeof rawArgs === "string" && rawArgs.trim()) {
    try {
      const parsed = JSON.parse(rawArgs) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new VoiceAttemptFailure("failed", "invalid tool arguments");
      args = parsed as Record<string, unknown>;
    } catch (error) {
      if (error instanceof VoiceAttemptFailure) throw error;
      throw new VoiceAttemptFailure("failed", "invalid tool arguments");
    }
  }
  return { name, args };
}
