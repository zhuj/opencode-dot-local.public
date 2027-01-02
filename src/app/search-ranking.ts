import { isAbsolute } from "node:path";
import { createLocalSearchReranker } from "../lib/embeddings/rerank.ts";
import type { SearchReranker } from "../lib/search-rerank.ts";
import { isRecord } from "../lib/vault/read-data.ts";

/** Operator-owned config only. Constructing the scorer does not open or load a model. */
export function configuredSearchReranker(
  config: unknown,
  allowLegacyMemoryConfig = false,
): SearchReranker | undefined {
  if (!isRecord(config)) return undefined;
  const setting =
    config.searchReranker ?? (allowLegacyMemoryConfig ? config.memoryReranker : undefined);
  const modelPath = isRecord(setting) ? setting.modelPath : undefined;
  return typeof modelPath === "string" && isAbsolute(modelPath)
    ? createLocalSearchReranker(modelPath)
    : undefined;
}
