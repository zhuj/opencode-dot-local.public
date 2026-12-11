export type VoiceFailureKind = "unavailable" | "failed" | "timeout" | "empty" | "too-large";
export declare class VoiceAttemptFailure extends Error {
    readonly kind: VoiceFailureKind;
    readonly detail?: string | undefined;
    constructor(kind: VoiceFailureKind, detail?: string | undefined);
}
export interface VoiceAttemptFailureInfo {
    readonly operation: "transcribe" | "interpret";
    readonly providerLabel: string;
    readonly kind: "command" | "http" | "omni-http";
    readonly failure: VoiceFailureKind;
    readonly detail?: string;
}
export type VoiceAttemptFailureHandler = (info: VoiceAttemptFailureInfo) => void;
export declare function voiceLogLine(text: string): string;
/** For runtime errors only, never errors from parsing provider output. */
export declare function voiceAttemptDetail(error: unknown, sensitiveValue?: string): string;
export declare function reportVoiceAttemptFailure(handler: VoiceAttemptFailureHandler | undefined, attempt: Omit<VoiceAttemptFailureInfo, "failure" | "detail">, failure: VoiceAttemptFailure): void;
export declare const MAX_TRANSCRIPT_BYTES: number;
export declare function transcriptFromStdout(raw: Buffer): string;
/**
 * Runs one local CLI provider as a stdin→stdout filter. The promise settles
 * only once the process has exited: on timeout/abort/oversize the process
 * group is terminated (SIGTERM, then SIGKILL) and the recorded failure is
 * reported from the close event, so fallback never starts while the old
 * provider still runs.
 */
export declare function runCommandFilter(input: {
    command: string;
    args: string[];
    env?: Record<string, string>;
    cwd: string;
    stdin: Buffer;
    substitutions?: Record<string, string>;
    timeoutMs: number;
    signal?: AbortSignal;
    maxOutputBytes?: number;
}): Promise<Buffer>;
export declare function runCommandProvider(input: {
    command: string;
    args: string[];
    env?: Record<string, string>;
    cwd: string;
    audio: Buffer;
    format: string;
    language: string;
    prompt: string;
    timeoutMs: number;
    signal?: AbortSignal;
}): Promise<string>;
