import type { EmbeddingProvider as FrameworkEmbeddingProvider } from "../types.ts";
/** The supplied single-text interface, adapted to the framework's batched providers. */
export interface EmbeddingProvider {
    readonly dimensions: number;
    readonly fingerprint: string;
    readonly available?: boolean;
    embed(text: string, purpose?: "query" | "document", signal?: AbortSignal): Promise<Float32Array>;
    embedBatch(texts: readonly string[], purpose?: "query" | "document", signal?: AbortSignal): Promise<readonly Float32Array[]>;
}
/** Preserve query/document prefixes, cancellation, and provider ownership at this boundary. */
export declare function toIndexEmbeddingProvider(provider: FrameworkEmbeddingProvider): EmbeddingProvider;
