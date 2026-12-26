import type { JsonValue, ModelDocument, Profile } from "../contracts.js";
import { isRelationObjectType, relationObjectId } from "../relation-object-identity.js";
import type { ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
import { mergeObjectFields } from "./fields.js";
import { mergeConflictId } from "./values.js";

/** The universal relationship-object pointer is a declared reference, unlike arbitrary metadata. */
export function repairRelationshipObjectReferences(
  document: ModelDocument,
  profile: Profile,
  entityAliases: Record<string, string>,
  relationshipAliases: Record<string, string | null>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
): void {
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  for (const node of Object.values(document.entities)) {
    if (
      !isRelationObjectType(types.get(node.type), profile.id) ||
      typeof node.properties.relationshipId !== "string" ||
      !Object.hasOwn(relationshipAliases, node.properties.relationshipId)
    )
      continue;
    const target = relationshipAliases[node.properties.relationshipId];
    if (target === null) {
      const incident = Object.values(document.relationships).filter(
        (edge) => edge.sourceId === node.id || edge.targetId === node.id,
      );
      const id = mergeConflictId("reference", node.id, ["relationshipId"]);
      const resolution = resolutions[id];
      conflicts.push({
        id,
        kind: "reference",
        code: "CONSUMED_RELATIONSHIP_OBJECT",
        objectId: node.id,
        path: ["relationshipId"],
        message: `The backing relationship is removed. Explicitly remove this relationship object and its ${incident.length} incident relationship(s), or revise the merge.`,
        values: [
          {
            memberId: node.id,
            present: true,
            value: { entity: node, incidentRelationships: incident } as unknown as JsonValue,
          },
        ],
        allowedChoices: ["drop"],
        ...(resolution ? { resolution } : {}),
        resolved: resolution?.choice === "drop",
      });
      if (resolution?.choice === "drop") {
        delete document.entities[node.id];
        for (const edge of incident) {
          delete document.relationships[edge.id];
          relationshipAliases[edge.id] = null;
        }
      }
      continue;
    }
    if (target === undefined || !document.relationships[target]) continue;
    const targetId = relationObjectId(target);
    if (node.id === targetId) {
      node.properties.relationshipId = target;
      continue;
    }
    const existing = document.entities[targetId];
    const replacement = {
      ...structuredClone(node),
      id: targetId,
      properties: { ...node.properties, relationshipId: target },
    };
    if (existing) {
      // Both presentations now address exactly the same backing edge; its display label wins.
      const normalized = { ...replacement, id: node.id, label: existing.label };
      document.entities[targetId] = mergeObjectFields(
        [existing, normalized],
        targetId,
        resolutions,
        conflicts,
      );
    } else document.entities[targetId] = replacement;
    entityAliases[node.id] = targetId;
    delete document.entities[node.id];
  }
}
