import type { PrefillRecipe } from "./contracts.js";
import { limits } from "./parameters.js";

export const typeInventory: PrefillRecipe = {
  id: "generic.type-inventory",
  version: 1,
  systemId: "any",
  label: "All existing objects of selected types",
  description:
    "Fill a typed view with existing objects of the chosen compatible types and optional existing relationships between them. No anchor is required.",
  inventory: true,
  parameters: limits.filter((parameter) => parameter.id !== "edgeMode"),
  stages: [],
  documentation: [],
};
