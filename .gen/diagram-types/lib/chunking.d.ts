import type { ChunkingConfig, EmbeddedChunk, EmbeddingProvider, TextChunk } from "./types.ts";
/** Offsets count Unicode code points, so a boundary never splits a surrogate pair. */
export declare function chunkText(text: string, config: ChunkingConfig): TextChunk[];
export declare function validateChunking(config: ChunkingConfig): void;
export declare function embeddingFingerprint(provider: EmbeddingProvider, config: ChunkingConfig): string;
export declare function embedChunks(provider: EmbeddingProvider, chunks: readonly TextChunk[], signal?: AbortSignal): Promise<EmbeddedChunk[]>;
export declare function embedDocument(provider: EmbeddingProvider, raw: string, config: ChunkingConfig, signal?: AbortSignal): Promise<EmbeddedChunk[]>;
/** Embed each distinct chunk text once, then restore the original chunks and their anchors. */
export declare function embedChunksWith(chunks: readonly TextChunk[], embedBatch: (texts: readonly string[], signal?: AbortSignal) => Promise<readonly Float32Array[]>, signal?: AbortSignal): Promise<EmbeddedChunk[]>;
