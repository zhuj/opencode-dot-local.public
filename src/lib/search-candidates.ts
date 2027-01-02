interface CandidateEvidence<Match> {
  readonly rank: number;
  readonly match: Match;
}

interface RankWeights {
  readonly fulltextWeight: number;
  readonly semanticWeight: number;
  readonly rrfK: number;
}

/** Merge prefiltered, best-first legs by identity; retain both evidence records and stable order. */
export function fuseSearchCandidates<Lexical, Semantic>(
  lexical: readonly Lexical[],
  semantic: readonly Semantic[],
  lexicalKey: (match: Lexical) => string,
  semanticKey: (match: Semantic) => string,
  weights: RankWeights,
) {
  const combined = new Map<
    string,
    { lexical?: CandidateEvidence<Lexical>; semantic?: CandidateEvidence<Semantic> }
  >();
  lexical.forEach((match, index) => {
    combined.set(lexicalKey(match), { lexical: { rank: index + 1, match } });
  });
  semantic.forEach((match, index) => {
    const key = semanticKey(match);
    const entry = combined.get(key) ?? {};
    entry.semantic = { rank: index + 1, match };
    combined.set(key, entry);
  });
  return Array.from(combined, ([key, entry]) => ({
    key,
    ...entry,
    score:
      (entry.lexical === undefined
        ? 0
        : weights.fulltextWeight / (weights.rrfK + entry.lexical.rank)) +
      (entry.semantic === undefined
        ? 0
        : weights.semanticWeight / (weights.rrfK + entry.semantic.rank)),
  }));
}
