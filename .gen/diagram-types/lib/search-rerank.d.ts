import { FrameworkError } from "./errors.js";
/** Scores local query and passage text pairs in order; higher scores rank first. */
export type SearchReranker = (query: string, passages: readonly string[], signal?: AbortSignal) => Promise<readonly number[]>;
export declare const MAX_RERANK_QUERY_CHARS = 2048;
export declare const MAX_RERANK_PASSAGE_CHARS = 8192;
export declare const MAX_RERANK_PASSAGES = 32;
export declare function boundRerankQuery(query: string): string;
export declare function boundRerankPassage(passage: string): string;
/** Size the retrieval pool from pre-validated bounds without reducing the requested topN. */
export declare function rerankCandidateLimit(topN: number, maxTopN: number): number;
/** @internal Redact errors that can include local paths or input text. */
export declare function rerankUnavailable(): FrameworkError;
/**
 * Reranks an already eligible pool. No scorer or confirmation runs if the pool fits topN.
 * Otherwise confirmation runs only on the selected hits; dropped hits are not replaced.
 */
export declare function rerankCandidates<Hit extends object>(options: {
    readonly query: string;
    readonly hits: readonly Hit[];
    readonly topN: number;
    readonly scorer: SearchReranker;
    readonly text: (hit: Hit) => string;
    readonly signal?: AbortSignal;
    readonly confirm?: (hit: Hit) => Promise<Hit | undefined>;
}): Promise<{
    hits: (Hit & {
        rerankScore?: number;
    })[];
    reranking: {
        applied: boolean;
        candidates: number;
    };
}>;
