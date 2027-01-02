import type { Entity, ModelDocument, Operation, Profile, Relationship } from "../contracts.js";
import { isRelationObjectType } from "../relation-object-identity.js";
import { compareIds, mergeValuesEqual } from "./values.js";

export const nativeMergeEntity = (entity: Entity, profile: Profile): boolean =>
  profile.nodeTypes.find((type) => type.id === entity.type)?.sourceKind === "dot-local" ||
  (typeof entity.properties.sourceType === "string" &&
    typeof entity.properties.sourceId === "string");
export const nativeMergeRelationship = (edge: Relationship, profile: Profile): boolean =>
  profile.edgeTypes.find((type) => type.id === edge.type)?.sourceKind === "dot-local" ||
  /^relation-[a-f\d]{40}$/.test(edge.id);
const patch = (before: Entity | Relationship, after: Entity | Relationship) => {
  const properties = Object.fromEntries(
    Object.entries(after.properties).filter(
      ([key, value]) => !mergeValuesEqual(before.properties[key], value),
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
        .filter((key) => !mergeValuesEqual(before[key], after[key]))
        .map((key) => [key, after[key] ?? null]),
    ),
  };
};
/** Exact authored subset. Native source mutations are owned by the separately prepared adapter. */
export function objectMergeOperations(
  before: ModelDocument,
  after: ModelDocument,
  profile: Profile,
): Operation[] {
  const operations: Operation[] = [];
  const derived = (entity: Entity) =>
    isRelationObjectType(
      profile.nodeTypes.find((type) => type.id === entity.type),
      profile.id,
    );
  for (const id of Object.keys(after.entities).sort(compareIds)) {
    const next = after.entities[id]!,
      old = before.entities[id];
    if (nativeMergeEntity(next, profile) || derived(next)) continue;
    if (!old) {
      operations.push({ kind: "createEntity", entity: structuredClone(next) });
      continue;
    }
    if (mergeValuesEqual(old, next)) continue;
    const fields = patch(old, next);
    if (old.type !== next.type || old.label !== next.label || Object.keys(fields).length)
      operations.push({
        kind: "updateEntity",
        entityId: id,
        ...(old.type !== next.type ? { type: next.type } : {}),
        ...(old.label !== next.label ? { label: next.label } : {}),
        ...fields,
      });
    if (!mergeValuesEqual(old.ports, next.ports))
      operations.push({
        kind: "setEntityPorts",
        entityId: id,
        ports: structuredClone(next.ports ?? []),
      });
  }
  for (const id of Object.keys(before.relationships).sort(compareIds))
    if (!after.relationships[id] && !nativeMergeRelationship(before.relationships[id]!, profile))
      operations.push({ kind: "deleteRelationship", relationshipId: id });
  for (const id of Object.keys(after.relationships).sort(compareIds)) {
    const next = after.relationships[id]!,
      old = before.relationships[id];
    if (nativeMergeRelationship(next, profile)) continue;
    if (!old) {
      operations.push({ kind: "createRelationship", relationship: structuredClone(next) });
      continue;
    }
    if (!mergeValuesEqual(old, next))
      operations.push({
        kind: "updateRelationship",
        relationshipId: id,
        ...(old.type !== next.type ? { type: next.type } : {}),
        sourceId: next.sourceId,
        targetId: next.targetId,
        sourcePortId: next.sourcePortId ?? null,
        targetPortId: next.targetPortId ?? null,
        label: next.label ?? null,
        ...patch(old, next),
        ...(!mergeValuesEqual(old.assertion, next.assertion)
          ? { assertion: next.assertion ?? null }
          : {}),
      });
  }
  for (const id of Object.keys(before.entities).sort(compareIds))
    if (
      !after.entities[id] &&
      !nativeMergeEntity(before.entities[id]!, profile) &&
      !derived(before.entities[id]!)
    )
      operations.push({ kind: "deleteEntity", entityId: id, cascade: true });
  for (const id of [...new Set([...Object.keys(before.views), ...Object.keys(after.views)])].sort(
    compareIds,
  ))
    if (!mergeValuesEqual(before.views[id], after.views[id]))
      operations.push({
        kind: "restoreViewState",
        viewId: id,
        view: structuredClone(after.views[id] ?? null),
      });
  if (!mergeValuesEqual(before.allLayout, after.allLayout))
    operations.push({ kind: "restoreAllLayout", layout: structuredClone(after.allLayout ?? null) });
  if (!mergeValuesEqual(before.identityAliases, after.identityAliases))
    operations.push({
      kind: "restoreIdentityAliases",
      aliases: structuredClone(after.identityAliases ?? null),
    });
  return operations;
}
