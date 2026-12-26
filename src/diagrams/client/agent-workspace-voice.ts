import {
  armCaptureTimers,
  createSegmentRecorder,
  createVoiceCapture,
  enqueueSliceTranscription,
  openRecorderStream,
  rotateCaptureSegment,
  sampleSegmentLevel,
  settleSegmentStop,
  type VoiceCapture,
  type VoiceCaptureSegment,
} from "./agent-workspace-voice-capture.ts";
import type {
  VoiceRecorderEvents,
  VoiceRecorderState,
  VoiceTranscriber,
} from "./agent-workspace-voice-types.ts";
import { voiceRecordingSupported } from "./agent-workspace-voice-types.ts";

export {
  type VoiceRecorderEvents,
  type VoiceRecorderState,
  type VoiceTranscriber,
  voiceRecordingSupported,
} from "./agent-workspace-voice-types.ts";

/**
 * Remove standalone filler tokens (um, uh, er, erm, uhm) from dictated text.
 * Word boundaries keep fillers inside real words ("umbrella", "her",
 * "ermintrude") and discourse markers such as "like" or "you know" are
 * meaningful speech, not fillers, so they are always kept. The result is
 * idempotent: cleaning already-cleaned text changes nothing, which lets
 * insertion paths apply it exactly once to raw text and safely reuse the
 * cleaned chunk when the final transcript is assembled.
 */
export function stripFillerWords(text: string): string {
  return text
    .replace(/\b(?:um|uhm|erm|uh|er)\b(?:[ \t]*[,.;:!?])?[ \t]*/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/^[,.;:!?][ \t]*/, "")
    .trim();
}

/**
 * One-shot dictation recorder: tap to start, tap again to stop and
 * transcribe. With `chunkMs` set, the recording rotates standalone slices
 * on that interval and each slice is transcribed as it completes
 * (`onChunkText`), so text appears while speaking; without it, the whole
 * recording is transcribed once at Stop. Every capture owns its segments,
 * chunks, and completion, so a late event from an abandoned capture can
 * neither settle nor corrupt a newer one, and cancel/dispose guarantees
 * no audio is uploaded afterwards. The transcript is staged for the
 * caller to insert into the composer draft; this module never sends a
 * prompt itself.
 */
export class AgentVoiceRecorder {
  private currentState: VoiceRecorderState = "idle";
  private capture: VoiceCapture | undefined;
  private stream: MediaStream | undefined;
  private recorder: MediaRecorder | undefined;
  private audioContext: AudioContext | undefined;
  private analyser: AnalyserNode | undefined;
  private meterAvailable = false;
  private disarmTimers: (() => void) | undefined;
  private clock = { startedAt: 0, pausedAt: 0, pausedTotal: 0 };
  /** Interval/language chosen for the next recording. */
  private configuredChunkMs: number | undefined;
  private configuredLanguage: string | undefined;
  /** Snapshot taken at recording start; the active recording never changes mid-flight. */
  private activeChunkMs: number | undefined;
  private activeLanguage: string | undefined;

  constructor(
    private readonly transcriber: VoiceTranscriber,
    private readonly events: VoiceRecorderEvents,
    options: { chunkMs?: number; language?: string } = {},
  ) {
    this.configuredChunkMs = options.chunkMs;
    this.configuredLanguage = options.language;
  }

  /**
   * Set the slice interval for the next recording (`null` = Off: one
   * whole-clip transcription at Stop). Calling this mid-recording is a
   * no-op for the active recording, which keeps its start snapshot.
   */
  setChunkMs(ms: number | null): void {
    this.configuredChunkMs = ms ?? undefined;
  }

  /**
   * Set the transcription language for the next recording (`undefined` =
   * Auto: the browser language). Same snapshot rule as setChunkMs. A
   * provider with a fixed configured language still overrides this.
   */
  setLanguage(language: string | undefined): void {
    this.configuredLanguage = language;
  }

  private setState(state: VoiceRecorderState): void {
    this.currentState = state;
    this.events.onState(state);
  }

  private clearTimers(): void {
    this.disarmTimers?.();
    this.disarmTimers = undefined;
  }

  private releaseCapture(): void {
    this.clearTimers();
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = undefined;
    this.recorder = undefined;
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = undefined;
    this.analyser = undefined;
    this.meterAvailable = false;
  }

  async toggle(): Promise<void> {
    if (this.currentState === "idle") return this.start();
    if (this.currentState === "recording" || this.currentState === "paused") {
      const capture = this.capture;
      if (capture) return this.finalize(capture, false);
    }
    // requesting/transcribing: toggle is a no-op (Cancel aborts).
  }

  pause(): void {
    if (this.currentState !== "recording") return;
    // During a rotation gap the recorder is momentarily inactive; honor
    // the pause now and let rotation park the next segment.
    if (this.capture?.rotating) {
      this.clock.pausedAt = Date.now();
      this.setState("paused");
      return;
    }
    if (!this.recorder) return;
    try {
      this.recorder.pause();
    } catch {
      return;
    }
    this.clock.pausedAt = Date.now();
    this.setState("paused");
  }

  resume(): void {
    if (this.currentState !== "paused" || !this.recorder || !this.capture) return;
    this.clock.pausedTotal += Date.now() - this.clock.pausedAt;
    if (this.capture.pendingStart) {
      this.capture.pendingStart = false;
      try {
        this.startSegment(this.capture);
      } catch {
        return;
      }
    } else {
      try {
        this.recorder.resume();
      } catch {
        return;
      }
    }
    this.setState("recording");
  }

  cancel(): void {
    // Dropping the capture identity first invalidates every late callback:
    // permission results, segment stop events, and in-flight chunk
    // transcriptions from this capture are all ignored, and no (further)
    // audio is uploaded.
    const capture = this.capture;
    this.capture = undefined;
    capture?.abort.abort();
    if (this.currentState === "idle") return;
    this.releaseCapture();
    this.setState("idle");
  }

  dispose(): void {
    this.cancel();
  }

  private startSegment(capture: VoiceCapture): VoiceCaptureSegment {
    const { recorder, segment } = createSegmentRecorder({
      stream: this.stream!,
      capture,
      isCurrent: (candidate) => this.capture === candidate,
      onDeviceStop: (stoppedSegment, blob) => {
        if (this.capture === capture) void this.finalize(capture, true, blob, stoppedSegment);
      },
    });
    this.recorder = recorder;
    return segment;
  }

  private enqueueSlice(capture: VoiceCapture, segment: VoiceCaptureSegment, blob: Blob): void {
    // Refresh the segment level at stop time: the 100 ms meter may not have
    // ticked yet for short final slices.
    sampleSegmentLevel(this.analyser, segment);
    enqueueSliceTranscription({
      transcriber: this.transcriber,
      capture,
      segment,
      blob,
      chunked: this.activeChunkMs !== undefined,
      language: this.activeLanguage,
      meterAvailable: this.meterAvailable,
      isCurrent: (candidate) => this.capture === candidate,
      onChunkText: (text) => this.events.onChunkText?.(text),
      onChunkError: (message) => this.events.onChunkError?.(message),
    });
  }

  private async rotateSegment(capture: VoiceCapture): Promise<void> {
    await rotateCaptureSegment({
      capture,
      recorder: this.recorder,
      state: () => this.currentState,
      isCurrent: (candidate) => this.capture === candidate,
      enqueue: (current, segment, blob) => this.enqueueSlice(current, segment, blob),
      startSegment: (current) => this.startSegment(current),
    });
  }

  private async start(): Promise<void> {
    if (!voiceRecordingSupported()) {
      this.events.onError("Voice dictation is not supported in this browser.");
      return;
    }
    const capture = createVoiceCapture();
    this.activeChunkMs = this.configuredChunkMs;
    this.activeLanguage = this.configuredLanguage;
    this.capture = capture;
    this.setState("requesting");
    let opened: Awaited<ReturnType<typeof openRecorderStream>>;
    try {
      opened = await openRecorderStream();
    } catch {
      if (this.capture !== capture) return;
      this.capture = undefined;
      this.setState("idle");
      this.events.onError("Microphone access was denied. Allow microphone access to dictate.");
      return;
    }
    if (this.capture !== capture) {
      for (const track of opened.stream.getTracks()) track.stop();
      void opened.audioContext?.close().catch(() => undefined);
      return;
    }
    try {
      this.stream = opened.stream;
      this.clock.pausedTotal = 0;
      this.audioContext = opened.audioContext;
      this.analyser = opened.analyser;
      this.meterAvailable = opened.meterAvailable;
      this.startSegment(capture);
    } catch {
      if (this.capture === capture) {
        this.releaseCapture();
        this.setState("idle");
        this.events.onError("Voice recording could not start on this device.");
      }
      return;
    }
    this.clock.startedAt = Date.now();
    this.setState("recording");
    this.events.onElapsed(0);
    this.disarmTimers = armCaptureTimers({
      capture,
      isCurrent: (candidate) => this.capture === candidate,
      analyser: this.analyser,
      startedAt: this.clock.startedAt,
      pausedAt: () => this.clock.pausedAt,
      pausedTotal: () => this.clock.pausedTotal,
      state: () => this.currentState,
      chunkMs: this.activeChunkMs,
      onLevel: (level) => this.events.onLevel(level),
      onElapsed: (seconds) => this.events.onElapsed(seconds),
      onRotate: (current) => void this.rotateSegment(current),
      onCap: (current) => void this.finalize(current, false),
    });
  }

  private async finalize(
    capture: VoiceCapture,
    alreadyStopped: boolean,
    stoppedBlob?: Blob,
    stoppedSegment?: VoiceCaptureSegment,
  ) {
    if (capture.finalizing || this.capture !== capture) return;
    capture.finalizing = true;
    // A rotation already in flight owns the current segment's enqueue;
    // settle it first so Stop never transcribes the same slice twice.
    if (capture.rotationDone) await capture.rotationDone.catch(() => undefined);
    if (this.capture !== capture) return;
    const segment = capture.segment;
    const recorder = this.recorder;
    if (
      !segment ||
      !recorder ||
      (this.currentState !== "recording" && this.currentState !== "paused")
    )
      return;
    sampleSegmentLevel(this.analyser, capture.segment);
    this.setState("transcribing");
    const finalSegment = stoppedSegment ?? segment;
    const blob = await settleSegmentStop({
      recorder,
      segment: finalSegment,
      alreadyStopped,
      stoppedBlob,
    });
    if (this.capture !== capture) return;
    if (!finalSegment.enqueued) this.enqueueSlice(capture, finalSegment, blob);
    // Release microphone/audio resources as soon as the final blob exists;
    // only the transcription queue remains in flight. (Enqueue first: it
    // snapshots meter availability for the silence check.)
    this.releaseCapture();
    await capture.queue;
    if (this.capture !== capture) return;
    const silent = this.meterAvailable && !capture.anySpeech && !capture.texts.length;
    if (capture.abort.signal.aborted) return;
    const text = capture.texts.join(" ");
    if (!text) {
      this.capture = undefined;
      this.setState("idle");
      if (silent) this.events.onError("No speech detected. Check your microphone and try again.");
      else if (capture.lastSliceError && !this.activeChunkMs)
        this.events.onError(capture.lastSliceError.message);
      else if (!capture.lastSliceError)
        this.events.onError("No speech detected. Check your microphone and try again.");
      return;
    }
    this.capture = undefined;
    this.setState("idle");
    this.events.onTranscript(
      text,
      capture.lastProvider,
      capture.attemptedExternal,
      capture.chunkFailures === 0,
    );
  }
}
