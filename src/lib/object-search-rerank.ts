import { defaultConfig } from "./config.ts";
import { FrameworkError } from "./errors.ts";
import { rerankCandidateLimit, rerankCandidates, type SearchReranker } from "./search-rerank.ts";
import { createSearchSourceReader, verifiedSearchSource } from "./search-source-verification.ts";
import { normalizeSearchFieldFilters } from "./source-access/search-fields.ts";
import type {
  ObjectFacade,
  SearchFieldFilter,
  SearchHit,
  SearchRequest,
  SearchResponse,
} from "./types.ts";

export type RankedObjectSearchResponse = SearchResponse & {
  readonly hits: readonly (SearchHit & { readonly rerankScore?: number })[];
  readonly reranking?: { readonly applied: boolean; readonly candidates: number };
};

/** Opt-in second-stage ranking over a facade's existing validated retrieval and exact filters. */
export async function searchWithReranking(
  facade: ObjectFacade,
  request: SearchRequest & { readonly rerank?: boolean },
  options: {
    readonly scorer?: SearchReranker;
    readonly signal?: AbortSignal;
    readonly fieldFilters?: readonly SearchFieldFilter[];
  } = {},
): Promise<RankedObjectSearchResponse> {
  const { rerank, ...baseRequest } = request;
  const { scorer, signal } = options;
  signal?.throwIfAborted();
  const filters = normalizeSearchFieldFilters(options.fieldFilters);
  const search = async (input: SearchRequest) => {
    const result = await facade.search(input, signal, filters.length === 0 ? undefined : filters);
    signal?.throwIfAborted();
    if (filters.length > 0 && result.fieldFiltersApplied !== true)
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "This search backend cannot apply exact field filters before ranking.",
      );
    return result;
  };
  if (rerank !== true) return search(baseRequest);
  if (!scorer)
    throw new FrameworkError(
      "RERANK_UNAVAILABLE",
      "Local search reranking is not configured or allowed. Omit rerank to use base ranking.",
    );

  const bounds = facade.config?.search ?? defaultConfig.search;
  const topN = baseRequest.topN ?? bounds.defaultTopN;
  if (!Number.isSafeInteger(topN) || topN < 1 || topN > bounds.maxTopN)
    throw new FrameworkError("VALIDATION", `topN must be an integer from 1 to ${bounds.maxTopN}.`);
  const limit = rerankCandidateLimit(topN, bounds.maxTopN);
  const result = await search({ ...baseRequest, topN: limit });
  const pool: { hit: SearchHit; passage: string }[] = [];
  {
    const read = createSearchSourceReader(facade, signal);
    for (const hit of result.hits.slice(0, limit)) {
      signal?.throwIfAborted();
      const verified = await verifiedSearchSource(read, hit);
      if (!verified) continue;
      const evidence = hit.matchedChunk?.text || hit.fulltextExcerpt || verified.body;
      pool.push({ hit, passage: `${hit.title.slice(0, 512)}\n${evidence.slice(0, 7_680)}` });
    }
  }
  const confirm = createSearchSourceReader(facade, signal);
  const ranked = await rerankCandidates({
    query: baseRequest.query,
    hits: pool,
    topN,
    scorer,
    ...(signal === undefined ? {} : { signal }),
    text: ({ passage }) => passage,
    confirm: async (entry) =>
      (await verifiedSearchSource(confirm, entry.hit)) ? entry : undefined,
  });
  return {
    ...result,
    hits: ranked.hits.map(({ hit, rerankScore }) =>
      rerankScore === undefined ? hit : { ...hit, rerankScore },
    ),
    reranking: ranked.reranking,
  };
}
