import type { SearchReranker } from "../lib/search-rerank.ts";
/** Operator-owned config only. Constructing the scorer does not open or load a model. */
export declare function configuredSearchReranker(config: unknown, allowLegacyMemoryConfig?: boolean): SearchReranker | undefined;
