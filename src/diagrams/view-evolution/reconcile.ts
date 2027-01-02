import {
  type DiagramView,
  DomainError,
  type ModelDocument,
  type Profile,
  type ViewSourceRetention,
  type ViewSourceSelection,
} from "../contracts.js";
import { placeNodes } from "../projections.js";
import type { OccurrenceSupport, ViewSourceResult } from "./contracts.js";
import { ensureViewGeneration, evolutionDigest, syncViewSupport } from "./state.js";

const emptySupport = (): OccurrenceSupport => ({
  manual: false,
  sourceIds: [],
  requiredByManualEdgeIds: [],
});
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const allocate = (taken: Set<string>, preferred: string, kind: string): string => {
  let id = preferred;
  for (let index = 1; taken.has(id); index++) id = `${kind}-source-${index}`;
  taken.add(id);
  return id;
};

/** Complete selections only. Source, manual, and endpoint reasons remain independently represented. */
export function reconcileGeneratedView(
  document: ModelDocument,
  profile: Profile,
  original: DiagramView,
  selection: ViewSourceSelection,
  retained?: ViewSourceRetention,
): { view: DiagramView; changed: boolean } {
  const wantedNodes = new Set(selection.entityIds),
    wantedEdges = new Set(selection.relationshipIds);
  for (const id of wantedNodes)
    if (!Object.hasOwn(document.entities, id))
      throw new DomainError(
        "QUERY_SELECTION_INVALID",
        `A source selected unavailable node ${id}.`,
        [],
        422,
      );
  for (const id of wantedEdges) {
    const edge = document.relationships[id];
    if (!edge || !wantedNodes.has(edge.sourceId) || !wantedNodes.has(edge.targetId))
      throw new DomainError(
        "QUERY_SELECTION_INVALID",
        "A source selected an unavailable relationship or omitted its endpoints.",
        [],
        422,
      );
  }
  const view = structuredClone(original),
    state = ensureViewGeneration(view);
  syncViewSupport(view, retained);
  const priorNodes = structuredClone(state.support.nodes),
    priorEdges = structuredClone(state.support.edges);
  const excludedNodes = new Set(state.overrides.excludedEntityIds),
    excludedEdges = new Set(state.overrides.excludedRelationshipIds);
  for (const id of excludedNodes) wantedNodes.delete(id);
  for (const id of [...wantedEdges]) {
    const edge = document.relationships[id]!;
    if (excludedEdges.has(id) || !wantedNodes.has(edge.sourceId) || !wantedNodes.has(edge.targetId))
      wantedEdges.delete(id);
  }
  const results: ViewSourceResult[] = selection.sourceResults ?? [
    {
      sourceId: view.sources?.[0]?.id ?? "legacy-union",
      entityIds: [...selection.entityIds],
      relationshipIds: [...selection.relationshipIds],
    },
  ];
  state.lastResult = results
    .map((result) => ({
      ...result,
      entityIds: [...new Set(result.entityIds)].sort(),
      relationshipIds: [...new Set(result.relationshipIds)].sort(),
      ...(result.contextEntityIds
        ? { contextEntityIds: [...new Set(result.contextEntityIds)].sort() }
        : {}),
    }))
    .sort((a, b) => compare(a.sourceId, b.sourceId));
  const nodeSources = new Map<string, string[]>(),
    edgeSources = new Map<string, string[]>();
  for (const result of state.lastResult) {
    for (const id of result.entityIds)
      if (wantedNodes.has(id))
        nodeSources.set(id, [...(nodeSources.get(id) ?? []), result.sourceId]);
    for (const id of result.relationshipIds)
      if (wantedEdges.has(id))
        edgeSources.set(id, [...(edgeSources.get(id) ?? []), result.sourceId]);
  }
  for (const id of Object.keys(view.nodes)) state.support.nodes[id]!.sourceIds = [];
  for (const id of Object.keys(view.edges)) state.support.edges[id]!.sourceIds = [];

  const retireEdge = (id: string, reason: "unmatched" | "excluded") => {
    const edge = view.edges[id];
    if (!edge) return;
    const relationship = document.relationships[edge.relationshipId];
    if (relationship)
      state.retired.edges = [
        ...state.retired.edges.filter((value) => value.occurrence.id !== id),
        { occurrence: structuredClone(edge), type: relationship.type, reason },
      ].slice(-256);
    delete view.edges[id];
    delete state.support.edges[id];
  };
  for (const edge of Object.values(view.edges)) {
    const excluded =
      excludedEdges.has(edge.relationshipId) ||
      [edge.sourceOccurrenceId, edge.targetOccurrenceId].some((id) =>
        excludedNodes.has(view.nodes[id]?.entityId ?? ""),
      );
    if (
      excluded ||
      (!state.support.edges[edge.id]!.manual && !wantedEdges.has(edge.relationshipId))
    )
      retireEdge(edge.id, excluded ? "excluded" : "unmatched");
  }
  syncViewSupport(view, retained);
  const byEntity = new Map<string, string>();
  // A previously designated occurrence remains designated; additional manual copies remain independent.
  for (const node of Object.values(view.nodes).sort(
    (a, b) =>
      Number(!!priorNodes[b.id]?.sourceIds.length) - Number(!!priorNodes[a.id]?.sourceIds.length) ||
      Number(!!priorNodes[b.id]?.manual) - Number(!!priorNodes[a.id]?.manual) ||
      compare(a.id, b.id),
  ))
    if (!byEntity.has(node.entityId)) byEntity.set(node.entityId, node.id);
  const protectedNodes = new Set(retained?.protectedNodeIds ?? []);
  for (const id of retained?.manualNodeIds ?? [])
    if (state.support.nodes[id] && !state.support.nodes[id]!.requiredByManualEdgeIds.length)
      state.support.nodes[id]!.manual = true; // Legacy retention has no per-edge ownership evidence.
  for (const node of Object.values(view.nodes)) {
    const value = state.support.nodes[node.id]!;
    if (wantedNodes.has(node.entityId) && byEntity.get(node.entityId) === node.id)
      value.sourceIds = nodeSources.get(node.entityId) ?? [];
    const excluded = excludedNodes.has(node.entityId);
    if (
      !excluded &&
      (value.manual ||
        value.sourceIds.length ||
        value.requiredByManualEdgeIds.length ||
        protectedNodes.has(node.id))
    )
      continue;
    if (
      Object.values(view.edges).some(
        (edge) => edge.sourceOccurrenceId === node.id || edge.targetOccurrenceId === node.id,
      )
    )
      continue;
    const entity = document.entities[node.entityId];
    if (entity)
      state.retired.nodes = [
        ...state.retired.nodes.filter((value) => value.occurrence.id !== node.id),
        {
          occurrence: structuredClone(node),
          ...(view.nodeHints?.[node.id] ? { hint: structuredClone(view.nodeHints[node.id]) } : {}),
          type: entity.type,
          reason: excluded ? ("excluded" as const) : ("unmatched" as const),
        },
      ].slice(-128);
    delete view.nodes[node.id];
    delete state.support.nodes[node.id];
    if (view.nodeHints) delete view.nodeHints[node.id];
    if (byEntity.get(node.entityId) === node.id) byEntity.delete(node.entityId);
  }
  const taken = new Set([
    ...Object.keys(view.nodes),
    ...Object.keys(view.edges),
    ...(retained?.occurrenceIds ?? []),
  ]);
  for (const entityId of [...wantedNodes].sort()) {
    if (byEntity.has(entityId)) continue;
    const entity = document.entities[entityId]!;
    const previous = [...state.retired.nodes]
      .reverse()
      .find(
        (value) =>
          value.occurrence.entityId === entityId &&
          value.type === entity.type &&
          !taken.has(value.occurrence.id),
      );
    const id = allocate(taken, previous?.occurrence.id ?? entityId, "node");
    const bounds =
      previous?.occurrence ??
      placeNodes([entity], profile, [...Object.values(view.nodes), ...(retained?.bounds ?? [])])[
        entityId
      ]!;
    view.nodes[id] = { ...bounds, id, entityId };
    if (previous?.hint) (view.nodeHints ??= {})[id] = structuredClone(previous.hint);
    state.support.nodes[id] = { ...emptySupport(), sourceIds: nodeSources.get(entityId) ?? [] };
    state.retired.nodes = state.retired.nodes.filter((value) => value.occurrence.id !== id);
    byEntity.set(entityId, id);
  }
  const byRelationship = new Map<string, string>();
  for (const edge of Object.values(view.edges).sort(
    (a, b) =>
      Number(!!priorEdges[b.id]?.sourceIds.length) - Number(!!priorEdges[a.id]?.sourceIds.length) ||
      Number(!!priorEdges[b.id]?.manual) - Number(!!priorEdges[a.id]?.manual) ||
      compare(a.id, b.id),
  ))
    if (!byRelationship.has(edge.relationshipId)) byRelationship.set(edge.relationshipId, edge.id);
  for (const relationshipId of [...wantedEdges].sort()) {
    const relation = document.relationships[relationshipId]!;
    const present = byRelationship.get(relationshipId);
    if (present) {
      state.support.edges[present]!.sourceIds = edgeSources.get(relationshipId) ?? [];
      continue;
    }
    const sourceOccurrenceId = byEntity.get(relation.sourceId),
      targetOccurrenceId = byEntity.get(relation.targetId);
    if (!sourceOccurrenceId || !targetOccurrenceId)
      throw new DomainError(
        "VIEW_ENDPOINT_UNAVAILABLE",
        "A selected relationship has no usable endpoint occurrence.",
      );
    const previous = [...state.retired.edges]
      .reverse()
      .find(
        (value) =>
          value.occurrence.relationshipId === relationshipId &&
          value.type === relation.type &&
          !taken.has(value.occurrence.id),
      );
    const id = allocate(taken, previous?.occurrence.id ?? relationshipId, "edge");
    const geometry =
      previous &&
      previous.occurrence.sourceOccurrenceId === sourceOccurrenceId &&
      previous.occurrence.targetOccurrenceId === targetOccurrenceId
        ? previous.occurrence
        : {};
    view.edges[id] = { ...geometry, id, relationshipId, sourceOccurrenceId, targetOccurrenceId };
    state.support.edges[id] = {
      ...emptySupport(),
      sourceIds: edgeSources.get(relationshipId) ?? [],
    };
    state.retired.edges = state.retired.edges.filter((value) => value.occurrence.id !== id);
  }
  for (const edge of Object.values(view.edges)) {
    const relation = document.relationships[edge.relationshipId];
    if (!relation) continue;
    for (const [field, entityId] of [
      ["sourceOccurrenceId", relation.sourceId],
      ["targetOccurrenceId", relation.targetId],
    ] as const) {
      if (view.nodes[edge[field]]?.entityId === entityId) continue;
      const candidates = Object.values(view.nodes).filter((node) => node.entityId === entityId);
      if (
        candidates.length !== 1 ||
        edge.routeMode === "manual" ||
        (edge.routeMode !== "auto" && edge.routingPoints?.length)
      )
        throw new DomainError(
          "VIEW_ENDPOINT_CHOICE_REQUIRED",
          `Relationship ${edge.relationshipId} changed endpoint. Choose its occurrence mapping and review its protected route.`,
          [],
          409,
        );
      edge[field] = candidates[0]!.id;
      edge.routingPoints = [];
      edge.routeMode = "auto";
      edge.labelPlacement = null;
    }
  }
  if (view.nodeHints && !Object.keys(view.nodeHints).length) delete view.nodeHints;
  syncViewSupport(view, retained);
  const changed = evolutionDigest(view) !== evolutionDigest(original);
  return { view: changed ? view : original, changed };
}
