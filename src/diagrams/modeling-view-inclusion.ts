import type { EdgeOccurrence, Entity, ModelDocument, Operation, Profile } from "./contracts.js";
import { ALL_VIEW_ID, GENERAL_VIEW_TYPE_ID } from "./packs/view-types.js";
import { allowsEdgeType, allowsNodeType } from "./view-eligibility.js";

/** Canonical writes may cross a view's boundary; only eligible appearances follow them. */
export function modelingViewInclusion(
  document: Pick<ModelDocument, "entities" | "relationships">,
  profile: Profile,
  input: {
    viewId: string;
    viewTypeId?: string;
    entityIds: readonly string[];
    relationshipIds?: readonly string[];
    operations?: readonly Operation[];
    projectedEntities?: readonly Entity[];
    edgeOccurrences?: readonly EdgeOccurrence[];
  },
): Operation[] {
  if (input.viewId === ALL_VIEW_ID) return [];
  const viewTypeId = input.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
  const entities = new Map(Object.entries(document.entities));
  const relationships = new Map(Object.entries(document.relationships));
  const changedEndpoints = new Set<string>();
  for (const entity of input.projectedEntities ?? [])
    if (!entities.has(entity.id)) entities.set(entity.id, entity);
  for (const operation of input.operations ?? []) {
    if (operation.kind === "createEntity") entities.set(operation.entity.id, operation.entity);
    else if (operation.kind === "createRelationship")
      relationships.set(operation.relationship.id, operation.relationship);
    else if (operation.kind === "updateRelationship") {
      const current = relationships.get(operation.relationshipId);
      if (current) {
        if (
          (operation.sourceId !== undefined && operation.sourceId !== current.sourceId) ||
          (operation.targetId !== undefined && operation.targetId !== current.targetId)
        )
          changedEndpoints.add(current.id);
        relationships.set(current.id, {
          ...current,
          ...(operation.sourceId !== undefined ? { sourceId: operation.sourceId } : {}),
          ...(operation.targetId !== undefined ? { targetId: operation.targetId } : {}),
        });
      }
    }
  }
  const eligible = (id: string) => {
    const entity = entities.get(id);
    return !!entity && allowsNodeType(profile, viewTypeId, entity.type);
  };
  const entityIds = [...new Set(input.entityIds)].filter(eligible);
  const eligibleRelation = (id: string) => {
    const relation = relationships.get(id);
    return (
      !!relation &&
      allowsEdgeType(profile, viewTypeId, relation.type) &&
      eligible(relation.sourceId) &&
      eligible(relation.targetId)
    );
  };
  const relationshipIds = [...new Set(input.relationshipIds ?? [])].filter(eligibleRelation);
  // The domain follows an endpoint to a unique existing occurrence. An ineligible
  // new endpoint cannot be included here, so drop only this stale edge appearance.
  const removals: Operation[] = (input.edgeOccurrences ?? [])
    .filter(
      (edge) => changedEndpoints.has(edge.relationshipId) && !eligibleRelation(edge.relationshipId),
    )
    .map((edge) => ({ kind: "removeOccurrence", viewId: input.viewId, occurrenceId: edge.id }));
  return [
    ...removals,
    ...(entityIds.length || relationshipIds.length
      ? [
          {
            kind: "includeObjects" as const,
            viewId: input.viewId,
            entityIds,
            ...(relationshipIds.length ? { relationshipIds } : {}),
            includeRelations: true,
          },
        ]
      : []),
  ];
}
