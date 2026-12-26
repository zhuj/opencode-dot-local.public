import type { MergeJsonContext, MergeJsonResult, ObjectMergeConflict, ObjectMergeValue } from "./contracts.js";
export declare const compareIds: (a: string, b: string) => number;
/** Order-independent JSON equality, without interpreting authored strings as references. */
export declare function stableMergeJson(value: unknown): string;
export declare const mergeValuesEqual: (a: unknown, b: unknown) => boolean;
/** Reversible, collision-free path identity; no runtime/time/random state enters a preview. */
export declare function mergeConflictId(kind: ObjectMergeConflict["kind"], objectId: string, path?: readonly string[]): string;
/** Merge absent and nonconflicting values; scalar/ordered-array disagreements require a decision.
 * Candidates are survivor-first, so unresolved previews use an intelligible provisional value.
 */
export declare function mergeJsonValues(candidates: readonly ObjectMergeValue[], context: MergeJsonContext): MergeJsonResult;
