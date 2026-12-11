import { DomainError, type ModelDocument, type Profile } from "../contracts.js";
import { allowsNodeType, getViewTypes } from "../projections.js";
import type { PrefillRecipe, PrefillValues } from "./contracts.js";
import { prefillAnchorOptions, prefillDefaults, viewPrefillRecipes } from "./engine.js";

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
  bindings: { parameterId: string; candidateIds: string[]; selectedIds: string[] }[];
  requiresChoice: boolean;
}
function selectedIds(document: ModelDocument, ids: readonly string[]): string[] {
  const selected = [...new Set(ids)].sort();
  if (!selected.length)
    throw new DomainError("PREFILL_SELECTION", "Select at least one existing object.");
  if (selected.length > 500)
    throw new DomainError(
      "PREFILL_SELECTION_LIMIT",
      "Choose at most 500 starting objects for one bounded view query.",
    );
  const missing = selected.filter((id) => !Object.hasOwn(document.entities, id));
  if (missing.length)
    throw new DomainError(
      "PREFILL_SELECTION_STALE",
      `These selected objects are no longer available: ${missing.join(", ")}. Reload and select their current identities.`,
    );
  return selected;
}

/** Compatibility follows actual canonical types and the existing view representation allowlists. */
export function selectionViewTypes(
  document: ModelDocument,
  profile: Profile,
  ids: readonly string[],
): SelectionViewTypeOption[] {
  const seedIds = selectedIds(document, ids);
  return getViewTypes(profile).map((type) => {
    const incompatibleSeedIds = seedIds.filter(
      (id) => !allowsNodeType(profile, type.id, document.entities[id]!.type),
    );
    return {
      id: type.id,
      label: type.label,
      description: type.description,
      group: type.group,
      compatible: incompatibleSeedIds.length === 0,
      seedIds: [...seedIds],
      incompatibleSeedIds,
      ...(incompatibleSeedIds.length
        ? {
            reason: `${incompatibleSeedIds.length} selected object(s) have types this view cannot display.`,
          }
        : {}),
    };
  });
}

/** Bind only selected compatible objects. Ambiguous single anchors remain explicit choices. */
export function selectionRecipeBindings(
  document: ModelDocument,
  profile: Profile,
  viewTypeId: string,
  ids: readonly string[],
): SelectionRecipeBinding[] {
  const seedIds = selectedIds(document, ids),
    selected = new Set(seedIds);
  if (
    !selectionViewTypes(document, profile, seedIds).some(
      (type) => type.id === viewTypeId && type.compatible,
    )
  )
    return [];
  return viewPrefillRecipes(profile, viewTypeId).flatMap((recipe) => {
    const values = prefillDefaults(recipe),
      bindings: SelectionRecipeBinding["bindings"] = [];
    let compatible = true,
      requiresChoice = false;
    for (const parameter of recipe.parameters) {
      if (parameter.kind !== "node" && parameter.kind !== "nodes") continue;
      const candidateIds = prefillAnchorOptions(document, profile, viewTypeId, parameter)
        .map((option) => option.id)
        .filter((id) => selected.has(id))
        .sort();
      if (parameter.kind === "nodes") {
        if (candidateIds.length < parameter.min || candidateIds.length > parameter.max)
          compatible = false;
        values[parameter.id] = candidateIds;
        bindings.push({ parameterId: parameter.id, candidateIds, selectedIds: candidateIds });
      } else {
        if (!parameter.optional && !candidateIds.length) compatible = false;
        const selectedIds = candidateIds.length === 1 ? candidateIds : [];
        values[parameter.id] = selectedIds[0] ?? "";
        requiresChoice ||= candidateIds.length > 1;
        bindings.push({ parameterId: parameter.id, candidateIds, selectedIds });
      }
    }
    return compatible ? [{ recipe, values, bindings, requiresChoice }] : [];
  });
}

export function selectionQueryFailure(message: string):
  | {
      code: "PREFILL_DISCONNECTED" | "PREFILL_PATH_DEPTH" | "PREFILL_SEARCH_LIMIT";
      message: string;
    }
  | undefined {
  const match =
    /\[(PREFILL_DISCONNECTED|PREFILL_PATH_DEPTH|PREFILL_SEARCH_LIMIT)\]\s*([^\n]+)/.exec(message);
  return match
    ? {
        code: match[1] as "PREFILL_DISCONNECTED" | "PREFILL_PATH_DEPTH" | "PREFILL_SEARCH_LIMIT",
        message: match[2]!,
      }
    : undefined;
}
