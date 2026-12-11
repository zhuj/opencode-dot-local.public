import type { Entity, NodeType, Profile } from "../contracts.js";
import { relationshipTypeDiagnostics } from "../domain.js";
import { isRetiredDotLocalType } from "../dot-local/catalog.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import { isRelationObjectType } from "../relation-object-identity.js";

export function isConceptType(type: NodeType | undefined, profile: Pick<Profile, "id">): boolean {
  return (
    !!type &&
    (type.systemId ?? profile.id) === "universal" &&
    (type.localTypeId ?? type.id.split(":").at(-1)) === "concept"
  );
}
export function conceptType(profile: Profile): NodeType | undefined {
  return profile.nodeTypes.find(
    (type) => isConceptType(type, profile) && type.sourceKind !== "dot-local",
  );
}
export function objectConversionTargets(profile: Profile): NodeType[] {
  return profile.nodeTypes
    .filter(
      (type) =>
        type.sourceKind !== "dot-local" &&
        !type.special &&
        !isRetiredDotLocalType(type) &&
        !isLegacyStructreeType(type) &&
        !isRelationObjectType(type, profile.id),
    )
    .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
/** Endpoint compatibility is a candidate filter; complete graph and port constraints are validated by the plan. */
export function objectConversionRelationshipCandidates(
  profile: Profile,
  source: Entity,
  target: Entity,
): string[] {
  return profile.edgeTypes
    .filter(
      (type) =>
        type.sourceKind !== "dot-local" &&
        !isRetiredDotLocalType(type) &&
        !isLegacyStructreeType(type) &&
        relationshipTypeDiagnostics(type, source.type, target.type).length === 0 &&
        (source.id !== target.id || type.allowSelf === true),
    )
    .map((type) => type.id)
    .sort();
}
