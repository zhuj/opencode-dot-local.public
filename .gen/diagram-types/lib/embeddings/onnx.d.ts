import type { EmbeddingConfig, EmbeddingProvider } from "../types.ts";
export type OnnxEmbeddingConfig = Extract<EmbeddingConfig, {
    provider: "onnx";
}>;
export type OnnxDevice = OnnxEmbeddingConfig["device"];
/** Options shared by the tokenizer and the model; the execution device selects the ONNX Runtime backend. */
export interface OnnxRuntimeOptions {
    readonly revision: string;
    readonly dtype: OnnxEmbeddingConfig["dtype"];
    readonly device: OnnxDevice;
    readonly cache_dir: string;
    readonly local_files_only: true;
    readonly session_options: {
        readonly logSeverityLevel: 3;
    };
}
/** Pure options builder so the execution device stays verifiable without loading a model. */
export declare function buildOnnxRuntimeOptions(config: OnnxEmbeddingConfig): OnnxRuntimeOptions;
/** True when a creation failure names the execution provider rather than the model content. */
export declare function isOnnxDeviceFailure(error: unknown, device: OnnxDevice): boolean;
/** Maps an unusable execution provider to a stable, actionable error instead of an opaque upstream failure. */
export declare function mapOnnxDeviceFailure(error: unknown, device: OnnxDevice): unknown;
/** Recursive bisection preserves all source characters without relying on a token/character estimate. */
export declare function splitByTokenBudget(text: string, prefix: string, maxTokens: number, countTokens: (text: string) => number, signal?: AbortSignal): string[];
export declare function createOnnxEmbeddingProvider(config: OnnxEmbeddingConfig): Promise<EmbeddingProvider>;
/** Keep native runtime loading lazy and behind the portable build’s ONNX boundary. */
export declare function loadOnnxTransformers(): Promise<typeof import("@huggingface/transformers")>;
