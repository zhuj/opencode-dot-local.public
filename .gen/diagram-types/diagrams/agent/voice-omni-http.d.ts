/** Transcribes through an omni chat model (audio as an `input_audio` part). */
export declare function runOmniTranscribe(input: {
    baseUrl: string;
    model: string;
    apiKey?: string;
    language?: string;
    markModifiers?: boolean;
    timeoutMs: number;
    audio: Buffer;
    format: string;
    signal?: AbortSignal;
}): Promise<string>;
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
export declare function runHttpInterpret(input: {
    baseUrl: string;
    model: string;
    apiKey?: string;
    timeoutMs: number;
    transcript: string;
    tools: VoiceActionTool[];
    signal?: AbortSignal;
}): Promise<VoiceIntent | null>;
