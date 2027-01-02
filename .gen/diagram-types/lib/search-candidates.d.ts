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
export declare function fuseSearchCandidates<Lexical, Semantic>(lexical: readonly Lexical[], semantic: readonly Semantic[], lexicalKey: (match: Lexical) => string, semanticKey: (match: Semantic) => string, weights: RankWeights): {
    lexical?: CandidateEvidence<Lexical>;
    semantic?: CandidateEvidence<Semantic>;
    key: string;
    score: number;
}[];
export {};
