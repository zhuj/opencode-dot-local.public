import type { VoiceRecorderEvents, VoiceTranscriber } from "./agent-workspace-voice-types.ts";
export { type VoiceRecorderEvents, type VoiceRecorderState, type VoiceTranscriber, voiceRecordingSupported, } from "./agent-workspace-voice-types.ts";
/**
 * Remove standalone filler tokens (um, uh, er, erm, uhm) from dictated text.
 * Word boundaries keep fillers inside real words ("umbrella", "her",
 * "ermintrude") and discourse markers such as "like" or "you know" are
 * meaningful speech, not fillers, so they are always kept. The result is
 * idempotent: cleaning already-cleaned text changes nothing, which lets
 * insertion paths apply it exactly once to raw text and safely reuse the
 * cleaned chunk when the final transcript is assembled.
 */
export declare function stripFillerWords(text: string): string;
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
export declare class AgentVoiceRecorder {
    private readonly transcriber;
    private readonly events;
    private currentState;
    private capture;
    private stream;
    private recorder;
    private audioContext;
    private analyser;
    private meterAvailable;
    private disarmTimers;
    private clock;
    /** Interval/language chosen for the next recording. */
    private configuredChunkMs;
    private configuredLanguage;
    /** Snapshot taken at recording start; the active recording never changes mid-flight. */
    private activeChunkMs;
    private activeLanguage;
    constructor(transcriber: VoiceTranscriber, events: VoiceRecorderEvents, options?: {
        chunkMs?: number;
        language?: string;
    });
    /**
     * Set the slice interval for the next recording (`null` = Off: one
     * whole-clip transcription at Stop). Calling this mid-recording is a
     * no-op for the active recording, which keeps its start snapshot.
     */
    setChunkMs(ms: number | null): void;
    /**
     * Set the transcription language for the next recording (`undefined` =
     * Auto: the browser language). Same snapshot rule as setChunkMs. A
     * provider with a fixed configured language still overrides this.
     */
    setLanguage(language: string | undefined): void;
    private setState;
    private clearTimers;
    private releaseCapture;
    toggle(): Promise<void>;
    pause(): void;
    resume(): void;
    cancel(): void;
    dispose(): void;
    private startSegment;
    private enqueueSlice;
    private rotateSegment;
    private start;
    private finalize;
}
