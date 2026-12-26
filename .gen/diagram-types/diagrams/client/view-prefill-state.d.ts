import type { ModelSnapshot, Operation, Profile, ViewSource } from "../contracts.js";
import type { GraphQuerySelection } from "../graph-query.js";
import type { CompiledViewPrefill, PrefillRecipe, PrefillTypeSelection, PrefillValues } from "../view-prefill/contracts.js";
export interface PrefillSelection {
    nodeIds: string[];
    edgeIds: string[];
}
export interface PrefillDraft {
    recipeId: string;
    version: number;
    values: PrefillValues;
    nodeTypes: string[];
    edgeTypes: string[];
}
/** Only selection-generated generic queries have immutable original starting objects. */
export declare function requiredSelectionPrefillSeeds(recipeId: string, selectionSeeds?: readonly string[]): string[];
/** Reused settings add their roots to the current selection; they never replace it. */
export declare function bindSelectionPrefillSeeds(recipeId: string, values: PrefillValues, selectionSeeds?: readonly string[]): PrefillValues;
/** Recheck the invariant before preview and before applying its reviewed result. */
export declare function assertSelectionPrefillSeeds(recipeId: string, values: PrefillValues, selectionSeeds?: readonly string[], result?: PrefillSelection): void;
export interface PrefillLimitFeedback {
    message: string;
    retry?: {
        parameterId: string;
        maximum: number;
        label: string;
    };
}
/** Translate only the generated query's known limits; other diagnostics stay intact. */
export declare function prefillLimitFeedback(message: string, recipe: PrefillRecipe | undefined): PrefillLimitFeedback | undefined;
/** A preview is a proposal for one observed model version, never authority to edit its objects. */
export declare function checkedPrefillSelection(snapshot: ModelSnapshot, profile: Profile, viewTypeId: string, compiled: CompiledViewPrefill, result: GraphQuerySelection | undefined): PrefillSelection;
export declare function assertPrefillPreviewCurrent(base: ModelSnapshot, current: ModelSnapshot | undefined): void;
/** Explicitly false prevents includeObjects from discovering extra links behind the preview. */
export declare function prefillIncludeOperations(viewId: string, selection: PrefillSelection): Operation[];
/** A standalone expression can be pasted into the existing source/query editor and replayed. */
export declare function standalonePrefillQuery(compiled: CompiledViewPrefill): string;
export declare function prefillSourceOperation(snapshot: ModelSnapshot, viewId: string, viewTypeId: string, compiled: CompiledViewPrefill, sourceId: string): Operation | undefined;
/** Structured provenance is reusable only while the executable expression still matches it. */
export declare function sourcePrefillDraft(source: ViewSource): PrefillDraft | undefined;
export declare function prefillDraft(compiled: CompiledViewPrefill): PrefillDraft;
export declare function readPrefillDraft(raw: unknown): PrefillDraft | undefined;
export declare function draftTypeSelection(draft: PrefillDraft): PrefillTypeSelection;
