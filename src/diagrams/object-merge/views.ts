import type {
  EdgeGeometry,
  EdgeOccurrence,
  ModelDocument,
  NodeLayoutHint,
  NodeOccurrence,
} from "../contracts.js";
import type { OccurrenceSupport } from "../view-evolution/contracts.js";
import type { ObjectMergeConflict, ObjectMergePlan, ObjectMergeResolutions } from "./contracts.js";
import { compareIds, mergeConflictId, mergeValuesEqual } from "./values.js";

export function clearChangedRoute<T extends EdgeGeometry>(edge: T): T {
  const next = structuredClone(edge);
  delete next.routingPoints;
  delete next.labelPlacement;
  if (next.routeMode === "manual") next.routeMode = "auto";
  return next;
}
const unique = (ids: readonly string[]): string[] => [...new Set(ids)].sort(compareIds);
const unionSupport = (
  a: OccurrenceSupport | undefined,
  b: OccurrenceSupport,
): OccurrenceSupport => ({
  manual: !!a?.manual || b.manual,
  sourceIds: unique([...(a?.sourceIds ?? []), ...b.sourceIds]),
  requiredByManualEdgeIds: unique([
    ...(a?.requiredByManualEdgeIds ?? []),
    ...b.requiredByManualEdgeIds,
  ]),
});
const edgeKey = (edge: EdgeOccurrence): string =>
  JSON.stringify([edge.relationshipId, edge.sourceOccurrenceId, edge.targetOccurrenceId]);

/** Opposing durable inclusion/exclusion intentions must not acquire an arbitrary winner. */
export function resolveMergedMembershipIntent(
  before: ModelDocument,
  after: ModelDocument,
  entityAliases: Record<string, string>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
): void {
  const affected = new Set(Object.values(entityAliases));
  for (const view of Object.values(after.views)) {
    const state = view.generation,
      original = before.views[view.id];
    if (!state || !original?.generation) continue;
    for (const survivor of affected) {
      const excluded = original.generation.overrides.excludedEntityIds.filter(
        (id) => (entityAliases[id] ?? id) === survivor,
      );
      const included = unique(
        Object.values(original.nodes)
          .map((node) => node.entityId)
          .filter((id) => (entityAliases[id] ?? id) === survivor),
      );
      if (!excluded.length || !included.some((id) => !excluded.includes(id))) continue;
      const id = mergeConflictId("reference", view.id, ["membership", survivor]);
      const resolution = resolutions[id];
      conflicts.push({
        id,
        kind: "reference",
        code: "VIEW_MEMBERSHIP_INTENT",
        objectId: survivor,
        path: ["membership"],
        viewId: view.id,
        message: `The merged object is included through one member and durably excluded through another in ${view.name}. Retain its presence or apply the exclusion explicitly.`,
        values: [
          ...excluded.map((memberId) => ({ memberId, present: true, value: "excluded" })),
          ...included.map((memberId) => ({ memberId, present: true, value: "included" })),
        ],
        allowedChoices: ["retain", "drop"],
        ...(resolution ? { resolution } : {}),
        resolved: resolution?.choice === "retain" || resolution?.choice === "drop",
      });
      if (resolution?.choice === "retain")
        state.overrides.excludedEntityIds = state.overrides.excludedEntityIds.filter(
          (id) => id !== survivor,
        );
      if (resolution?.choice === "drop") {
        const nodes = new Set(
          Object.values(view.nodes)
            .filter((node) => node.entityId === survivor)
            .map((node) => node.id),
        );
        for (const edge of Object.values(view.edges))
          if (nodes.has(edge.sourceOccurrenceId) || nodes.has(edge.targetOccurrenceId)) {
            delete view.edges[edge.id];
            delete state.support.edges[edge.id];
            if (view.sourceMembership)
              view.sourceMembership.edgeIds = view.sourceMembership.edgeIds.filter(
                (id) => id !== edge.id,
              );
          }
        for (const nodeId of nodes) {
          const node = view.nodes[nodeId]!;
          state.retired.nodes = [
            ...state.retired.nodes.filter((item) => item.occurrence.id !== nodeId),
            {
              occurrence: node,
              type: after.entities[survivor]!.type,
              reason: "excluded" as const,
              ...(view.nodeHints?.[nodeId] ? { hint: view.nodeHints[nodeId] } : {}),
            },
          ].slice(-128);
          delete view.nodes[nodeId];
          delete state.support.nodes[nodeId];
          if (view.nodeHints) delete view.nodeHints[nodeId];
          if (view.sourceMembership)
            view.sourceMembership.nodeIds = view.sourceMembership.nodeIds.filter(
              (id) => id !== nodeId,
            );
        }
        for (const support of Object.values(state.support.nodes))
          support.requiredByManualEdgeIds = support.requiredByManualEdgeIds.filter(
            (id) => !!view.edges[id],
          );
      }
    }
  }
}

/** Repair all saved occurrences, including derived views, without evaluating any source query. */
export function repairMergedViews(
  before: ModelDocument,
  after: ModelDocument,
  entityAliases: Record<string, string>,
  relationshipAliases: Record<string, string | null>,
): ObjectMergePlan["occurrenceAliases"] {
  const result: ObjectMergePlan["occurrenceAliases"] = {};
  const affectedEntities = new Set([
    ...Object.keys(entityAliases),
    ...Object.values(entityAliases),
  ]);
  const mappedEntity = (id: string): string => entityAliases[id] ?? id;
  const mappedEdge = (id: string): string | null =>
    Object.hasOwn(relationshipAliases, id) ? relationshipAliases[id]! : id;
  for (const view of Object.values(after.views)) {
    const original = structuredClone(view);
    const nodeAliases: Record<string, string> = {},
      edgeAliases: Record<string, string | null> = {};
    const nodes: Record<string, NodeOccurrence> = {},
      hints: Record<string, NodeLayoutHint> = {};
    const groups = new Map<string, NodeOccurrence[]>();
    for (const occurrence of Object.values(original.nodes)) {
      const entityId = mappedEntity(occurrence.entityId);
      // Hidden source objects survive when they were not part of this merge.
      if (!after.entities[entityId] && before.entities[occurrence.entityId]) continue;
      const key =
        affectedEntities.has(occurrence.entityId) || affectedEntities.has(entityId)
          ? `entity:${entityId}`
          : `occurrence:${occurrence.id}`;
      const values = groups.get(key) ?? [];
      values.push(occurrence);
      groups.set(key, values);
    }
    for (const occurrences of groups.values()) {
      const entityId = mappedEntity(occurrences[0]!.entityId);
      occurrences.sort(
        (a, b) =>
          Number(b.entityId === entityId) - Number(a.entityId === entityId) ||
          compareIds(a.id, b.id),
      );
      const retained = occurrences[0]!;
      nodes[retained.id] = { ...retained, entityId };
      const hint =
        original.nodeHints?.[retained.id] ??
        occurrences.map((node) => original.nodeHints?.[node.id]).find(Boolean);
      if (hint) hints[retained.id] = structuredClone(hint);
      for (const occurrence of occurrences) nodeAliases[occurrence.id] = retained.id;
    }
    const edges: Record<string, EdgeOccurrence> = {};
    const edgeGroups = new Map<
      string,
      { old: EdgeOccurrence; next: EdgeOccurrence; changed: boolean }[]
    >();
    for (const occurrence of Object.values(original.edges)) {
      const relationshipId = mappedEdge(occurrence.relationshipId);
      const sourceOccurrenceId =
        nodeAliases[occurrence.sourceOccurrenceId] ?? occurrence.sourceOccurrenceId;
      const targetOccurrenceId =
        nodeAliases[occurrence.targetOccurrenceId] ?? occurrence.targetOccurrenceId;
      if (
        relationshipId === null ||
        !nodes[sourceOccurrenceId] ||
        !nodes[targetOccurrenceId] ||
        (!after.relationships[relationshipId] && before.relationships[occurrence.relationshipId])
      ) {
        edgeAliases[occurrence.id] = null;
        continue;
      }
      const relation = after.relationships[relationshipId];
      let source = sourceOccurrenceId,
        target = targetOccurrenceId;
      if (relation && nodes[source]?.entityId !== relation.sourceId)
        source =
          Object.values(nodes).find((node) => node.entityId === relation.sourceId)?.id ?? source;
      if (relation && nodes[target]?.entityId !== relation.targetId)
        target =
          Object.values(nodes).find((node) => node.entityId === relation.targetId)?.id ?? target;
      const oldRelation = before.relationships[occurrence.relationshipId];
      const changed =
        occurrence.relationshipId !== relationshipId ||
        source !== occurrence.sourceOccurrenceId ||
        target !== occurrence.targetOccurrenceId ||
        oldRelation?.sourceId !== relation?.sourceId ||
        oldRelation?.targetId !== relation?.targetId ||
        !mergeValuesEqual(original.nodes[occurrence.sourceOccurrenceId], nodes[source]) ||
        !mergeValuesEqual(original.nodes[occurrence.targetOccurrenceId], nodes[target]);
      const next = {
        ...(changed ? clearChangedRoute(occurrence) : occurrence),
        relationshipId,
        sourceOccurrenceId: source,
        targetOccurrenceId: target,
      };
      const key = edgeKey(next);
      const values = edgeGroups.get(key) ?? [];
      values.push({ old: occurrence, next, changed });
      edgeGroups.set(key, values);
    }
    for (const entries of edgeGroups.values()) {
      entries.sort(
        (a, b) =>
          Number(b.old.relationshipId === b.next.relationshipId) -
            Number(a.old.relationshipId === a.next.relationshipId) ||
          Number(a.changed) - Number(b.changed) ||
          compareIds(a.old.id, b.old.id),
      );
      if (!entries.some((entry) => entry.changed)) {
        for (const entry of entries) {
          edges[entry.next.id] = entry.next;
          edgeAliases[entry.old.id] = entry.next.id;
        }
      } else {
        const retained = entries[0]!.next;
        edges[retained.id] = retained;
        for (const entry of entries) edgeAliases[entry.old.id] = retained.id;
      }
    }
    const remapLabelHint = (hint: NodeLayoutHint | undefined): void => {
      if (!hint?.edgeOccurrenceId || !Object.hasOwn(edgeAliases, hint.edgeOccurrenceId)) return;
      const mapped = edgeAliases[hint.edgeOccurrenceId];
      if (mapped === null) delete hint.edgeOccurrenceId;
      else if (mapped) hint.edgeOccurrenceId = mapped;
    };
    for (const hint of Object.values(hints)) remapLabelHint(hint);
    view.nodes = nodes;
    view.edges = edges;
    if (original.nodeHints) view.nodeHints = hints;
    if (original.sourceMembership)
      view.sourceMembership = {
        nodeIds: unique(
          original.sourceMembership.nodeIds.flatMap((id) =>
            nodeAliases[id] ? [nodeAliases[id]!] : Object.hasOwn(original.nodes, id) ? [] : [id],
          ),
        ),
        edgeIds: unique(
          original.sourceMembership.edgeIds.flatMap((id) =>
            Object.hasOwn(edgeAliases, id)
              ? edgeAliases[id] === null
                ? []
                : [edgeAliases[id]!]
              : [id],
          ),
        ),
      };
    const state = view.generation;
    if (state) {
      state.overrides.excludedEntityIds = unique(
        state.overrides.excludedEntityIds.map(mappedEntity),
      );
      state.overrides.excludedRelationshipIds = unique(
        state.overrides.excludedRelationshipIds.flatMap((id) => {
          const mapped = mappedEdge(id);
          return mapped === null ? [] : [mapped];
        }),
      );
      for (const kind of ["nodes", "edges"] as const) {
        const merged: Record<string, OccurrenceSupport> = {};
        for (const [id, support] of Object.entries(state.support[kind])) {
          const mapped =
            kind === "nodes"
              ? (nodeAliases[id] ?? (Object.hasOwn(original.nodes, id) ? null : id))
              : Object.hasOwn(edgeAliases, id)
                ? edgeAliases[id]
                : id;
          if (mapped === null || mapped === undefined) continue;
          const next = {
            ...support,
            requiredByManualEdgeIds: unique(
              support.requiredByManualEdgeIds.flatMap((edgeId) =>
                Object.hasOwn(edgeAliases, edgeId)
                  ? edgeAliases[edgeId] === null
                    ? []
                    : [edgeAliases[edgeId]!]
                  : [edgeId],
              ),
            ),
          };
          merged[mapped] = unionSupport(merged[mapped], next);
        }
        state.support[kind] = merged;
      }
      state.lastResult = state.lastResult.map((entry) => ({
        ...entry,
        entityIds: unique(entry.entityIds.map(mappedEntity).filter((id) => !!after.entities[id])),
        relationshipIds: unique(
          entry.relationshipIds.flatMap((id) => {
            const mapped = mappedEdge(id);
            return mapped !== null && after.relationships[mapped] ? [mapped] : [];
          }),
        ),
        ...(entry.contextEntityIds
          ? {
              contextEntityIds: unique(
                entry.contextEntityIds.map(mappedEntity).filter((id) => !!after.entities[id]),
              ),
            }
          : {}),
      }));
      const retiredNodes = new Map<string, (typeof state.retired.nodes)[number]>();
      for (const retired of state.retired.nodes) {
        const entityId = mappedEntity(retired.occurrence.entityId);
        if (!after.entities[entityId] && before.entities[retired.occurrence.entityId]) continue;
        const occurrence = {
          ...retired.occurrence,
          id: nodeAliases[retired.occurrence.id] ?? retired.occurrence.id,
          entityId,
        };
        if (view.nodes[occurrence.id]) continue;
        const old = retiredNodes.get(occurrence.id);
        if (!old || retired.occurrence.entityId === entityId)
          retiredNodes.set(occurrence.id, { ...retired, occurrence });
      }
      state.retired.nodes = [...retiredNodes.values()];
      for (const retired of state.retired.nodes) remapLabelHint(retired.hint);
      state.retired.edges = state.retired.edges.flatMap((retired) => {
        const relationshipId = mappedEdge(retired.occurrence.relationshipId);
        if (
          relationshipId === null ||
          (!after.relationships[relationshipId] &&
            before.relationships[retired.occurrence.relationshipId])
        )
          return [];
        const id = edgeAliases[retired.occurrence.id] ?? retired.occurrence.id;
        if (view.edges[id]) return [];
        const sourceOccurrenceId =
          nodeAliases[retired.occurrence.sourceOccurrenceId] ??
          retired.occurrence.sourceOccurrenceId;
        const targetOccurrenceId =
          nodeAliases[retired.occurrence.targetOccurrenceId] ??
          retired.occurrence.targetOccurrenceId;
        const changed =
          relationshipId !== retired.occurrence.relationshipId ||
          sourceOccurrenceId !== retired.occurrence.sourceOccurrenceId ||
          targetOccurrenceId !== retired.occurrence.targetOccurrenceId;
        return [
          {
            ...retired,
            occurrence: {
              ...(changed ? clearChangedRoute(retired.occurrence) : retired.occurrence),
              id,
              relationshipId,
              sourceOccurrenceId,
              targetOccurrenceId,
            },
          },
        ];
      });
      if (!mergeValuesEqual(original, view)) delete state.fingerprints;
    }
    if (!mergeValuesEqual(original, view))
      result[view.id] = { nodes: nodeAliases, edges: edgeAliases };
  }
  if (after.allLayout) {
    const layout = structuredClone(after.allLayout);
    const nodes: typeof layout.nodes = {},
      hints: NonNullable<typeof layout.nodeHints> = {};
    const ids = Object.keys(layout.nodes).sort(
      (a, b) => Number(mappedEntity(a) !== a) - Number(mappedEntity(b) !== b) || compareIds(a, b),
    );
    for (const id of ids) {
      const mapped = mappedEntity(id);
      if (!after.entities[mapped] && before.entities[id]) continue;
      if (!nodes[mapped]) nodes[mapped] = layout.nodes[id]!;
    }
    for (const id of Object.keys(layout.nodeHints ?? {}).sort(
      (a, b) => Number(mappedEntity(a) !== a) - Number(mappedEntity(b) !== b) || compareIds(a, b),
    )) {
      const mapped = mappedEntity(id);
      if (nodes[mapped] && !hints[mapped]) hints[mapped] = layout.nodeHints![id]!;
    }
    for (const hint of Object.values(hints))
      if (hint.edgeOccurrenceId) {
        const mapped = mappedEdge(hint.edgeOccurrenceId);
        if (mapped === null) delete hint.edgeOccurrenceId;
        else hint.edgeOccurrenceId = mapped;
      }
    const edges: typeof layout.edges = {};
    for (const id of Object.keys(layout.edges).sort(
      (a, b) => Number(mappedEdge(a) !== a) - Number(mappedEdge(b) !== b) || compareIds(a, b),
    )) {
      const mapped = mappedEdge(id);
      if (
        mapped === null ||
        edges[mapped] ||
        (!after.relationships[mapped] && before.relationships[id])
      )
        continue;
      const old = before.relationships[id],
        next = after.relationships[mapped];
      const changed =
        mapped !== id || old?.sourceId !== next?.sourceId || old?.targetId !== next?.targetId;
      edges[mapped] = changed ? clearChangedRoute(layout.edges[id]!) : layout.edges[id]!;
    }
    after.allLayout = {
      ...layout,
      nodes,
      edges,
      ...(layout.nodeHints ? { nodeHints: hints } : {}),
    };
  }
  return result;
}
