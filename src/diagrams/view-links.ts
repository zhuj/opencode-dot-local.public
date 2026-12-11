import type { ModelDocument, Profile } from "./contracts.js";
import { ALL_VIEW_ID, projectView, viewTypeFor } from "./projections.js";

export interface MissingViewRelationship {
  relationshipId: string;
  sourceOccurrenceId: string;
  targetOccurrenceId: string;
  eligible: boolean;
  reason?: string;
}

/** Find unplaced model relationships between the visible nodes of an ordinary view. */
export function missingViewRelationships(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): MissingViewRelationship[] {
  if (viewId === ALL_VIEW_ID) return [];
  const view = projectView(document, profile, viewId);
  const preset = viewTypeFor(profile, view.viewTypeId)!;
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type.label]));
  const allowedEdges = preset.edgeTypes && new Set(preset.edgeTypes);
  const represented = new Set(
    Object.values(document.views[viewId].edges).map((edge) => edge.relationshipId),
  );
  const nodeByEntity = new Map<string, string>();
  for (const node of Object.values(view.nodes)) {
    if (!nodeByEntity.has(node.entityId)) nodeByEntity.set(node.entityId, node.id);
  }
  const results: MissingViewRelationship[] = [];
  for (const edge of Object.values(document.relationships)) {
    if (represented.has(edge.id)) continue;
    const sourceOccurrenceId = nodeByEntity.get(edge.sourceId);
    const targetOccurrenceId = nodeByEntity.get(edge.targetId);
    if (sourceOccurrenceId === undefined || targetOccurrenceId === undefined) continue;
    const eligible = edgeTypes.has(edge.type) && (allowedEdges?.has(edge.type) ?? true);
    results.push({
      relationshipId: edge.id,
      sourceOccurrenceId,
      targetOccurrenceId,
      eligible,
      ...(eligible
        ? {}
        : {
            reason: `The ${preset.label} preset excludes ${edgeTypes.get(edge.type) ?? edge.type} relationships.`,
          }),
    });
  }
  return results;
}
