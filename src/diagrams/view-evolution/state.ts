import {
  type DiagramView,
  DomainError,
  type ModelDocument,
  type ViewSource,
  type ViewSourceRetention,
} from "../contracts.js";
import { sha256Hex } from "../sha256.js";
import type {
  OccurrenceSupport,
  ViewGenerationState,
  ViewMembershipDecision,
  ViewUpdatePolicy,
} from "./contracts.js";

export function evolutionDigest(value: unknown): string {
  const stable = (item: unknown): unknown =>
    Array.isArray(item)
      ? item.map(stable)
      : item && typeof item === "object"
        ? Object.fromEntries(
            Object.entries(item)
              .filter(([, value]) => value !== undefined)
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([key, value]) => [key, stable(value)]),
          )
        : item;
  return sha256Hex(new TextEncoder().encode(JSON.stringify(stable(value))));
}
export const semanticFingerprint = (document: ModelDocument): string =>
  evolutionDigest({
    id: document.id,
    name: document.name,
    profile: document.profile,
    systems: document.systems,
    entities: document.entities,
    relationships: document.relationships,
    flexCardTypes: document.flexCardTypes,
    viewNames: Object.values(document.views)
      .map((view) => ({ id: view.id, name: view.name }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  });
export const generationFingerprint = (view: DiagramView): string =>
  evolutionDigest({
    viewTypeId: view.viewTypeId,
    sources: view.sources,
    overrides: view.generation?.overrides,
    policy: view.generation?.policy,
    paused: view.generation?.paused,
    placement: view.generation?.placement,
  });
export const membershipFingerprint = (view: DiagramView): string =>
  evolutionDigest({
    nodes: Object.values(view.nodes)
      .map((node) => ({ id: node.id, entityId: node.entityId }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    edges: Object.values(view.edges)
      .map((edge) => ({
        id: edge.id,
        relationshipId: edge.relationshipId,
        sourceOccurrenceId: edge.sourceOccurrenceId,
        targetOccurrenceId: edge.targetOccurrenceId,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    support: view.generation?.support,
  });

const support = (manual: boolean, sourceIds: string[] = []): OccurrenceSupport => ({
  manual,
  sourceIds,
  requiredByManualEdgeIds: [],
});
/** Read-only legacy interpretation; reading a view never performs migration or membership writes. */
export function resolveViewGeneration(view: DiagramView): ViewGenerationState {
  if (view.generation) return structuredClone(view.generation);
  const nodes = new Set(view.sourceMembership?.nodeIds ?? []),
    edges = new Set(view.sourceMembership?.edgeIds ?? []);
  const sources = view.sources?.map((source) => source.id) ?? [];
  return {
    version: 1,
    policy: view.sources?.length ? "legacy-on-open" : "manual",
    placement: "place-new",
    overrides: { excludedEntityIds: [], excludedRelationshipIds: [] },
    support: {
      nodes: Object.fromEntries(
        Object.keys(view.nodes).map((id) => [
          id,
          support(!nodes.has(id), nodes.has(id) ? sources : []),
        ]),
      ),
      edges: Object.fromEntries(
        Object.keys(view.edges).map((id) => [
          id,
          support(!edges.has(id), edges.has(id) ? sources : []),
        ]),
      ),
    },
    lastResult: [],
    retired: { nodes: [], edges: [] },
  };
}
export function ensureViewGeneration(view: DiagramView): ViewGenerationState {
  return (view.generation ??= resolveViewGeneration(view));
}
/** Preserve only explicitly unobserved claims; ordinary removed occurrences never keep orphan support. */
export function preserveRetainedSupport(
  view: DiagramView,
  original: DiagramView | undefined,
  retained?: ViewSourceRetention,
): void {
  if (!view.generation || !original?.generation || !retained?.occurrenceIds.length) return;
  const hidden = new Set(retained.occurrenceIds);
  for (const kind of ["nodes", "edges"] as const)
    for (const [id, value] of Object.entries(original.generation.support[kind]))
      if (hidden.has(id) && !Object.hasOwn(view[kind], id))
        view.generation.support[kind][id] = structuredClone(value);
  for (const id of Object.keys(view.nodes)) {
    const value = view.generation.support.nodes[id];
    if (!value) continue;
    const reasons =
      original.generation.support.nodes[id]?.requiredByManualEdgeIds.filter(
        (edgeId) => hidden.has(edgeId) && original.generation!.support.edges[edgeId]?.manual,
      ) ?? [];
    value.requiredByManualEdgeIds = [
      ...new Set([...value.requiredByManualEdgeIds, ...reasons]),
    ].sort();
  }
}
export function syncViewSupport(view: DiagramView, retained?: ViewSourceRetention): void {
  const state = view.generation;
  if (!state) return;
  const hidden = new Set(retained?.occurrenceIds ?? []),
    previousEdges = state.support.edges;
  const oldGeneratedNodes = new Set(view.sourceMembership?.nodeIds ?? []),
    oldGeneratedEdges = new Set(view.sourceMembership?.edgeIds ?? []);
  for (const [kind, members, generated] of [
    ["nodes", view.nodes, oldGeneratedNodes],
    ["edges", view.edges, oldGeneratedEdges],
  ] as const) {
    const previous = state.support[kind];
    state.support[kind] = Object.fromEntries(
      Object.keys(members)
        .sort()
        .map((id) => {
          const value = previous[id] ?? support(!generated.has(id));
          return [
            id,
            {
              ...value,
              sourceIds: [...new Set(value.sourceIds)].sort(),
              requiredByManualEdgeIds:
                kind === "nodes"
                  ? value.requiredByManualEdgeIds.filter(
                      (edgeId) => hidden.has(edgeId) && previousEdges[edgeId]?.manual,
                    )
                  : [],
            },
          ];
        })
        .concat(
          Object.entries(previous).filter(([id]) => hidden.has(id) && !Object.hasOwn(members, id)),
        ),
    );
  }
  for (const edge of Object.values(view.edges))
    if (state.support.edges[edge.id]?.manual) {
      for (const id of new Set([edge.sourceOccurrenceId, edge.targetOccurrenceId])) {
        const value = state.support.nodes[id];
        if (value) value.requiredByManualEdgeIds.push(edge.id);
      }
    }
  for (const [id, value] of Object.entries(state.support.nodes))
    if (!hidden.has(id)) value.requiredByManualEdgeIds.sort();
  const nodeIds = Object.keys(view.nodes)
    .filter((id) => !state.support.nodes[id]!.manual)
    .sort();
  const edgeIds = Object.keys(view.edges)
    .filter((id) => !state.support.edges[id]!.manual)
    .sort();
  if (nodeIds.length || edgeIds.length) view.sourceMembership = { nodeIds, edgeIds };
  else delete view.sourceMembership;
}
export function promoteGenerationMembers(
  view: DiagramView,
  entityIds: ReadonlySet<string>,
  relationshipIds: ReadonlySet<string>,
): void {
  if (!view.generation) return;
  syncViewSupport(view);
  for (const node of Object.values(view.nodes))
    if (entityIds.has(node.entityId)) view.generation.support.nodes[node.id]!.manual = true;
  for (const edge of Object.values(view.edges))
    if (relationshipIds.has(edge.relationshipId))
      view.generation.support.edges[edge.id]!.manual = true;
  view.generation.overrides.excludedEntityIds = view.generation.overrides.excludedEntityIds.filter(
    (id) => !entityIds.has(id),
  );
  view.generation.overrides.excludedRelationshipIds =
    view.generation.overrides.excludedRelationshipIds.filter((id) => !relationshipIds.has(id));
  syncViewSupport(view);
}
export function generationAllowsRefresh(view: DiagramView): boolean {
  return !view.generation?.paused && view.generation?.policy !== "manual";
}
export function setGenerationPolicy(
  view: DiagramView,
  options: {
    policy?: ViewUpdatePolicy;
    paused?: boolean;
    placement?: ViewGenerationState["placement"];
  },
): void {
  const state = ensureViewGeneration(view);
  if (options.policy !== undefined) state.policy = options.policy;
  if (options.paused !== undefined) state.paused = options.paused;
  if (options.placement !== undefined) state.placement = options.placement;
  syncViewSupport(view);
}
export function materializeView(view: DiagramView): void {
  const state = ensureViewGeneration(view);
  if (view.sources?.length) state.templates = structuredClone(view.sources);
  delete view.sources;
  state.policy = "manual";
  delete state.paused;
  state.lastResult = [];
  for (const values of [state.support.nodes, state.support.edges])
    for (const value of Object.values(values)) {
      value.manual = true;
      value.sourceIds = [];
    }
  syncViewSupport(view);
}
export function validateMembershipDecision(
  document: ModelDocument,
  view: DiagramView,
  decision: ViewMembershipDecision,
): void {
  for (const [field, objects] of [
    ["keepEntityIds", document.entities],
    ["excludeEntityIds", document.entities],
    ["keepRelationshipIds", document.relationships],
    ["excludeRelationshipIds", document.relationships],
  ] as const)
    for (const id of decision[field] ?? [])
      if (!Object.hasOwn(objects, id))
        throw new DomainError(
          "VIEW_MEMBER_UNAVAILABLE",
          `The selected object ${id} is unavailable. Recheck the view.`,
          [],
          409,
        );
  for (const [keep, exclude] of [
    [decision.keepEntityIds, decision.excludeEntityIds],
    [decision.keepRelationshipIds, decision.excludeRelationshipIds],
  ])
    if (keep?.some((id) => exclude?.includes(id)))
      throw new DomainError(
        "VIEW_OVERRIDE_CONFLICT",
        "An object cannot be kept and excluded in the same decision.",
      );
  const excludedNodes = new Set(decision.excludeEntityIds ?? []);
  const explicitlyExcludedEdges = new Set(decision.excludeRelationshipIds ?? []);
  const state = resolveViewGeneration(view);
  const incident = Object.values(view.edges).filter(
    (edge) =>
      state.support.edges[edge.id]?.manual &&
      !explicitlyExcludedEdges.has(edge.relationshipId) &&
      [edge.sourceOccurrenceId, edge.targetOccurrenceId].some((id) =>
        excludedNodes.has(view.nodes[id]?.entityId ?? ""),
      ),
  );
  if (incident.length && !decision.removeIncidentManualEdges)
    throw new DomainError(
      "VIEW_MANUAL_ENDPOINT",
      "Excluding these nodes also removes manual relationship placements. Review and allow those placement removals, or cancel.",
      incident.map((edge) => ({
        code: "VIEW_MANUAL_ENDPOINT",
        message: `Manual relationship placement ${edge.id} needs this endpoint.`,
        severity: "error",
        elementIds: [view.id, edge.id, edge.relationshipId],
      })),
      409,
    );
}
export function updateMembershipOverrides(
  view: DiagramView,
  decision: ViewMembershipDecision,
): void {
  const state = ensureViewGeneration(view);
  const update = (
    previous: string[],
    additions: readonly string[] = [],
    removals: readonly string[] = [],
  ) => [...new Set([...previous, ...additions])].filter((id) => !removals.includes(id)).sort();
  state.overrides.excludedEntityIds = update(
    state.overrides.excludedEntityIds,
    decision.excludeEntityIds,
    [...(decision.unexcludeEntityIds ?? []), ...(decision.keepEntityIds ?? [])],
  );
  state.overrides.excludedRelationshipIds = update(
    state.overrides.excludedRelationshipIds,
    decision.excludeRelationshipIds,
    [...(decision.unexcludeRelationshipIds ?? []), ...(decision.keepRelationshipIds ?? [])],
  );
}
/** Explicit deletion forgets placement/exclusion memory so a later textual-ID reuse is a new object. */
export function forgetDeletedViewObject(
  document: ModelDocument,
  kind: "node" | "edge",
  id: string,
): void {
  for (const view of Object.values(document.views)) {
    const state = view.generation;
    if (!state) continue;
    if (kind === "node") {
      state.overrides.excludedEntityIds = state.overrides.excludedEntityIds.filter(
        (value) => value !== id,
      );
      state.retired.nodes = state.retired.nodes.filter((value) => value.occurrence.entityId !== id);
    } else {
      state.overrides.excludedRelationshipIds = state.overrides.excludedRelationshipIds.filter(
        (value) => value !== id,
      );
      state.retired.edges = state.retired.edges.filter(
        (value) => value.occurrence.relationshipId !== id,
      );
    }
  }
}
export function sourceRecipeStatus(source: ViewSource): "none" | "attached" | "detached" {
  return !source.recipe
    ? "none"
    : source.recipe.queryDigest === evolutionDigest(source.expression ?? "")
      ? "attached"
      : "detached";
}
