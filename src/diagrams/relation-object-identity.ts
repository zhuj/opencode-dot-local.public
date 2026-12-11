import { DomainError, type Entity, type TypeOrigin } from "./contracts.js";
import { sha256Hex } from "./sha256.js";

export const RELATION_OBJECT_TYPE = "universal:relation";
export const isRelationObjectId = (id: string): boolean =>
  /^relation-object-[a-f0-9]{40}$/.test(id);

/** One projection identity for an edge source in every view; never a second source ID. */
export function relationObjectId(relationshipId: string): string {
  if (
    !/^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/.test(relationshipId) ||
    relationshipId === "prototype" ||
    Object.hasOwn(Object.prototype, relationshipId)
  )
    throw new DomainError(
      "INVALID_RELATION_OBJECT",
      "Use a valid canonical relationship ID.",
      [],
      400,
    );
  return `relation-object-${sha256Hex(new TextEncoder().encode(JSON.stringify(["relation-object", relationshipId]))).slice(0, 40)}`;
}

export function isRelationObjectType(
  type: (TypeOrigin & { id: string }) | undefined,
  fallbackSystemId?: string,
): boolean {
  if (!type) return false;
  const split = type.id.indexOf(":");
  const system = type.systemId ?? (split > 0 ? type.id.slice(0, split) : fallbackSystemId);
  const local = type.localTypeId ?? (split > 0 ? type.id.slice(split + 1) : type.id);
  return system === "universal" && local === "relation";
}

/** A relation object pointer can only address its exact backing edge. */
export function relationObjectSourceId(
  entity: Pick<Entity, "id" | "properties">,
): string | undefined {
  const id = entity.properties.relationshipId;
  if (typeof id !== "string" || Object.keys(entity.properties).length !== 1) return;
  try {
    return relationObjectId(id) === entity.id ? id : undefined;
  } catch {
    return;
  }
}
