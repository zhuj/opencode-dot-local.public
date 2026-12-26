import type { JsonValue, ModelDocument, Profile, Relationship } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
import { mergeObjectFields } from "./fields.js";
import { nativeMergeRelationship } from "./operations.js";
import { compareIds, mergeConflictId, mergeValuesEqual } from "./values.js";

export function preserveNativeRelationshipAnnotations(
  before: ModelDocument,
  after: ModelDocument,
  aliases: Record<string, string | null>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
): void {
  const byTarget = new Map<string, Relationship[]>();
  for (const [id, target] of Object.entries(aliases))
    if (target !== null && before.relationships[id] && after.relationships[target]) {
      const values = byTarget.get(target) ?? [];
      values.push(before.relationships[id]!);
      byTarget.set(target, values);
    }
  for (const [id, old] of byTarget) {
    const target = after.relationships[id]!;
    const members = [
      target,
      ...old.filter((edge) => edge.id !== id).sort((a, b) => compareIds(a.id, b.id)),
    ];
    const fieldConflicts: ObjectMergeConflict[] = [];
    const merged = mergeObjectFields(members, id, resolutions, fieldConflicts);
    conflicts.push(
      ...fieldConflicts.filter((conflict) =>
        ["metadata", "tags", "flex", "assertion"].includes(conflict.path[0] ?? ""),
      ),
    );
    for (const field of ["metadata", "tags", "flex", "assertion"] as const)
      if (merged[field] !== undefined) Reflect.set(target, field, merged[field]);
      else Reflect.deleteProperty(target, field);
  }
}

export function rewireMergedRelationships(
  before: ModelDocument,
  after: ModelDocument,
  profile: Profile,
  entityAliases: Record<string, string>,
  aliases: Record<string, string | null>,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
  nativePrepared = false,
): void {
  const definitions = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const affected = new Set<string>();
  const aliasTargets = new Set(Object.values(aliases));
  for (const relationship of Object.values(after.relationships)) {
    if (nativePrepared && nativeMergeRelationship(relationship, profile)) continue;
    const sourceId = entityAliases[relationship.sourceId] ?? relationship.sourceId;
    const targetId = entityAliases[relationship.targetId] ?? relationship.targetId;
    const old = before.relationships[relationship.id];
    const changed =
      sourceId !== relationship.sourceId ||
      targetId !== relationship.targetId ||
      (old && (old.sourceId !== sourceId || old.targetId !== targetId)) ||
      aliasTargets.has(relationship.id);
    relationship.sourceId = sourceId;
    relationship.targetId = targetId;
    if (!changed) continue;
    affected.add(relationship.id);
    const type = definitions.get(relationship.type);
    if (sourceId !== targetId || (old && old.sourceId === old.targetId)) continue;
    if (type?.universalKind === "is-the-same") {
      delete after.relationships[relationship.id];
      aliases[relationship.id] = null;
      continue;
    }
    const id = mergeConflictId("relationship", relationship.id, ["self-link"]);
    const resolution = resolutions[id];
    const allowedChoices: ObjectMergeConflict["allowedChoices"] = type?.allowSelf
      ? ["retain", "drop"]
      : ["drop"];
    const resolved = !!resolution && allowedChoices.includes(resolution.choice);
    conflicts.push({
      id,
      kind: "relationship",
      code: "NEW_SELF_LINK",
      objectId: relationship.id,
      path: ["self-link"],
      message: type?.allowSelf
        ? "This relationship becomes a self-link. Retain it explicitly or remove it."
        : "This relationship becomes a prohibited self-link. Remove it explicitly or revise the merge group.",
      values: [
        {
          memberId: relationship.id,
          label: relationship.label,
          present: true,
          value: relationship as unknown as JsonValue,
        },
      ],
      allowedChoices,
      ...(resolution ? { resolution } : {}),
      resolved,
    });
    if (resolution?.choice === "drop") {
      delete after.relationships[relationship.id];
      aliases[relationship.id] = null;
    }
  }
  const buckets = new Map<string, Relationship[]>();
  for (const relationship of Object.values(after.relationships)) {
    if (nativePrepared && nativeMergeRelationship(relationship, profile)) continue;
    const type = definitions.get(relationship.type);
    const reverse =
      (type?.universalKind === "is-the-same" || type?.universalKind === "relates") &&
      relationship.sourceId > relationship.targetId;
    const key = JSON.stringify([
      relationship.type,
      reverse ? relationship.targetId : relationship.sourceId,
      reverse ? relationship.sourceId : relationship.targetId,
      (reverse ? relationship.targetPortId : relationship.sourcePortId) ?? "",
      (reverse ? relationship.sourcePortId : relationship.targetPortId) ?? "",
    ]);
    const values = buckets.get(key) ?? [];
    values.push(relationship);
    buckets.set(key, values);
  }
  for (const relationships of buckets.values()) {
    if (relationships.length < 2 || !relationships.some((edge) => affected.has(edge.id))) continue;
    relationships.sort(
      (a, b) => Number(affected.has(a.id)) - Number(affected.has(b.id)) || compareIds(a.id, b.id),
    );
    const survivor = relationships[0]!;
    const type = definitions.get(survivor.type);
    const mergedConflicts: ObjectMergeConflict[] = [];
    const merged = mergeObjectFields(relationships, survivor.id, resolutions, mergedConflicts);
    if (type?.allowParallel && mergedConflicts.length) continue;
    conflicts.push(...mergedConflicts);
    after.relationships[survivor.id] = merged;
    for (const duplicate of relationships.slice(1)) {
      delete after.relationships[duplicate.id];
      aliases[duplicate.id] = survivor.id;
    }
  }
  // Flatten aliases produced by several coalescing/native stages before downstream reference repair.
  for (const id of Object.keys(aliases)) {
    let target = aliases[id];
    const seen = new Set<string>([id]);
    while (
      target !== null &&
      target !== undefined &&
      Object.hasOwn(aliases, target) &&
      !seen.has(target)
    ) {
      seen.add(target);
      target = aliases[target];
    }
    if (target !== undefined) aliases[id] = target;
  }
}

export function relationshipChanged(
  before: Relationship | undefined,
  after: Relationship,
): boolean {
  return !before || !mergeValuesEqual(before, after);
}
