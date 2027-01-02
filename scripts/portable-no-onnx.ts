import { EmbeddingError } from "../src/lib/embeddings/common.ts";

// Build-only replacement for the ONNX module. Importing the application remains
// harmless; only an explicit request for the excluded provider is rejected.
function unavailable(): never {
  throw new EmbeddingError(
    "ONNX_NOT_INCLUDED",
    "This portable build excludes local ONNX embeddings (--without-onnx). Rebuild without --without-onnx, or configure embeddings.provider as disabled or openai.",
  );
}

export {
  unavailable as buildOnnxRuntimeOptions,
  unavailable as createOnnxEmbeddingProvider,
  unavailable as isOnnxDeviceFailure,
  unavailable as loadOnnxTransformers,
  unavailable as mapOnnxDeviceFailure,
  unavailable as splitByTokenBudget,
};
