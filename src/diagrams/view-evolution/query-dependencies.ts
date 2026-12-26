import type { DiagramView, ViewSource } from "../contracts.js";
import { viewPrefillQuery } from "../view-prefill/query.js";
import { sourceRecipeStatus } from "./state.js";

/** Recognize the exact bounded, clock-independent executable template, not a user-supplied provenance claim. */
function fixedRecipeProgram(source: ViewSource): boolean {
  if (!source.expression || sourceRecipeStatus(source) !== "attached") return false;
  const suffix = ` as $params\n| (\n${viewPrefillQuery}\n)`;
  if (!source.expression.startsWith("# ") || !source.expression.endsWith(suffix)) return false;
  const line = source.expression.indexOf("\n");
  if (line < 0) return false;
  try {
    const parameters: unknown = JSON.parse(source.expression.slice(line + 1, -suffix.length));
    return (
      !!parameters &&
      typeof parameters === "object" &&
      !Array.isArray(parameters) &&
      Reflect.get(parameters, "recipe") === source.recipe!.id &&
      Reflect.get(parameters, "version") === source.recipe!.version
    );
  } catch {
    return false;
  }
}

/** An arbitrary jq program can inspect revision and clock indirectly; no dependency is guessed from text. */
export function hasOpaqueViewQuery(view: DiagramView): boolean {
  return (
    view.sources?.some(
      (source) =>
        source.enabled !== false &&
        ((!!source.expression && !fixedRecipeProgram(source)) ||
          [...(source.nodeFilters ?? []), ...(source.edgeFilters ?? [])].some(
            (filter) => filter.field === "expression",
          )),
    ) ?? false
  );
}
