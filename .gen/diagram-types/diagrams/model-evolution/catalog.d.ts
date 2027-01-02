import type { ModelChangeRecipe, ModelChangeRecipeDescriptor, RecipeContext } from "./contracts.js";
export declare const modelChangeRecipes: readonly ModelChangeRecipe[];
export declare function getModelChangeRecipe(id: string, version?: number): ModelChangeRecipe;
export declare function modelChangeCatalog(context: RecipeContext): ModelChangeRecipeDescriptor[];
