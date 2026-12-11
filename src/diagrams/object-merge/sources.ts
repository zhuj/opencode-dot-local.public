import type { DiagramView, ModelDocument, Profile, ViewSource } from "../contracts.js";
import {
  ensureViewGeneration,
  evolutionDigest,
  sourceRecipeStatus,
} from "../view-evolution/state.js";
import {
  type CompiledViewPrefill,
  compileViewPrefill,
  type PrefillValues,
  viewPrefillCatalog,
} from "../view-prefill/index.js";
import type {
  ObjectMergeChange,
  ObjectMergeConflict,
  ObjectMergeResolutions,
} from "./contracts.js";
import { compareIds, mergeConflictId } from "./values.js";

const standalone = (compiled: CompiledViewPrefill): string =>
  `# ${compiled.recipe.label} · recipe ${compiled.recipe.id} v${compiled.recipe.version}\n` +
  (compiled.requiresModelScope
    ? "# Input scope: General / whole loaded model. Output remains restricted to the selected view types.\n"
    : "") +
  `${JSON.stringify(compiled.request.parameters ?? {}, null, 2)} as $params\n| (\n${compiled.request.expression}\n)`;

function materializeSource(view: DiagramView, id: string): void {
  const state = ensureViewGeneration(view);
  for (const kind of ["nodes", "edges"] as const)
    for (const support of Object.values(state.support[kind])) {
      if (support.sourceIds.includes(id)) support.manual = true;
      support.sourceIds = support.sourceIds.filter((sourceId) => sourceId !== id);
    }
  state.lastResult = state.lastResult.filter((result) => result.sourceId !== id);
  view.sourceMembership = {
    nodeIds: Object.entries(state.support.nodes)
      .filter(([, support]) => support.sourceIds.length > 0)
      .map(([id]) => id)
      .sort(compareIds),
    edgeIds: Object.entries(state.support.edges)
      .filter(([, support]) => support.sourceIds.length > 0)
      .map(([id]) => id)
      .sort(compareIds),
  };
  delete state.fingerprints;
}

/** Recompile declared anchors. Arbitrary query text never undergoes string replacement. */
export function repairMergedSources(
  document: ModelDocument,
  profile: Profile,
  entityAliases: Record<string, string>,
  relationshipAliases: Record<string, string | null>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
  changes: ObjectMergeChange[],
): void {
  if (!Object.keys(entityAliases).length && !Object.keys(relationshipAliases).length) return;
  for (const view of Object.values(document.views)) {
    for (const location of ["sources", "templates"] as const) {
      const sources = location === "sources" ? view.sources : view.generation?.templates;
      if (!sources) continue;
      const repaired: ViewSource[] = [];
      for (const previous of sources) {
        const source = structuredClone(previous);
        let opaque = false,
          reason =
            "The query may address retired IDs. Review it explicitly; arbitrary query text is never rewritten.";
        for (const field of ["nodeFilters", "edgeFilters"] as const)
          for (const filter of source[field] ?? []) {
            const aliases = field === "nodeFilters" ? entityAliases : relationshipAliases;
            if (
              filter.field === "expression" ||
              (filter.field === "id" &&
                !["equals", "notEquals", "exists", "notExists"].includes(filter.operator))
            )
              opaque = true;
            if (
              filter.field === "id" &&
              typeof filter.value === "string" &&
              Object.hasOwn(aliases, filter.value)
            ) {
              const id = aliases[filter.value];
              if (id === null) opaque = true;
              else filter.value = id!;
            }
          }
        if (source.expression?.trim()) {
          const recipe =
            source.recipe && viewPrefillCatalog.find((recipe) => recipe.id === source.recipe!.id);
          if (
            source.recipe &&
            recipe &&
            sourceRecipeStatus(source) === "attached" &&
            recipe.version === source.recipe.version
          ) {
            const parameters = { ...source.recipe.parameters };
            let changed = false;
            for (const parameter of recipe.parameters)
              if (
                parameter.kind === "node" &&
                typeof parameters[parameter.id] === "string" &&
                Object.hasOwn(entityAliases, parameters[parameter.id] as string)
              ) {
                parameters[parameter.id] = entityAliases[parameters[parameter.id] as string]!;
                changed = true;
              }
            for (const parameter of recipe.parameters)
              if (parameter.kind === "nodes" && Array.isArray(parameters[parameter.id])) {
                const previous = parameters[parameter.id] as string[];
                const remapped = [...new Set(previous.map((id) => entityAliases[id] ?? id))].sort(
                  compareIds,
                );
                if (JSON.stringify(previous) !== JSON.stringify(remapped)) {
                  parameters[parameter.id] = remapped;
                  changed = true;
                }
              }
            if (changed)
              try {
                const compiled = compileViewPrefill(
                  document,
                  profile,
                  view.viewTypeId ?? "general",
                  recipe.id,
                  parameters as PrefillValues,
                  { nodeTypes: source.recipe.nodeTypeIds, edgeTypes: source.recipe.edgeTypeIds },
                );
                source.expression = standalone(compiled);
                source.viewTypeId = compiled.requiresModelScope
                  ? "general"
                  : (view.viewTypeId ?? "general");
                source.recipe = {
                  ...source.recipe,
                  parameters: { ...compiled.values },
                  queryDigest: evolutionDigest(source.expression),
                };
                changes.push({
                  kind: "source",
                  action: "rewire",
                  id: source.id,
                  viewId: view.id,
                  sourceId: source.id,
                  message: `Recompiled ${source.name ?? source.id} with the surviving anchor.`,
                });
              } catch (error) {
                opaque = true;
                reason = `The saved recipe cannot be recompiled for its surviving anchor: ${error instanceof Error ? error.message : String(error)}`;
              }
          } else {
            opaque = true;
            if (source.recipe)
              reason =
                "The saved recipe is detached or its version is unavailable. Review its executable query explicitly.";
          }
        }
        if (opaque) {
          const id = mergeConflictId("source", view.id, [location, source.id]);
          const resolution = resolutions[id];
          const resolved =
            resolution?.choice === "retain-source" ||
            resolution?.choice === "materialize-source" ||
            (resolution?.choice === "replace-expression" &&
              resolution.expression.trim().length > 0);
          conflicts.push({
            id,
            kind: "source",
            code: "OPAQUE_QUERY_REFERENCE",
            objectId: view.id,
            path: [location, source.id],
            viewId: view.id,
            sourceId: source.id,
            message: reason,
            values: [
              {
                memberId: source.id,
                label: source.name,
                present: true,
                value: source.expression ?? "",
              },
            ],
            allowedChoices: ["replace-expression", "retain-source", "materialize-source"],
            ...(resolution ? { resolution } : {}),
            resolved,
          });
          if (resolution?.choice === "materialize-source") {
            if (location === "sources") materializeSource(view, source.id);
            changes.push({
              kind: "source",
              action: "materialize",
              id: source.id,
              viewId: view.id,
              sourceId: source.id,
              message: `Removed ${source.name ?? source.id} as a generator and retained its current occurrences as manual members.`,
            });
            continue;
          }
          if (resolution?.choice === "replace-expression") {
            source.expression = resolution.expression;
            delete source.recipe;
          }
        }
        repaired.push(source);
      }
      if (location === "sources") view.sources = repaired;
      else view.generation!.templates = repaired;
    }
    if (view.generation) delete view.generation.fingerprints;
  }
}
