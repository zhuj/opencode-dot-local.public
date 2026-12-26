import { type VoiceTranscriber } from "./agent-workspace-voice-types.ts";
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
export declare function createVoiceCapture(): VoiceCapture;
export declare function sampleSegmentLevel(analyser: AnalyserNode | undefined, segment: VoiceCaptureSegment | undefined): number;
export declare function createSegmentRecorder(args: {
    stream: MediaStream;
    capture: VoiceCapture;
    isCurrent: (capture: VoiceCapture) => boolean;
    onDeviceStop: (segment: VoiceCaptureSegment, blob: Blob) => void;
}): {
    recorder: MediaRecorder;
    segment: VoiceCaptureSegment;
};
export declare function enqueueSliceTranscription(args: {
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
}): void;
/** Best-effort level meter; unavailable Web Audio yields meterAvailable=false. */
export declare function attachLevelMeter(stream: MediaStream): {
    audioContext: AudioContext | undefined;
    analyser: AnalyserNode | undefined;
    meterAvailable: boolean;
};
/** Arm the level/elapsed/slice timers for a capture; returns the disarm fn. */
export declare function armCaptureTimers(args: {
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
}): () => void;
/** Stops the current segment (unless the device already did) and resolves its blob. */
export declare function settleSegmentStop(args: {
    recorder: MediaRecorder;
    segment: VoiceCaptureSegment;
    alreadyStopped: boolean;
    stoppedBlob?: Blob;
}): Promise<Blob>;
/** Acquires the microphone stream plus its best-effort level meter. */
export declare function openRecorderStream(): Promise<{
    stream: MediaStream;
    audioContext: AudioContext | undefined;
    analyser: AnalyserNode | undefined;
    meterAvailable: boolean;
}>;
/** Stops the current segment, enqueues its transcription, and starts the next. */
export declare function rotateCaptureSegment(args: {
    capture: VoiceCapture;
    recorder: MediaRecorder | undefined;
    state: () => string;
    isCurrent: (capture: VoiceCapture) => boolean;
    enqueue: (capture: VoiceCapture, segment: VoiceCaptureSegment, blob: Blob) => void;
    startSegment: (capture: VoiceCapture) => VoiceCaptureSegment;
}): Promise<void>;
