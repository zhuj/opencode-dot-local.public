import type { DiagramView, ModelDocument, Profile } from "../contracts.js";
import { allowsEdgeType, allowsNodeType } from "../view-eligibility.js";
import type {
  OccurrenceSupport,
  ViewReconciliationCounts,
  ViewReconciliationDifference,
  ViewReconciliationReason,
} from "./contracts.js";
import { evolutionDigest, resolveViewGeneration, sourceRecipeStatus } from "./state.js";

export const emptyReconciliationCounts = (): ViewReconciliationCounts => ({
  addedNodes: 0,
  addedEdges: 0,
  removedNodes: 0,
  removedEdges: 0,
  retainedNodes: 0,
  retainedEdges: 0,
  intentChanges: 0,
  movedNodes: 0,
  changedRoutes: 0,
  totalDisplacement: 0,
  maxDisplacement: 0,
});
export function describeViewDifferences(
  document: ModelDocument,
  profile: Profile,
  before: DiagramView,
  after: DiagramView,
): {
  differences: ViewReconciliationDifference[];
  counts: ViewReconciliationCounts;
} {
  const differences: ViewReconciliationDifference[] = [],
    counts = emptyReconciliationCounts();
  const old = resolveViewGeneration(before),
    next = resolveViewGeneration(after);
  const viewTypeId = after.viewTypeId ?? "general";
  const allowsEntity = (id: string): boolean => {
    const entity = document.entities[id];
    return !!entity && allowsNodeType(profile, viewTypeId, entity.type);
  };
  // Keeping a relationship manually also includes both of its canonical endpoints.
  const canKeepObject = (kind: "node" | "edge", id: string): boolean => {
    if (kind === "node") return allowsEntity(id);
    const edge = document.relationships[id];
    return (
      !!edge &&
      allowsEdgeType(profile, viewTypeId, edge.type) &&
      allowsEntity(edge.sourceId) &&
      allowsEntity(edge.targetId)
    );
  };
  if (evolutionDigest(before.sources ?? []) !== evolutionDigest(after.sources ?? []))
    counts.intentChanges++;
  const reasonFor = (
    kind: "node" | "edge",
    objectId: string,
    support: OccurrenceSupport | undefined,
  ): ViewReconciliationReason[] => {
    const reasons: ViewReconciliationReason[] = [];
    if (support?.manual) reasons.push({ code: "manual", message: "Explicitly kept in this view." });
    if (support?.requiredByManualEdgeIds.length)
      reasons.push({
        code: "manual-edge-endpoint",
        message: "Required by a manual relationship placement.",
        relatedIds: support.requiredByManualEdgeIds,
      });
    for (const sourceId of support?.sourceIds ?? []) {
      const source =
        after.sources?.find((value) => value.id === sourceId) ??
        before.sources?.find((value) => value.id === sourceId);
      const context =
        kind === "node" &&
        next.lastResult
          .find((value) => value.sourceId === sourceId)
          ?.contextEntityIds?.includes(objectId);
      reasons.push({
        code: context ? "endpoint-context" : "source-match",
        message: context
          ? "Included as a selected relationship endpoint."
          : "Matched this saved source.",
        sourceId,
        sourceName: source?.name ?? sourceId,
        ...(source?.recipe && sourceRecipeStatus(source) === "attached"
          ? {
              relatedIds: Object.values(source.recipe.parameters)
                .filter(
                  (id): id is string =>
                    typeof id === "string" && Object.hasOwn(document.entities, id),
                )
                .slice(0, 8),
            }
          : {}),
      });
      if (source?.expression && sourceRecipeStatus(source) !== "attached")
        reasons.push({
          code: "opaque-query",
          message: "Custom jq selected this object; a traversal path is not inferred.",
          sourceId,
          sourceName: source.name ?? sourceId,
        });
    }
    return reasons;
  };
  for (const [kind, previous, current, oldSupport, newSupport] of [
    ["node", before.nodes, after.nodes, old.support.nodes, next.support.nodes],
    ["edge", before.edges, after.edges, old.support.edges, next.support.edges],
  ] as const)
    for (const id of [...new Set([...Object.keys(previous), ...Object.keys(current)])].sort()) {
      const a = previous[id],
        b = current[id],
        occurrence = b ?? a;
      if (!occurrence) continue;
      const objectId = "entityId" in occurrence ? occurrence.entityId : occurrence.relationshipId;
      const object =
        kind === "node" ? document.entities[objectId] : document.relationships[objectId];
      const excluded = (
        kind === "node" ? next.overrides.excludedEntityIds : next.overrides.excludedRelationshipIds
      ).includes(objectId);
      let action: ViewReconciliationDifference["action"] = !a ? "add" : !b ? "remove" : "retain";
      const reasons = reasonFor(kind, objectId, b ? newSupport[id] : oldSupport[id]);
      if (!a) {
        if (kind === "node") counts.addedNodes++;
        else counts.addedEdges++;
      } else if (!b) {
        if (kind === "node") counts.removedNodes++;
        else counts.removedEdges++;
        reasons.unshift({
          code: excluded ? "excluded" : object ? "unmatched" : "unavailable",
          message: excluded
            ? "Explicitly excluded from this view."
            : object
              ? "No source, manual, or endpoint support remains."
              : "The canonical object is unavailable.",
        });
      } else {
        if (kind === "node") counts.retainedNodes++;
        else counts.retainedEdges++;
        if (evolutionDigest(oldSupport[id] ?? null) !== evolutionDigest(newSupport[id] ?? null)) {
          action = "support";
          counts.intentChanges++;
        }
        if ("entityId" in a && "entityId" in b) {
          const displacement = Math.hypot(b.x - a.x, b.y - a.y);
          if (displacement) {
            counts.movedNodes++;
            counts.totalDisplacement += displacement;
            counts.maxDisplacement = Math.max(counts.maxDisplacement, displacement);
            if (action === "retain") action = "move";
          }
        } else if ("relationshipId" in a && "relationshipId" in b) {
          if (
            a.sourceOccurrenceId !== b.sourceOccurrenceId ||
            a.targetOccurrenceId !== b.targetOccurrenceId
          )
            action = "retarget";
          const geometry = (edge: typeof a) => ({
            routingPoints: edge.routingPoints,
            routing: edge.routing,
            routeMode: edge.routeMode,
            labelPlacement: edge.labelPlacement,
          });
          if (evolutionDigest(geometry(a)) !== evolutionDigest(geometry(b))) counts.changedRoutes++;
        }
      }
      if (
        b &&
        object &&
        !(kind === "node"
          ? allowsNodeType(profile, after.viewTypeId ?? "general", object.type)
          : allowsEdgeType(profile, after.viewTypeId ?? "general", object.type))
      ) {
        reasons.push({
          code: "type-hidden",
          message: "Stored membership is preserved; this view type hides its presentation.",
        });
        if (action === "retain") action = "hidden";
      }
      if (
        !a &&
        (kind === "node"
          ? old.retired.nodes.some((value) => value.occurrence.id === id)
          : old.retired.edges.some((value) => value.occurrence.id === id))
      )
        reasons.push({
          code: "restored",
          message: "Reuses the saved identity and placement of this returning object.",
        });
      differences.push({
        kind,
        action,
        objectId,
        occurrenceId: id,
        label: object?.label || objectId,
        reasons,
        canKeep: canKeepObject(kind, objectId) && !newSupport[id]?.manual,
        canExclude: !!object && !excluded,
      });
    }
  for (const [kind, ids, previous] of [
    ["node", next.overrides.excludedEntityIds, old.overrides.excludedEntityIds],
    ["edge", next.overrides.excludedRelationshipIds, old.overrides.excludedRelationshipIds],
  ] as const) {
    counts.intentChanges += new Set([
      ...ids.filter((id) => !previous.includes(id)),
      ...previous.filter((id) => !ids.includes(id)),
    ]).size;
    for (const objectId of ids)
      if (!differences.some((value) => value.kind === kind && value.objectId === objectId)) {
        const object =
          kind === "node" ? document.entities[objectId] : document.relationships[objectId];
        differences.push({
          kind,
          action: "exclude",
          objectId,
          label: object?.label || objectId,
          reasons: [
            {
              code: "excluded",
              message: "Durable exclusion blocks all generated placements of this object.",
            },
          ],
          canKeep: canKeepObject(kind, objectId),
          canExclude: false,
        });
      }
  }
  return { differences, counts };
}
