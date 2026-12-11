export type KeyMatchStrategy = "exact" | "case-insensitive" | "normalized" | "levenshtein";
export interface KeyMatchOptions {
    readonly fuzzy?: boolean;
    readonly maxDistance?: number;
    readonly minConfidence?: number;
}
export type KeyMatchResult = {
    readonly kind: "match";
    readonly key: string;
    readonly strategy: KeyMatchStrategy;
    readonly confidence: number;
} | {
    readonly kind: "ambiguous";
    readonly candidates: readonly string[];
    readonly strategy: KeyMatchStrategy;
    readonly confidence: number;
} | {
    readonly kind: "none";
};
/** Case and conventional word separators change spelling, not a property's meaning. */
export declare function normalizeKey(key: string): string;
/** Equal candidates are an error for callers to report, never a declaration-order tie-break. */
export declare function matchKey(input: string, validKeys: readonly string[], options?: KeyMatchOptions): KeyMatchResult;
export declare function levenshteinDistance(left: string, right: string): number;
