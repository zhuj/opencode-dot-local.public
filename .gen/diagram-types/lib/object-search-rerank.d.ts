import { type SearchReranker } from "./search-rerank.ts";
import type { ObjectFacade, SearchFieldFilter, SearchHit, SearchRequest, SearchResponse } from "./types.ts";
export type RankedObjectSearchResponse = SearchResponse & {
    readonly hits: readonly (SearchHit & {
        readonly rerankScore?: number;
    })[];
    readonly reranking?: {
        readonly applied: boolean;
        readonly candidates: number;
    };
};
/** Opt-in second-stage ranking over a facade's existing validated retrieval and exact filters. */
export declare function searchWithReranking(facade: ObjectFacade, request: SearchRequest & {
    readonly rerank?: boolean;
}, options?: {
    readonly scorer?: SearchReranker;
    readonly signal?: AbortSignal;
    readonly fieldFilters?: readonly SearchFieldFilter[];
}): Promise<RankedObjectSearchResponse>;
