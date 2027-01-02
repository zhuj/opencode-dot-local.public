import type { ModelSnapshot, Operation, Profile, ViewSource } from "../contracts.js";
import type { GraphQuerySelection } from "../graph-query.js";
import { allowsEdgeType, allowsNodeType } from "../projections.js";
import { evolutionDigest, sourceRecipeStatus } from "../view-evolution/state.js";
import { viewSourcesSchema } from "../view-filters.js";
import type {
  CompiledViewPrefill,
  PrefillRecipe,
  PrefillTypeSelection,
  PrefillValues,
} from "../view-prefill/contracts.js";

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
export function requiredSelectionPrefillSeeds(
  recipeId: string,
  selectionSeeds?: readonly string[],
): string[] {
  return recipeId === "any.expand-neighborhood" || recipeId === "any.connect-selected"
    ? [...new Set(selectionSeeds ?? [])].sort()
    : [];
}

/** Reused settings add their roots to the current selection; they never replace it. */
export function bindSelectionPrefillSeeds(
  recipeId: string,
  values: PrefillValues,
  selectionSeeds?: readonly string[],
): PrefillValues {
  const required = requiredSelectionPrefillSeeds(recipeId, selectionSeeds);
  if (!required.length) return values;
  // Keep malformed stored values visible to validation instead of silently repairing them.
  if (values.seeds !== undefined && !Array.isArray(values.seeds)) return values;
  return { ...values, seeds: [...new Set([...required, ...(values.seeds ?? [])])].sort() };
}

/** Recheck the invariant before preview and before applying its reviewed result. */
export function assertSelectionPrefillSeeds(
  recipeId: string,
  values: PrefillValues,
  selectionSeeds?: readonly string[],
  result?: PrefillSelection,
): void {
  const required = requiredSelectionPrefillSeeds(recipeId, selectionSeeds);
  if (!required.length) return;
  const seeds = new Set(Array.isArray(values.seeds) ? values.seeds : []);
  if (required.some((id) => !seeds.has(id)))
    throw new Error(
      "This query must include every originally selected object. Reopen the dialog and preview again.",
    );
  if (result) {
    const included = new Set(result.nodeIds);
    if (required.some((id) => !included.has(id)))
      throw new Error(
        "The query result is missing an originally selected object. Nothing can be added. Preview again.",
      );
  }
}

export interface PrefillLimitFeedback {
  message: string;
  retry?: { parameterId: string; maximum: number; label: string };
}

/** Translate only the generated query's known limits; other diagnostics stay intact. */
export function prefillLimitFeedback(
  message: string,
  recipe: PrefillRecipe | undefined,
): PrefillLimitFeedback | undefined {
  const match = /\bPrefill (traversal )?(node|relationship) limit \((\d+)\) exceeded(?:\.|$)/.exec(
    message,
  );
  if (!match) return;
  const traversal = !!match[1],
    kind = match[2],
    bound = Number(match[3]);
  if (!Number.isSafeInteger(bound)) return;
  const noun = kind === "node" ? "nodes" : "relationships";
  if (traversal)
    return {
      message: `The query reached its traversal limit of ${bound} ${noun} before it could finish. Nothing has been added. Narrow the query using its parameters or included types, then preview again.`,
    };
  const parameterId = kind === "node" ? "maxNodes" : "maxEdges";
  const parameter = recipe?.parameters.find(
    (parameter) => parameter.id === parameterId && parameter.kind === "integer",
  );
  const maximum = parameter?.kind === "integer" ? parameter.max : undefined;
  const canRaise = maximum !== undefined && Number.isSafeInteger(maximum) && maximum > bound;
  return {
    message:
      `The query matches more ${noun} than the current ${kind} limit of ${bound}. Nothing has been added. ` +
      (canRaise
        ? "Narrow the query, or raise the limit and preview again."
        : "Narrow the query using its parameters or included types, then preview again."),
    ...(canRaise
      ? {
          retry: {
            parameterId,
            maximum,
            label: `Raise ${kind} limit to ${maximum} and preview again`,
          },
        }
      : {}),
  };
}

/** A preview is a proposal for one observed model version, never authority to edit its objects. */
export function checkedPrefillSelection(
  snapshot: ModelSnapshot,
  profile: Profile,
  viewTypeId: string,
  compiled: CompiledViewPrefill,
  result: GraphQuerySelection | undefined,
): PrefillSelection {
  if (!result) throw new Error("This query did not return a selection of existing objects.");
  const nodeIds = [...new Set([...result.nodeIds, ...result.contextNodeIds])];
  const edgeIds = [...new Set(result.edgeIds)];
  const nodes = new Set(nodeIds);
  for (const id of nodeIds) {
    const node = snapshot.document.entities[id];
    if (
      !node ||
      !compiled.nodeTypes.includes(node.type) ||
      !allowsNodeType(profile, viewTypeId, node.type)
    )
      throw new Error("The query returned a node outside the selected view types. Preview again.");
  }
  for (const id of edgeIds) {
    const edge = snapshot.document.relationships[id];
    if (
      !edge ||
      !compiled.edgeTypes.includes(edge.type) ||
      !allowsEdgeType(profile, viewTypeId, edge.type) ||
      !nodes.has(edge.sourceId) ||
      !nodes.has(edge.targetId)
    )
      throw new Error(
        "The query returned a relationship without compatible selected endpoints. Preview again.",
      );
  }
  return { nodeIds, edgeIds };
}

export function assertPrefillPreviewCurrent(
  base: ModelSnapshot,
  current: ModelSnapshot | undefined,
): void {
  // Optimistic edits retain the confirmed checksum until their receipt. Compare
  // their document too, while accepting an equivalent freshly cloned snapshot.
  if (
    !current ||
    current.document.id !== base.document.id ||
    current.checksum !== base.checksum ||
    (current.document !== base.document &&
      JSON.stringify(current.document) !== JSON.stringify(base.document))
  )
    throw new Error(
      "The model changed after this preview. Preview again to review the current objects.",
    );
}

/** Explicitly false prevents includeObjects from discovering extra links behind the preview. */
export function prefillIncludeOperations(viewId: string, selection: PrefillSelection): Operation[] {
  const entries = [
    ...selection.nodeIds.map((id) => ({ id, kind: "node" as const })),
    ...selection.edgeIds.map((id) => ({ id, kind: "edge" as const })),
  ];
  const operations: Operation[] = [];
  for (let offset = 0; offset < entries.length; offset += 256) {
    const chunk = entries.slice(offset, offset + 256);
    const entityIds = chunk.filter((entry) => entry.kind === "node").map((entry) => entry.id);
    const relationshipIds = chunk.filter((entry) => entry.kind === "edge").map((entry) => entry.id);
    operations.push({
      kind: "includeObjects",
      viewId,
      includeRelations: false,
      ...(entityIds.length ? { entityIds } : {}),
      ...(relationshipIds.length ? { relationshipIds } : {}),
    });
  }
  return operations;
}

/** A standalone expression can be pasted into the existing source/query editor and replayed. */
export function standalonePrefillQuery(compiled: CompiledViewPrefill): string {
  return (
    `# ${compiled.recipe.label} · recipe ${compiled.recipe.id} v${compiled.recipe.version}\n` +
    (compiled.requiresModelScope
      ? "# Input scope: General / whole loaded model. Output remains restricted to the selected view types.\n"
      : "") +
    `${JSON.stringify(compiled.request.parameters ?? {}, null, 2)} as $params\n| (\n${compiled.request.expression}\n)`
  );
}

export function prefillSourceOperation(
  snapshot: ModelSnapshot,
  viewId: string,
  viewTypeId: string,
  compiled: CompiledViewPrefill,
  sourceId: string,
): Operation | undefined {
  const expression = standalonePrefillQuery(compiled);
  // Coverage predicates need the full observed graph even when the destination
  // hides the records that prove a link exists. Output types remain in $params.
  const sourceViewTypeId = compiled.requiresModelScope ? "general" : viewTypeId;
  const previous = snapshot.document.views[viewId]?.sources ?? [];
  if (
    previous.some(
      (source) =>
        source.enabled !== false &&
        source.viewTypeId === sourceViewTypeId &&
        source.expression === expression &&
        sourceRecipeStatus(source) === "attached",
    )
  )
    return;
  const existing = previous.find((source) => source.id === sourceId);
  const source: ViewSource = {
    ...existing,
    id: sourceId,
    name: compiled.recipe.label.slice(0, 120),
    viewTypeId: sourceViewTypeId,
    expression,
    recipe: {
      id: compiled.recipe.id,
      version: compiled.recipe.version,
      parameters: { ...compiled.values },
      nodeTypeIds: [...compiled.nodeTypes],
      edgeTypeIds: [...compiled.edgeTypes],
      queryDigest: evolutionDigest(expression),
    },
  };
  const sources = viewSourcesSchema.parse(
    existing
      ? previous.map((value) => (value.id === sourceId ? source : value))
      : [...previous, source],
  );
  return { kind: "setViewSources", viewId, sources };
}

/** Structured provenance is reusable only while the executable expression still matches it. */
export function sourcePrefillDraft(source: ViewSource): PrefillDraft | undefined {
  if (!source.recipe || sourceRecipeStatus(source) !== "attached") return;
  return readPrefillDraft({
    recipeId: source.recipe.id,
    version: source.recipe.version,
    values: Object.fromEntries(
      Object.entries(source.recipe.parameters).filter(([, value]) => value !== null),
    ),
    nodeTypes: source.recipe.nodeTypeIds,
    edgeTypes: source.recipe.edgeTypeIds,
  });
}

export function prefillDraft(compiled: CompiledViewPrefill): PrefillDraft {
  return {
    recipeId: compiled.recipe.id,
    version: compiled.recipe.version,
    values: { ...compiled.values },
    nodeTypes: [...compiled.nodeTypes],
    edgeTypes: [...compiled.edgeTypes],
  };
}

export function readPrefillDraft(raw: unknown): PrefillDraft | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const value = raw as Partial<PrefillDraft>;
  if (
    typeof value.recipeId !== "string" ||
    value.recipeId.length > 96 ||
    !Number.isInteger(value.version) ||
    !value.values ||
    typeof value.values !== "object" ||
    Array.isArray(value.values) ||
    Object.keys(value.values).length > 64 ||
    Object.values(value.values).some((item) =>
      Array.isArray(item)
        ? item.length > 500 || item.some((id) => typeof id !== "string" || id.length > 512)
        : !["string", "number", "boolean"].includes(typeof item),
    ) ||
    !Array.isArray(value.nodeTypes) ||
    value.nodeTypes.length > 2000 ||
    value.nodeTypes.some((id) => typeof id !== "string") ||
    !Array.isArray(value.edgeTypes) ||
    value.edgeTypes.length > 2000 ||
    value.edgeTypes.some((id) => typeof id !== "string")
  )
    return;
  return structuredClone(value) as PrefillDraft;
}

export function draftTypeSelection(draft: PrefillDraft): PrefillTypeSelection {
  return { nodeTypes: draft.nodeTypes, edgeTypes: draft.edgeTypes };
}
