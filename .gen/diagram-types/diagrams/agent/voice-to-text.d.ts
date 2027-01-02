import { type VoiceProviderConfig } from "./contracts.ts";
import { type VoiceAttemptFailureHandler } from "./voice-command.ts";
import { type VoiceActionTool, type VoiceIntent } from "./voice-omni-http.ts";
import { type PreparedProvider, type VoiceProviderDiscovery } from "./voice-providers.ts";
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
export declare function normalizeVoiceTranscript(text: string): string;
export declare function stripVoiceModifiers(text: string): string;
export declare function spokenOnlyTranscript(text: string): string;
export declare function createVoiceTranscriber(providers: VoiceProviderConfig[] | undefined, options: {
    projectRoot: string;
    signal?: AbortSignal;
    enabled?: boolean;
    modifiersEnabled?: boolean;
    onAttemptFailure?: VoiceAttemptFailureHandler;
}): Promise<VoiceTranscriber>;
export type { PreparedProvider };
