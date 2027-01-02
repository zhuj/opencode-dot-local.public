import { FrameworkError } from "./errors.js";

/** Scores local query and passage text pairs in order; higher scores rank first. */
export type SearchReranker = (
  query: string,
  passages: readonly string[],
  signal?: AbortSignal,
) => Promise<readonly number[]>;

export const MAX_RERANK_QUERY_CHARS = 2_048;
export const MAX_RERANK_PASSAGE_CHARS = 8_192;
export const MAX_RERANK_PASSAGES = 32;

export function boundRerankQuery(query: string): string {
  return query.slice(0, MAX_RERANK_QUERY_CHARS);
}

export function boundRerankPassage(passage: string): string {
  return passage.slice(0, MAX_RERANK_PASSAGE_CHARS);
}

/** Size the retrieval pool from pre-validated bounds without reducing the requested topN. */
export function rerankCandidateLimit(topN: number, maxTopN: number): number {
  return Math.max(topN, Math.min(maxTopN, MAX_RERANK_PASSAGES, 3 * topN));
}

/** @internal Redact errors that can include local paths or input text. */
export function rerankUnavailable(): FrameworkError {
  return new FrameworkError("RERANK_UNAVAILABLE", "Search reranker is unavailable.");
}

/**
 * Reranks an already eligible pool. No scorer or confirmation runs if the pool fits topN.
 * Otherwise confirmation runs only on the selected hits; dropped hits are not replaced.
 */
export async function rerankCandidates<Hit extends object>(options: {
  readonly query: string;
  readonly hits: readonly Hit[];
  readonly topN: number;
  readonly scorer: SearchReranker;
  readonly text: (hit: Hit) => string;
  readonly signal?: AbortSignal;
  readonly confirm?: (hit: Hit) => Promise<Hit | undefined>;
}): Promise<{
  hits: (Hit & { rerankScore?: number })[];
  reranking: { applied: boolean; candidates: number };
}> {
  const { query, hits, topN, scorer, text, signal, confirm } = options;
  signal?.throwIfAborted();
  if (!Number.isSafeInteger(topN) || topN < 1)
    throw new FrameworkError("VALIDATION", "topN must be a positive integer.");
  const candidates = hits.length;
  if (candidates <= topN) {
    return { hits: [...hits], reranking: { applied: false, candidates } };
  }
  if (candidates > MAX_RERANK_PASSAGES) {
    throw new FrameworkError(
      "VALIDATION",
      `Reranking accepts at most ${MAX_RERANK_PASSAGES} candidates.`,
    );
  }

  const pool = [...hits];
  const passages = pool.map((hit) => {
    signal?.throwIfAborted();
    return boundRerankPassage(text(hit));
  });
  signal?.throwIfAborted();
  let ranked: { hit: Hit; score: number; index: number }[];
  try {
    const scores = await scorer(boundRerankQuery(query), passages, signal);
    signal?.throwIfAborted();
    if (!Array.isArray(scores) || scores.length !== candidates) throw rerankUnavailable();
    ranked = pool.map((hit, index) => {
      const score: unknown = scores[index];
      if (typeof score !== "number" || !Number.isFinite(score)) throw rerankUnavailable();
      return { hit, score, index };
    });
  } catch {
    signal?.throwIfAborted();
    throw rerankUnavailable();
  }

  ranked.sort((a, b) => b.score - a.score || a.index - b.index);
  const selected = [];
  for (const { hit, score } of ranked.slice(0, topN)) {
    signal?.throwIfAborted();
    let confirmed: Hit | undefined;
    try {
      confirmed = confirm ? await confirm(hit) : hit;
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    }
    signal?.throwIfAborted();
    if (confirmed !== undefined) selected.push({ ...confirmed, rerankScore: score });
  }
  signal?.throwIfAborted();
  return { hits: selected, reranking: { applied: true, candidates } };
}
