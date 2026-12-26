import { type ModelDocument, type Profile } from "../contracts.js";
import type { PrefillRecipe, PrefillValues } from "./contracts.js";
export interface SelectionViewTypeOption {
    id: string;
    label: string;
    description?: string;
    group?: string;
    compatible: boolean;
    seedIds: string[];
    incompatibleSeedIds: string[];
    reason?: string;
}
export interface SelectionRecipeBinding {
    recipe: PrefillRecipe;
    values: PrefillValues;
    bindings: {
        parameterId: string;
        candidateIds: string[];
        selectedIds: string[];
    }[];
    requiresChoice: boolean;
}
/** Compatibility follows actual canonical types and the existing view representation allowlists. */
export declare function selectionViewTypes(document: ModelDocument, profile: Profile, ids: readonly string[]): SelectionViewTypeOption[];
/** Bind only selected compatible objects. Ambiguous single anchors remain explicit choices. */
export declare function selectionRecipeBindings(document: ModelDocument, profile: Profile, viewTypeId: string, ids: readonly string[]): SelectionRecipeBinding[];
export declare function selectionQueryFailure(message: string): {
    code: "PREFILL_DISCONNECTED" | "PREFILL_PATH_DEPTH" | "PREFILL_SEARCH_LIMIT";
    message: string;
} | undefined;
