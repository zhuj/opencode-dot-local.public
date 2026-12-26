import { type VoiceAttemptFailureHandler } from "./voice-command.ts";
import { type VoiceActionTool, type VoiceIntent } from "./voice-omni-http.ts";
import { type PreparedProvider } from "./voice-providers.ts";
export interface VoiceInterpretResult {
    intent: VoiceIntent | null;
    providerLabel: string;
    attemptedExternalLabels: string[];
}
/** Tries interpret-capable providers in order; busy/toggle gating is the caller's job. */
export declare function runInterpretChain(capable: PreparedProvider[], input: {
    transcript: string;
    tools: VoiceActionTool[];
}, deps: {
    projectRoot: string;
    signal?: AbortSignal;
    onAttemptFailure?: VoiceAttemptFailureHandler;
}): Promise<VoiceInterpretResult>;
