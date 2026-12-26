import type { NodeType, Profile } from "../contracts.js";
import { isDotLocalSourceType, isRetiredDotLocalType } from "../dot-local/catalog.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import { isRelationObjectType } from "../relation-object-identity.js";

/** Use the registered origin, not the display name or a guessed namespace. */
export function isConceptType(profile: Profile, typeId: string): boolean {
  const type = profile.nodeTypes.find((value) => value.id === typeId);
  return (
    !!type &&
    (type.systemId ?? profile.id) === "universal" &&
    (type.localTypeId ?? type.id) === "concept"
  );
}

export function objectConversionTargets(profile: Profile): NodeType[] {
  return profile.nodeTypes.filter(
    (type) =>
      !type.special &&
      !isConceptType(profile, type.id) &&
      !isDotLocalSourceType(type) &&
      !isRelationObjectType(type, profile.id) &&
      !isLegacyStructreeType(type) &&
      !isRetiredDotLocalType(type),
  );
}
