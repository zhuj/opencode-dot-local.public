import type { ChunkingConfig, EmbeddedChunk, EmbeddingProvider, TextChunk } from "./types.ts";
/** Offsets count Unicode code points, so a boundary never splits a surrogate pair. */
export declare function chunkText(text: string, config: ChunkingConfig): TextChunk[];
export declare function validateChunking(config: ChunkingConfig): void;
export declare function embeddingFingerprint(provider: EmbeddingProvider, config: ChunkingConfig): string;
export declare function embedChunks(provider: EmbeddingProvider, chunks: readonly TextChunk[], signal?: AbortSignal): Promise<EmbeddedChunk[]>;
