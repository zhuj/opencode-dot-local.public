export declare class EmbeddingError extends Error {
    readonly code: string;
    constructor(code: string, message: string, options?: ErrorOptions);
}
export declare function fingerprint(value: unknown): string;
export declare function normalizeVector(values: ArrayLike<number>, dimensions: number): Float32Array;
export declare function weightedMean(vectors: readonly Float32Array[], weights: readonly number[], dimensions: number): Float32Array;
/** Internal provider windows are disjoint; persistent retrieval chunks have their own overlap. */
export declare function splitUtf8(text: string, maxBytes: number): string[];
export declare function assertTexts(texts: readonly string[]): void;
export declare function delay(milliseconds: number, signal?: AbortSignal): Promise<void>;
