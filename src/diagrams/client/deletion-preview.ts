import type { ModelSnapshot, Operation } from "../contracts.js";
import { ALL_VIEW_ID } from "../packs/view-types.js";

/** IDs affected by a pending deletion; the authoritative model is never mutated. */
export interface DeletionTargets {
  entityIds: Set<string>;
  relationshipIds: Set<string>;
  nodeIds: Set<string>;
  edgeIds: Set<string>;
}

export function deletionTargets(
  operations: readonly Operation[],
  base: ModelSnapshot,
  viewId: string,
): DeletionTargets {
  const result: DeletionTargets = {
    entityIds: new Set(),
    relationshipIds: new Set(),
    nodeIds: new Set(),
    edgeIds: new Set(),
  };
  for (const operation of operations) {
    if (operation.kind === "deleteEntity") result.entityIds.add(operation.entityId);
    else if (operation.kind === "deleteRelationship")
      result.relationshipIds.add(operation.relationshipId);
    else if (operation.kind === "removeOccurrence" && operation.viewId === viewId) {
      const view = base.document.views[viewId];
      if (view?.nodes[operation.occurrenceId]) result.nodeIds.add(operation.occurrenceId);
      if (view?.edges[operation.occurrenceId]) result.edgeIds.add(operation.occurrenceId);
    }
  }
  // Preview connected relationships too. A rejected non-cascading command will
  // restore the layer; only the server decides whether deletion is admissible.
  if (result.entityIds.size)
    for (const edge of Object.values(base.document.relationships))
      if (result.entityIds.has(edge.sourceId) || result.entityIds.has(edge.targetId))
        result.relationshipIds.add(edge.id);
  if (viewId === ALL_VIEW_ID) {
    for (const id of result.entityIds) result.nodeIds.add(id);
    for (const id of result.relationshipIds) result.edgeIds.add(id);
  } else {
    const view = base.document.views[viewId];
    for (const node of Object.values(view?.nodes ?? {}))
      if (result.entityIds.has(node.entityId)) result.nodeIds.add(node.id);
    for (const edge of Object.values(view?.edges ?? {}))
      if (
        result.relationshipIds.has(edge.relationshipId) ||
        result.nodeIds.has(edge.sourceOccurrenceId) ||
        result.nodeIds.has(edge.targetOccurrenceId)
      )
        result.edgeIds.add(edge.id);
  }
  return result;
}

export function deletionPresent(
  targets: DeletionTargets,
  next: ModelSnapshot,
  viewId: string,
): boolean {
  for (const id of targets.entityIds) if (next.document.entities[id]) return true;
  for (const id of targets.relationshipIds) if (next.document.relationships[id]) return true;
  if (viewId !== ALL_VIEW_ID) {
    const view = next.document.views[viewId];
    for (const id of targets.nodeIds) if (view?.nodes[id]) return true;
    for (const id of targets.edgeIds) if (view?.edges[id]) return true;
  }
  return false;
}
