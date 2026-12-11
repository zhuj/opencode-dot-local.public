import type { OnnxEmbeddingConfig } from "./onnx.ts";
/** Local snapshot paths also prevent upstream metadata probes from falling back to a mutable main revision. */
export declare function resolveModelDirectory(config: OnnxEmbeddingConfig, signal: AbortSignal): Promise<string>;
/**
 * Ensures the pinned snapshot exists, fetching the missing files when the configuration permits it.
 * A complete snapshot is returned without any network request, so a prepared cache costs nothing.
 */
export declare function ensureModelSnapshot(config: OnnxEmbeddingConfig, signal?: AbortSignal): Promise<string>;
