import { deploymentMove } from "../packs/archimate/model-changes/deployment-move.js";
import { processBranch } from "../packs/archimate/model-changes/process-branch.js";
import { serviceSplit } from "../packs/archimate/model-changes/service-split.js";
import { reassignWork } from "../packs/safe/model-changes/reassign-work.js";
import { replanWork } from "../packs/safe/model-changes/replan-work.js";
import { changeTeamArt } from "../packs/safe/model-changes/team-art.js";
import type { ModelChangeRecipe, ModelChangeRecipeDescriptor, RecipeContext } from "./contracts.js";
import { mergeObjects } from "./merge-objects.js";
import { fail, localType } from "./recipe-helpers.js";
import { reconnectRelationships } from "./reconnect.js";

export const modelChangeRecipes: readonly ModelChangeRecipe[] = Object.freeze([
  reassignWork,
  changeTeamArt,
  replanWork,
  processBranch,
  serviceSplit,
  deploymentMove,
  reconnectRelationships,
  mergeObjects,
]);
export function getModelChangeRecipe(id: string, version?: number): ModelChangeRecipe {
  const recipe = modelChangeRecipes.find((recipe) => recipe.id === id);
  if (!recipe || (version !== undefined && version !== recipe.version))
    fail(
      "The selected model-change recipe or version is unavailable. Reload the catalog.",
      "MODEL_CHANGE_RECIPE_UNAVAILABLE",
    );
  return recipe!;
}
export function modelChangeCatalog(context: RecipeContext): ModelChangeRecipeDescriptor[] {
  const locals = new Set(
    context.profile.nodeTypes.map((type) => localType(context.profile, type.id)),
  );
  return modelChangeRecipes
    .filter(
      (recipe) =>
        recipe.systemId === "common" ||
        (recipe.systemId === "safe" &&
          ["safe_assignment", "safe_team", "agileTeam", "art"].some((id) => locals.has(id))) ||
        (recipe.systemId === "archimate" &&
          context.profile.nodeTypes.some((type) =>
            (type.systemId ?? context.profile.id).startsWith("archimate"),
          )),
    )
    .map(({ build: _build, ...descriptor }) => structuredClone(descriptor));
}
