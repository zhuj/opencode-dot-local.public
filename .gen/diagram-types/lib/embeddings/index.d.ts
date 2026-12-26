import type { EmbeddingConfig, EmbeddingProvider } from "../types.ts";
export type { EmbeddingConfig, EmbeddingProvider } from "../types.ts";
export { EmbeddingError } from "./common.ts";
export { buildOnnxRuntimeOptions, createOnnxEmbeddingProvider, isOnnxDeviceFailure, mapOnnxDeviceFailure, type OnnxDevice, type OnnxEmbeddingConfig, type OnnxRuntimeOptions, } from "./onnx.ts";
export { type OpenAIEmbeddingConfig, OpenAIEmbeddingProvider, type OpenAIProviderDependencies, } from "./openai.ts";
export declare function createEmbeddingProvider(config: EmbeddingConfig): Promise<EmbeddingProvider | undefined>;
