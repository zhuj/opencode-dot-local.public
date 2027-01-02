import type { DiagramView, ModelDocument } from "./contracts.js";
import { relationObjectSourceId } from "./relation-object-identity.js";

/** Expand a pasted/duplicated label join to include the edge appearance it joins. */
export function includeEdgeLabelDependencies(
  document: ModelDocument,
  view: DiagramView,
  nodeIds: Set<string>,
): void {
  const byRelationship =
    view.id === "@all"
      ? new Map(Object.values(view.edges).map((edge) => [edge.relationshipId, edge.id]))
      : undefined;
  const pending = [...nodeIds];
  for (let index = 0; index < pending.length; index++) {
    const id = pending[index],
      node = view.nodes[id];
    const entity = node && document.entities[node.entityId];
    const backingId = entity && relationObjectSourceId(entity);
    const edgeId =
      view.nodeHints?.[id]?.edgeOccurrenceId ?? (backingId && byRelationship?.get(backingId));
    const edge = edgeId ? view.edges[edgeId] : undefined;
    if (!edge) continue;
    for (const endpoint of [edge.sourceOccurrenceId, edge.targetOccurrenceId])
      if (!nodeIds.has(endpoint)) {
        nodeIds.add(endpoint);
        pending.push(endpoint);
      }
  }
}

/**
 * Removing a backing appearance also hides its label joins and their incident
 * links. Compute after the entire edit, so reconnect's remove/add pair retains
 * all joins. Invalid newly-authored references remain for validation to reject.
 */
export function removedEdgeLabelOccurrences(
  previous: DiagramView | undefined,
  view: DiagramView,
): { nodeIds: string[]; edgeIds: string[] } {
  if (!previous || !view.nodeHints) return { nodeIds: [], edgeIds: [] };
  const joins = new Map<string, string[]>(),
    incidents = new Map<string, string[]>();
  for (const [id, hint] of Object.entries(view.nodeHints))
    if (hint.edgeOccurrenceId) {
      const values = joins.get(hint.edgeOccurrenceId) ?? [];
      values.push(id);
      joins.set(hint.edgeOccurrenceId, values);
    }
  if (!joins.size) return { nodeIds: [], edgeIds: [] };
  for (const edge of Object.values(view.edges))
    for (const id of [edge.sourceOccurrenceId, edge.targetOccurrenceId]) {
      const values = incidents.get(id) ?? [];
      values.push(edge.id);
      incidents.set(id, values);
    }
  const removedEdges = new Set(
    Object.keys(previous.edges).filter((id) => !Object.hasOwn(view.edges, id)),
  );
  const removedNodes = new Set<string>(),
    pending = [...removedEdges];
  for (let index = 0; index < pending.length; index++)
    for (const id of joins.get(pending[index]) ?? []) {
      if (removedNodes.has(id)) continue;
      removedNodes.add(id);
      for (const edgeId of incidents.get(id) ?? [])
        if (!removedEdges.has(edgeId)) {
          removedEdges.add(edgeId);
          pending.push(edgeId);
        }
    }
  return {
    nodeIds: [...removedNodes],
    edgeIds: [...removedEdges].filter((id) => Object.hasOwn(view.edges, id)),
  };
}
