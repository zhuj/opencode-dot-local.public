import { type ModelDocument, type Profile } from "../contracts.js";
import type { CompiledViewPrefill, PrefillParameter, PrefillRecipe, PrefillTypeOption, PrefillTypeSelection, PrefillValues } from "./contracts.js";
export declare function viewPrefillRecipes(profile: Profile, viewTypeId: string): PrefillRecipe[];
export declare function prefillDefaults(recipe: PrefillRecipe): PrefillValues;
export declare function prefillAnchorOptions(document: ModelDocument, profile: Profile, viewTypeId: string, parameter: PrefillParameter): {
    id: string;
    label: string;
    type: string;
}[];
export declare function prefillTypeOptions(profile: Profile, viewTypeId: string, recipe: PrefillRecipe): {
    nodes: PrefillTypeOption[];
    edges: PrefillTypeOption[];
};
export declare function compileViewPrefill(document: ModelDocument, profile: Profile, viewTypeId: string, recipeId: string, supplied?: PrefillValues, selection?: PrefillTypeSelection): CompiledViewPrefill;
