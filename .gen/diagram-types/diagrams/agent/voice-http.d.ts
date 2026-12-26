/** Streams a response body under a hard byte cap before any parsing. */
export declare function readBoundedBody(response: Response, cap: number): Promise<Buffer>;
export declare function httpFailureDetail(response: Response): string;
export declare function withTimeoutSignal(timeoutMs: number, signal?: AbortSignal): {
    signal: AbortSignal;
    timedOut: () => boolean;
    cleanup: () => void;
};
/**
 * Runs one OpenAI-compatible HTTP transcription provider. Redirects are
 * refused outright: a recording (and its bearer credential) must never be
 * forwarded to a destination other than the configured endpoint. The
 * response body is streamed under a hard byte cap before parsing.
 */
export declare function runHttpProvider(input: {
    baseUrl: string;
    model: string;
    apiKey: string;
    language?: string;
    prompt?: string;
    timeoutMs: number;
    audio: Buffer;
    format: string;
    signal?: AbortSignal;
}): Promise<string>;
