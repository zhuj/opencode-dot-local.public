import { VOICE_MIME_CANDIDATES, type VoiceTranscriber } from "./agent-workspace-voice-types.ts";

export interface VoiceCaptureSegment {
  chunks: Blob[];
  resolve: (blob: Blob) => void;
  done: Promise<Blob>;
  expectedStop: boolean;
  enqueued: boolean;
  maxRms: number;
}

export interface VoiceCapture {
  segment: VoiceCaptureSegment | undefined;
  texts: string[];
  queue: Promise<void>;
  abort: AbortController;
  finalizing: boolean;
  anySpeech: boolean;
  lastProvider: string;
  attemptedExternal: string[];
  pendingStart: boolean;
  lastSliceError: Error | undefined;
  rotating: boolean;
  rotationDone: Promise<void> | undefined;
  chunkFailures: number;
}

export function createVoiceCapture(): VoiceCapture {
  return {
    segment: undefined,
    texts: [],
    queue: Promise.resolve(),
    abort: new AbortController(),
    finalizing: false,
    anySpeech: false,
    lastProvider: "",
    attemptedExternal: [],
    pendingStart: false,
    lastSliceError: undefined,
    rotating: false,
    rotationDone: undefined,
    chunkFailures: 0,
  };
}

export function sampleSegmentLevel(
  analyser: AnalyserNode | undefined,
  segment: VoiceCaptureSegment | undefined,
): number {
  if (!analyser || !segment) return 0;
  const data = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(data);
  let sum = 0;
  for (const value of data) {
    const centered = (value - 128) / 128;
    sum += centered * centered;
  }
  const rms = Math.sqrt(sum / Math.max(1, data.length));
  if (rms > segment.maxRms) segment.maxRms = rms;
  return Math.min(1, rms * 4);
}

export function createSegmentRecorder(args: {
  stream: MediaStream;
  capture: VoiceCapture;
  isCurrent: (capture: VoiceCapture) => boolean;
  onDeviceStop: (segment: VoiceCaptureSegment, blob: Blob) => void;
}): { recorder: MediaRecorder; segment: VoiceCaptureSegment } {
  const mimeType = VOICE_MIME_CANDIDATES.find((candidate) =>
    MediaRecorder.isTypeSupported(candidate),
  );
  const recorder = new MediaRecorder(args.stream, mimeType ? { mimeType } : undefined);
  const segment: VoiceCaptureSegment = {
    chunks: [],
    resolve: () => undefined,
    done: Promise.resolve(new Blob([], { type: recorder.mimeType || "audio/webm" })),
    expectedStop: false,
    enqueued: false,
    maxRms: 0,
  };
  segment.done = new Promise<Blob>((resolve) => {
    segment.resolve = resolve;
  });
  recorder.ondataavailable = (event) => {
    if (args.isCurrent(args.capture) && event.data.size) segment.chunks.push(event.data);
  };
  recorder.onstop = () => {
    const blob = new Blob(segment.chunks, {
      type: recorder.mimeType || mimeType || "audio/webm",
    });
    segment.resolve(blob);
    if (!segment.expectedStop) args.onDeviceStop(segment, blob);
  };
  args.capture.segment = segment;
  recorder.start(250);
  return { recorder, segment };
}

export function enqueueSliceTranscription(args: {
  transcriber: VoiceTranscriber;
  capture: VoiceCapture;
  segment: VoiceCaptureSegment;
  blob: Blob;
  chunked: boolean;
  meterAvailable: boolean;
  /** Configured language snapshot; falls back to the browser language per slice. */
  language?: string;
  isCurrent: (capture: VoiceCapture) => boolean;
  onChunkText?: (text: string) => void;
  onChunkError?: (message: string) => void;
}): void {
  const { capture, segment, blob } = args;
  segment.enqueued = true;
  capture.queue = capture.queue.then(async () => {
    if (!args.isCurrent(capture) || capture.abort.signal.aborted) return;
    if (!blob.size) return;
    if (args.meterAvailable && segment.maxRms < 0.002) return;
    capture.anySpeech = true;
    try {
      const result = await args.transcriber.transcribeAudio(blob, {
        language: args.language ?? navigator.language,
        signal: capture.abort.signal,
      });
      if (!args.isCurrent(capture)) return;
      capture.lastProvider = result.provider;
      for (const label of result.attemptedProviders ?? [])
        if (!capture.attemptedExternal.includes(label)) capture.attemptedExternal.push(label);
      const text = result.text.trim();
      if (text) {
        capture.texts.push(text);
        if (args.chunked) args.onChunkText?.(text);
      }
    } catch (error) {
      if (!args.isCurrent(capture) || capture.abort.signal.aborted) return;
      capture.chunkFailures += 1;
      capture.lastSliceError = error instanceof Error ? error : new Error(String(error));
      args.onChunkError?.(capture.lastSliceError.message);
    }
  });
}

/** Best-effort level meter; unavailable Web Audio yields meterAvailable=false. */
export function attachLevelMeter(stream: MediaStream): {
  audioContext: AudioContext | undefined;
  analyser: AnalyserNode | undefined;
  meterAvailable: boolean;
} {
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return { audioContext: undefined, analyser: undefined, meterAvailable: false };
    const audioContext = new AudioCtor();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    return { audioContext, analyser, meterAvailable: true };
  } catch {
    return { audioContext: undefined, analyser: undefined, meterAvailable: false };
  }
}

/** Arm the level/elapsed/slice timers for a capture; returns the disarm fn. */
export function armCaptureTimers(args: {
  capture: VoiceCapture;
  isCurrent: (capture: VoiceCapture) => boolean;
  analyser: AnalyserNode | undefined;
  startedAt: number;
  pausedAt: () => number;
  pausedTotal: () => number;
  state: () => string;
  chunkMs?: number;
  onLevel: (level: number) => void;
  onElapsed: (seconds: number) => void;
  onRotate: (capture: VoiceCapture) => void;
  onCap: (capture: VoiceCapture) => void;
}): () => void {
  const meterTimer = setInterval(() => {
    if (args.isCurrent(args.capture))
      args.onLevel(sampleSegmentLevel(args.analyser, args.capture.segment));
  }, 100);
  const elapsedTimer = setInterval(() => {
    if (!args.isCurrent(args.capture)) return;
    const end = args.state() === "paused" ? args.pausedAt() : Date.now();
    args.onElapsed(Math.max(0, Math.floor((end - args.startedAt - args.pausedTotal()) / 1000)));
    if (Date.now() - args.startedAt >= 5 * 60_000) args.onCap(args.capture);
  }, 250);
  const sliceTimer = args.chunkMs
    ? setInterval(() => args.onRotate(args.capture), args.chunkMs)
    : undefined;
  return () => {
    clearInterval(meterTimer);
    clearInterval(elapsedTimer);
    if (sliceTimer) clearInterval(sliceTimer);
  };
}

/** Stops the current segment (unless the device already did) and resolves its blob. */
export async function settleSegmentStop(args: {
  recorder: MediaRecorder;
  segment: VoiceCaptureSegment;
  alreadyStopped: boolean;
  stoppedBlob?: Blob;
}): Promise<Blob> {
  if (args.alreadyStopped)
    return (
      args.stoppedBlob ??
      new Blob(args.segment.chunks, { type: args.recorder.mimeType || "audio/webm" })
    );
  args.segment.expectedStop = true;
  try {
    args.recorder.stop();
  } catch {
    // Already inactive (device stop raced us): done resolved by onstop.
  }
  return args.segment.done;
}

/** Acquires the microphone stream plus its best-effort level meter. */
export async function openRecorderStream(): Promise<{
  stream: MediaStream;
  audioContext: AudioContext | undefined;
  analyser: AnalyserNode | undefined;
  meterAvailable: boolean;
}> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  return { stream, ...attachLevelMeter(stream) };
}

/** Stops the current segment, enqueues its transcription, and starts the next. */
export async function rotateCaptureSegment(args: {
  capture: VoiceCapture;
  recorder: MediaRecorder | undefined;
  state: () => string;
  isCurrent: (capture: VoiceCapture) => boolean;
  enqueue: (capture: VoiceCapture, segment: VoiceCaptureSegment, blob: Blob) => void;
  startSegment: (capture: VoiceCapture) => VoiceCaptureSegment;
}): Promise<void> {
  const { capture } = args;
  if (
    !args.isCurrent(capture) ||
    capture.finalizing ||
    capture.rotating ||
    args.state() !== "recording"
  )
    return;
  const segment = capture.segment;
  const recorder = args.recorder;
  if (!segment || !recorder) return;
  capture.rotating = true;
  const rotation = (async () => {
    segment.expectedStop = true;
    try {
      recorder.stop();
    } catch {
      return;
    }
    const blob = await segment.done;
    if (!args.isCurrent(capture)) return;
    args.enqueue(capture, segment, blob);
    if (capture.finalizing) return;
    if (args.state() === "recording") args.startSegment(capture);
    else if (args.state() === "paused") capture.pendingStart = true;
  })();
  capture.rotationDone = rotation;
  try {
    await rotation;
  } finally {
    capture.rotating = false;
    if (capture.rotationDone === rotation) capture.rotationDone = undefined;
  }
}
