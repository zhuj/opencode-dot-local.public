import {
  DomainError,
  type Entity,
  type ModelDocument,
  type Operation,
  type Profile,
  type Relationship,
} from "../contracts.js";
import { equal } from "./canonical.js";
import { isNativeEntity, isNativeRelationship } from "./contracts.js";

/** Authoritative semantic adapters own native facts; no generic source writes are synthesized. */
export function assertAuthoredOperations(
  document: ModelDocument,
  profile: Profile,
  operations: Operation[],
): void {
  for (const operation of operations) {
    if (operation.kind === "createEntity") {
      if (
        isNativeEntity(operation.entity) ||
        profile.nodeTypes.find((type) => type.id === operation.entity.type)?.sourceKind ===
          "dot-local"
      )
        throw new DomainError(
          "NATIVE_SOURCE_EDIT_REQUIRED",
          "Create native records through their owning subsystem.",
        );
    } else if (
      operation.kind === "updateEntity" ||
      operation.kind === "deleteEntity" ||
      operation.kind === "setEntityPorts"
    ) {
      const entity = document.entities[operation.entityId];
      if (entity && isNativeEntity(entity))
        throw new DomainError(
          "NATIVE_SOURCE_EDIT_REQUIRED",
          "Edit native facts through a supported native change recipe.",
        );
      if (
        operation.kind === "updateEntity" &&
        entity &&
        isNativeEntity({ ...entity, properties: { ...entity.properties, ...operation.properties } })
      )
        throw new DomainError(
          "NATIVE_SOURCE_EDIT_REQUIRED",
          "An authored object cannot acquire a native source identity through a generic edit.",
        );
      if (
        operation.kind === "deleteEntity" &&
        operation.cascade &&
        Object.values(document.relationships).some(
          (edge) =>
            (edge.sourceId === operation.entityId || edge.targetId === operation.entityId) &&
            isNativeRelationship(edge, profile),
        )
      )
        throw new DomainError(
          "NATIVE_SOURCE_EDIT_REQUIRED",
          "Deleting this object would also remove a native relationship. Change its owning source field first.",
        );
    } else if (operation.kind === "createRelationship") {
      if (isNativeRelationship(operation.relationship, profile))
        throw new DomainError(
          "NATIVE_SOURCE_EDIT_REQUIRED",
          "Native relationships are derived from their owning source fields.",
        );
    } else if (operation.kind === "updateRelationship" || operation.kind === "deleteRelationship") {
      const edge = document.relationships[operation.relationshipId];
      if (edge && isNativeRelationship(edge, profile))
        throw new DomainError(
          "NATIVE_SOURCE_EDIT_REQUIRED",
          "Change this relationship through the owning native field.",
        );
    }
  }
}
function propertyPatch(before: Entity | Relationship, after: Entity | Relationship) {
  const properties = Object.fromEntries(
    Object.entries(after.properties).filter(
      ([key, value]) => !equal(before.properties[key], value),
    ),
  );
  const unsetProperties = Object.keys(before.properties).filter(
    (key) => !Object.hasOwn(after.properties, key),
  );
  return {
    ...(Object.keys(properties).length ? { properties } : {}),
    ...(unsetProperties.length ? { unsetProperties } : {}),
    ...Object.fromEntries(
      (["metadata", "tags", "flex"] as const)
        .filter((key) => !equal(before[key], after[key]))
        .map((key) => [key, after[key] ?? null]),
    ),
  };
}
export function documentOperations(
  before: ModelDocument,
  after: ModelDocument,
  profile: Profile,
): Operation[] {
  if (
    before.id !== after.id ||
    !equal(before.profile, after.profile) ||
    !equal(before.systems, after.systems)
  )
    throw new DomainError(
      "EVOLUTION_MODEL_IDENTITY",
      "Model identity and pinned vocabulary cannot change through a scenario merge.",
    );
  const operations: Operation[] = [];
  for (const id of Object.keys(after.entities).sort()) {
    const next = after.entities[id]!,
      old = before.entities[id];
    if (!old) {
      operations.push({ kind: "createEntity", entity: next });
      continue;
    }
    if (equal(old, next)) continue;
    if (old.type !== next.type)
      throw new DomainError(
        "EVOLUTION_TYPE_CHANGE_UNSUPPORTED",
        "Changing a semantic type requires an explicit replacement and relationship mappings.",
        [],
        422,
      );
    const patch = propertyPatch(old, next);
    if (old.label !== next.label || Object.keys(patch).length)
      operations.push({
        kind: "updateEntity",
        entityId: id,
        ...(old.label !== next.label ? { label: next.label } : {}),
        ...patch,
      });
    if (!equal(old.ports, next.ports))
      operations.push({ kind: "setEntityPorts", entityId: id, ports: next.ports ?? [] });
  }
  for (const id of Object.keys(before.relationships).sort())
    if (!after.relationships[id])
      operations.push({ kind: "deleteRelationship", relationshipId: id });
  for (const id of Object.keys(after.relationships).sort()) {
    const next = after.relationships[id]!,
      old = before.relationships[id];
    if (!old) {
      operations.push({ kind: "createRelationship", relationship: next });
      continue;
    }
    if (equal(old, next)) continue;
    if (old.type !== next.type)
      throw new DomainError(
        "EVOLUTION_TYPE_CHANGE_UNSUPPORTED",
        "Changing a relationship type requires an explicit replacement.",
      );
    operations.push({
      kind: "updateRelationship",
      relationshipId: id,
      sourceId: next.sourceId,
      targetId: next.targetId,
      sourcePortId: next.sourcePortId ?? null,
      targetPortId: next.targetPortId ?? null,
      label: next.label ?? null,
      ...propertyPatch(old, next),
      ...(!equal(old.assertion, next.assertion) ? { assertion: next.assertion ?? null } : {}),
    });
  }
  for (const id of Object.keys(before.entities).sort())
    if (!after.entities[id]) operations.push({ kind: "deleteEntity", entityId: id, cascade: true });
  for (const id of [
    ...new Set([
      ...Object.keys(before.flexCardTypes ?? {}),
      ...Object.keys(after.flexCardTypes ?? {}),
    ]),
  ].sort()) {
    const next = after.flexCardTypes?.[id],
      old = before.flexCardTypes?.[id];
    if (equal(old, next)) continue;
    operations.unshift(
      next
        ? { kind: "setFlexCardType", typeName: id, definition: next }
        : { kind: "removeFlexCardType", typeName: id },
    );
  }
  for (const id of [...new Set([...Object.keys(before.views), ...Object.keys(after.views)])].sort())
    if (!equal(before.views[id], after.views[id]))
      operations.push({
        kind: "restoreViewState",
        viewId: id,
        view: after.views[id] ?? null,
      } as unknown as Operation);
  if (!equal(before.allLayout, after.allLayout))
    operations.push({
      kind: "restoreAllLayout",
      layout: after.allLayout ?? null,
    } as unknown as Operation);
  assertAuthoredOperations(before, profile, operations);
  return operations;
}
