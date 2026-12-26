export type VoiceRecorderState = "idle" | "requesting" | "recording" | "paused" | "transcribing";

export interface VoiceRecorderEvents {
  onState(state: VoiceRecorderState): void;
  onLevel(level: number): void;
  onElapsed(seconds: number): void;
  onTranscript(
    text: string,
    providerLabel: string,
    attemptedExternalLabels: string[],
    /** False when any recognition slice failed (partial transcript). */
    recognitionComplete: boolean,
  ): void;
  onError(message: string): void;
  /** Live chunk transcript (chunked mode only): append to the draft as it arrives. */
  onChunkText?(text: string): void;
  /** A live chunk failed to transcribe; recording continues. */
  onChunkError?(message: string): void;
}

export interface VoiceTranscriber {
  transcribeAudio(
    audio: Blob,
    options?: { language?: string; signal?: AbortSignal },
  ): Promise<{ text: string; provider: string; attemptedProviders?: string[] }>;
}

export const VOICE_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
];

export function voiceRecordingSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}
