import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import {
  type GraphQueryRequest,
  type GraphQuerySelection,
  graphQueryLimits,
} from "../graph-query.js";
import { allowsEdgeType, allowsNodeType, viewTypeFor } from "../projections.js";
import { type CompiledViewPrefill, compileViewPrefill } from "../view-prefill/index.js";
import { type PrefillSelection, prefillIncludeOperations } from "./view-prefill-state.js";

export interface ViewExpansionDraft {
  seedIds: string[];
  edgeTypeIds: string[];
  mode: "neighbors" | "selection" | "paths";
  incomingDepth: number;
  outgoingDepth: number;
  maxPathDepth: number;
  edgeMode: "traversed" | "all";
  maxNodes: number;
  maxEdges: number;
  custom: boolean;
  expression: string;
  previousExpression?: string;
}

const unique = (ids: readonly string[]) => [...new Set(ids)].sort();

export function viewExpansionDraft(
  seedIds: readonly string[],
  edgeTypeIds: readonly string[],
): ViewExpansionDraft {
  return {
    seedIds: unique(seedIds),
    edgeTypeIds: unique(edgeTypeIds),
    mode: "neighbors",
    incomingDepth: 1,
    outgoingDepth: 1,
    maxPathDepth: 6,
    edgeMode: "traversed",
    maxNodes: 100,
    maxEdges: 200,
    custom: false,
    expression: "",
  };
}

function destination(snapshot: ModelSnapshot, profile: Profile, viewId: string): string {
  const view = Object.hasOwn(snapshot.document.views, viewId)
    ? snapshot.document.views[viewId]
    : undefined;
  if (!view)
    throw new Error(
      "The destination view is no longer available. Open a saved view and try again.",
    );
  const viewTypeId = view.viewTypeId ?? "general";
  if (!viewTypeFor(profile, viewTypeId))
    throw new Error("This view type is no longer available. Reload the model and try again.");
  return viewTypeId;
}

function resultLimits(draft: ViewExpansionDraft): void {
  if (!Number.isInteger(draft.maxNodes) || draft.maxNodes < 1 || draft.maxNodes > 500)
    throw new Error("Maximum nodes: enter a whole number from 1 to 500.");
  if (!Number.isInteger(draft.maxEdges) || draft.maxEdges < 0 || draft.maxEdges > 1000)
    throw new Error("Maximum relationships: enter a whole number from 0 to 1000.");
}

function selectedIds(
  snapshot: ModelSnapshot,
  profile: Profile,
  viewTypeId: string,
  draft: ViewExpansionDraft,
): string[] {
  if (!Array.isArray(draft.seedIds) || draft.seedIds.some((id) => typeof id !== "string"))
    throw new Error("Starting nodes: choose existing model nodes.");
  const ids = unique(draft.seedIds);
  if (ids.length > 500) throw new Error("Starting nodes: choose at most 500 existing nodes.");
  for (const id of ids) {
    const node = Object.hasOwn(snapshot.document.entities, id)
      ? snapshot.document.entities[id]
      : undefined;
    if (!node || !allowsNodeType(profile, viewTypeId, node.type))
      throw new Error(
        "A starting node is missing or incompatible with this view. Review the starting selection.",
      );
  }
  return ids;
}

function compiledBuilder(
  snapshot: ModelSnapshot,
  profile: Profile,
  viewId: string,
  draft: ViewExpansionDraft,
): CompiledViewPrefill {
  const viewTypeId = destination(snapshot, profile, viewId);
  resultLimits(draft);
  const seeds = selectedIds(snapshot, profile, viewTypeId, draft);
  if (!seeds.length)
    throw new Error("Choose at least one starting node, or enter a custom jq query.");
  if (!["neighbors", "selection", "paths"].includes(draft.mode))
    throw new Error("Choose an available expansion mode.");
  if (!Array.isArray(draft.edgeTypeIds) || draft.edgeTypeIds.some((id) => typeof id !== "string"))
    throw new Error("Choose available relationship types.");
  const selectionOnly = draft.mode === "selection";
  const edgeTypes = selectionOnly ? [] : unique(draft.edgeTypeIds);
  const limits = { maxNodes: draft.maxNodes, maxEdges: draft.maxEdges };
  const values =
    draft.mode === "paths"
      ? { ...limits, seeds, maxPathDepth: draft.maxPathDepth, edgeMode: draft.edgeMode }
      : {
          ...limits,
          seeds,
          incomingDepth: selectionOnly ? 0 : draft.incomingDepth,
          outgoingDepth: selectionOnly ? 0 : draft.outgoingDepth,
          edgeMode: selectionOnly ? "traversed" : draft.edgeMode,
        };
  return compileViewPrefill(
    snapshot.document,
    profile,
    viewTypeId,
    draft.mode === "paths" ? "any.connect-selected" : "any.expand-neighborhood",
    values,
    {
      nodeTypes: profile.nodeTypes
        .filter((type) => allowsNodeType(profile, viewTypeId, type.id))
        .map((type) => type.id),
      edgeTypes,
    },
  );
}

function boundRequest(
  expression: string,
  seeds: string[],
  draft: ViewExpansionDraft,
  parameters: GraphQueryRequest["parameters"] = {},
): GraphQueryRequest {
  if (typeof expression !== "string" || !expression.trim())
    throw new Error("Enter a jq expression.");
  // The runner supplies $params using JSON values. Model IDs are never inserted into executable text.
  const wrapped = `$params.selected as $selected\n| (\n${expression}\n)`;
  if (wrapped.length > graphQueryLimits.expressionCharacters)
    throw new Error(
      `The expansion query exceeds its ${graphQueryLimits.expressionCharacters}-character limit. Shorten the jq expression.`,
    );
  return {
    language: "jq",
    resultKind: "selection",
    expression: wrapped,
    parameters: {
      ...parameters,
      selected: seeds,
      maxNodes: draft.maxNodes,
      maxEdges: draft.maxEdges,
    },
  };
}

/** The query always reads the loaded model; the destination restricts its reviewed output. */
export function compileViewExpansion(
  snapshot: ModelSnapshot,
  profile: Profile,
  viewId: string,
  draft: ViewExpansionDraft,
): GraphQueryRequest {
  if (draft.custom) {
    const viewTypeId = destination(snapshot, profile, viewId);
    resultLimits(draft);
    return boundRequest(draft.expression, selectedIds(snapshot, profile, viewTypeId, draft), draft);
  }
  const compiled = compiledBuilder(snapshot, profile, viewId, draft);
  return boundRequest(
    compiled.request.expression,
    compiled.values.seeds as string[],
    draft,
    compiled.request.parameters,
  );
}

/** Compile before touching either draft, so invalid builder settings cannot discard raw work. */
export function expansionDraftToJq(
  snapshot: ModelSnapshot,
  profile: Profile,
  viewId: string,
  draft: ViewExpansionDraft,
): void {
  const compiled = compiledBuilder(snapshot, profile, viewId, draft);
  const parameters = { ...compiled.request.parameters };
  delete parameters.seeds;
  delete parameters.maxNodes;
  delete parameters.maxEdges;
  const expression =
    `# ${draft.mode === "selection" ? "Selected nodes only" : compiled.recipe.label}\n` +
    "# Input: the loaded model. Starting node IDs remain available as $selected.\n" +
    `(${JSON.stringify(parameters, null, 2)}\n+ {seeds: $selected, maxNodes: $params.maxNodes, maxEdges: $params.maxEdges}) as $params\n` +
    `| (\n${compiled.request.expression}\n)`;
  boundRequest(expression, compiled.values.seeds as string[], draft);
  const previous = draft.expression;
  if (previous && previous !== expression) draft.previousExpression = previous;
  draft.expression = expression;
  draft.custom = true;
}

/** Validate the current destination and count the entire reviewed selection, including endpoint context. */
export function checkedExpansionSelection(
  snapshot: ModelSnapshot,
  profile: Profile,
  viewId: string,
  draft: ViewExpansionDraft,
  result: GraphQuerySelection | undefined,
): PrefillSelection {
  const viewTypeId = destination(snapshot, profile, viewId);
  resultLimits(draft);
  selectedIds(snapshot, profile, viewTypeId, draft);
  if (
    !result ||
    ![result.nodeIds, result.edgeIds, result.contextNodeIds].every(
      (ids) => Array.isArray(ids) && ids.every((id) => typeof id === "string"),
    )
  )
    throw new Error(
      "This query must return exactly one {nodeIds, edgeIds} selection of existing objects.",
    );
  const nodeIds = unique([...result.nodeIds, ...result.contextNodeIds]),
    edgeIds = unique(result.edgeIds);
  const nodes = new Set(nodeIds);
  for (const id of nodeIds) {
    const node = Object.hasOwn(snapshot.document.entities, id)
      ? snapshot.document.entities[id]
      : undefined;
    if (!node || !allowsNodeType(profile, viewTypeId, node.type))
      throw new Error(
        "The query returned a node that is missing or incompatible with the current view type. Review the query and preview again.",
      );
  }
  for (const id of edgeIds) {
    const edge = Object.hasOwn(snapshot.document.relationships, id)
      ? snapshot.document.relationships[id]
      : undefined;
    if (!edge || !allowsEdgeType(profile, viewTypeId, edge.type))
      throw new Error(
        "The query returned a relationship that is missing or incompatible with the current view type. Review the query and preview again.",
      );
    if (!nodes.has(edge.sourceId) || !nodes.has(edge.targetId))
      throw new Error(
        "The query returned a relationship without both compatible endpoints. Preview again.",
      );
  }
  if (nodeIds.length > draft.maxNodes)
    throw new Error(
      `The expansion exceeds the node limit (${draft.maxNodes}), including existing view members and relationship endpoints. Narrow the query or raise the limit and preview again.`,
    );
  if (edgeIds.length > draft.maxEdges)
    throw new Error(
      `The expansion exceeds the relationship limit (${draft.maxEdges}), including existing view members. Narrow the query or raise the limit and preview again.`,
    );
  return { nodeIds, edgeIds };
}

/** Add only missing semantic references; existing occurrences retain geometry and membership support. */
export function expansionAdditions(
  snapshot: ModelSnapshot,
  viewId: string,
  selection: PrefillSelection,
): PrefillSelection & { operations: Operation[] } {
  const view = Object.hasOwn(snapshot.document.views, viewId)
    ? snapshot.document.views[viewId]
    : undefined;
  if (!view)
    throw new Error(
      "The destination view is no longer available. Open a saved view and try again.",
    );
  const existingNodes = new Set(Object.values(view.nodes).map((node) => node.entityId));
  const existingEdges = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
  const nodeIds = unique(selection.nodeIds).filter((id) => !existingNodes.has(id));
  const edgeIds = unique(selection.edgeIds).filter((id) => !existingEdges.has(id));
  const operations: Operation[] =
    !nodeIds.length && !edgeIds.length
      ? []
      : view.generation || view.sources?.length
        ? // includeObjects also promotes its existing endpoints to manual support. The membership
          // operation deliberately restores their original support while keeping the new edge.
          [
            {
              kind: "setViewMembership",
              viewId,
              decision: {
                ...(nodeIds.length ? { keepEntityIds: nodeIds } : {}),
                ...(edgeIds.length ? { keepRelationshipIds: edgeIds } : {}),
              },
            },
          ]
        : prefillIncludeOperations(viewId, { nodeIds, edgeIds });
  return { nodeIds, edgeIds, operations };
}
