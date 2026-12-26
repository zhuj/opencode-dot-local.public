import { Validator } from "@cfworker/json-schema";
import { mergeSourcePatch } from "../../subsystems/domain-objects/patch.js";
import {
  DomainError,
  type Entity,
  type ModelDocument,
  type Profile,
  type Relationship,
} from "../contracts.js";
import { nativeEdgeId } from "../dot-local/source-identities.js";
import type { SourceObject, StorageBackend } from "../dot-local/storage-contracts.js";
import { digest, equal } from "./canonical.js";
import { isNativeEntity, type NativePatchIntent, type PreparedNativePatch } from "./contracts.js";
import { fail, localType, record } from "./recipe-helpers.js";

const relationTargets: Record<string, Record<string, string>> = {
  safe_assignment: {
    pi: "safe_pi",
    team: "safe_team",
    iteration: "safe_iteration",
    feature: "feature",
    workItem: "work_item",
    objectives: "safe_objective",
  },
  safe_team: { art: "safe_art", queues: "task_queue" },
  safe_pi: { art: "safe_art" },
  safe_iteration: { pi: "safe_pi" },
};
function sourceEntity(document: ModelDocument, type: string, id: string): Entity | undefined {
  return Object.values(document.entities).find(
    (entity) => entity.properties.sourceType === type && entity.properties.sourceId === id,
  );
}
function sourceRelations(source: SourceObject): Record<string, unknown> {
  return record(source.object.relations) ? source.object.relations : {};
}
function related(
  document: ModelDocument,
  profile: Profile,
  entity: Entity,
  field: string,
): Entity | undefined {
  const type = `rel-${entity.properties.sourceType}-${field}`;
  const targets = Object.values(document.relationships)
    .filter(
      (edge) =>
        edge.sourceId === entity.id && localType(profile, edge.type, "relationship") === type,
    )
    .map((edge) => document.entities[edge.targetId]);
  return targets.length === 1 ? targets[0] : undefined;
}
function validateScope(
  document: ModelDocument,
  profile: Profile,
  entity: Entity,
  after: Record<string, unknown>,
): void {
  const refs = record(after.relations) ? after.relations : {};
  if (entity.properties.sourceType === "safe_assignment") {
    if (typeof refs.pi !== "string") fail("A native assignment requires an explicit PI.");
    const pi = sourceEntity(document, "safe_pi", String(refs.pi));
    if (!pi) fail("The selected PI is unavailable.");
    if (typeof refs.iteration === "string") {
      const iteration = sourceEntity(document, "safe_iteration", refs.iteration),
        parent = iteration && related(document, profile, iteration, "pi");
      if (!parent || parent.id !== pi!.id)
        fail(
          "The selected iteration must have an explicit link to the selected PI.",
          "NATIVE_SCOPE_MISMATCH",
        );
    }
    if (typeof refs.team === "string") {
      const team = sourceEntity(document, "safe_team", refs.team),
        teamArt = team && related(document, profile, team, "art"),
        piArt = related(document, profile, pi!, "art");
      if (!teamArt || !piArt || teamArt.id !== piArt.id)
        fail(
          "Assignment team and PI must have explicit links to the same ART.",
          "NATIVE_SCOPE_MISMATCH",
        );
    }
  }
  if (entity.properties.sourceType === "safe_team" && typeof refs.art === "string") {
    const assignments = Object.values(document.entities).filter(
      (item) =>
        item.properties.sourceType === "safe_assignment" &&
        related(document, profile, item, "team")?.id === entity.id,
    );
    for (const assignment of assignments) {
      const pi = related(document, profile, assignment, "pi"),
        art = pi && related(document, profile, pi, "art");
      if (!art || art.properties.sourceId !== refs.art)
        fail(
          `Assignment ${assignment.label} still plans this team in another ART. Move or resolve its planning placement before moving the team.`,
          "NATIVE_SCOPE_MISMATCH",
        );
    }
  }
}
export async function prepareNativePatches(
  document: ModelDocument,
  profile: Profile,
  intents: NativePatchIntent[],
  sources: Record<string, SourceObject>,
  schemas: Record<string, Record<string, unknown>>,
  backend?: StorageBackend,
): Promise<PreparedNativePatch[]> {
  const prepared: PreparedNativePatch[] = [],
    seen = new Set<string>();
  for (const intent of intents) {
    if (seen.has(intent.entityId)) fail("Combine native changes for one record into one patch.");
    seen.add(intent.entityId);
    const entity = document.entities[intent.entityId];
    if (!entity || !isNativeEntity(entity))
      fail("A native patch requires an existing native record.");
    const type = String(entity!.properties.sourceType),
      id = String(entity!.properties.sourceId);
    if (!relationTargets[type])
      fail(
        `Native source type ${type} has no supported semantic adapter.`,
        "NATIVE_CHANGE_UNSUPPORTED",
      );
    const source =
      sources[entity!.id] ?? (backend ? await backend.getSource(document.id, type, id) : undefined);
    if (!source || source.partial || entity!.properties.sourcePartial === true)
      fail("A complete captured native record is required.", "NATIVE_SOURCE_UNAVAILABLE");
    if (source.checksum !== entity!.properties.sourceChecksum)
      fail(
        "The native source changed since its graph was read. Refresh and preview again.",
        "CONFLICT",
      );
    const before = structuredClone(source.object),
      patch: Record<string, unknown> = { ...intent.fields },
      unsetPaths: string[][] = [];
    for (const key of Object.keys(intent.fields ?? {}))
      if (!["title", "description", "startsOn", "endsOn", "mode"].includes(key))
        fail(`Native field ${key} is not supported by this adapter.`, "NATIVE_CHANGE_UNSUPPORTED");
    const relations: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(intent.relations ?? {})) {
      const targetType = relationTargets[type]![field];
      if (!targetType)
        fail(`Native relation ${type}.${field} is unsupported.`, "NATIVE_CHANGE_UNSUPPORTED");
      if (value === null) {
        unsetPaths.push(["relations", field]);
        continue;
      }
      for (const targetId of Array.isArray(value) ? value : [value])
        if (!sourceEntity(document, targetType!, targetId))
          fail(
            `Referenced ${targetType}/${targetId} is not in this state.`,
            "NATIVE_TARGET_UNAVAILABLE",
          );
      relations[field] = value;
    }
    if (Object.keys(relations).length) patch.relations = relations;
    const after = mergeSourcePatch(before, patch);
    for (const path of unsetPaths)
      if (record(after[path[0]!])) delete (after[path[0]!] as Record<string, unknown>)[path[1]!];
    if (backend) {
      const checked = await backend.previewSource(document.id, type, after);
      if (checked.success !== true)
        fail(
          `Native source validation failed: ${JSON.stringify(checked.errors ?? []).slice(0, 2000)}`,
          "NATIVE_CHANGE_INVALID",
        );
    } else {
      const schema = schemas[type];
      if (!schema)
        fail(
          "The snapshot does not contain this native source schema.",
          "NATIVE_SCHEMA_UNAVAILABLE",
        );
      const validation = new Validator(schema).validate(after);
      if (!validation.valid)
        fail(
          `Captured native schema rejected the change: ${JSON.stringify(validation.errors).slice(0, 2000)}`,
          "NATIVE_CHANGE_INVALID",
        );
    }
    validateScope(document, profile, entity!, after);
    if (!equal(before, after))
      prepared.push({
        entityId: entity!.id,
        sourceType: type,
        sourceId: id,
        expectedChecksum: source.checksum,
        patch,
        before,
        after,
        ...(unsetPaths.length ? { unsetPaths } : {}),
      });
  }
  return prepared;
}
/** Project only the explicit changed fields. No traversal into uncaptured live records. */
export function projectNativePatches(
  document: ModelDocument,
  profile: Profile,
  patches: PreparedNativePatch[],
  sources: Record<string, SourceObject>,
): { document: ModelDocument; sources: Record<string, SourceObject> } {
  const next = structuredClone(document),
    records = structuredClone(sources);
  for (const patch of patches) {
    const entity = next.entities[patch.entityId]!;
    const oldSource = records[patch.entityId];
    if (!oldSource)
      throw new DomainError(
        "NATIVE_SOURCE_UNAVAILABLE",
        "Native projection requires the captured owning record.",
      );
    const checksum = digest({ object: patch.after, body: oldSource.body });
    records[entity.id] = { ...oldSource, object: structuredClone(patch.after), checksum };
    entity.properties.sourceChecksum = checksum;
    if (typeof patch.after.title === "string") entity.label = patch.after.title;
    for (const key of Object.keys(patch.patch))
      if (key !== "relations" && Object.hasOwn(entity.properties, key)) {
        const value = patch.after[key];
        if (value === null || ["string", "number", "boolean"].includes(typeof value))
          entity.properties[key] = value as string | number | boolean | null;
      }
    const beforeRefs = record(patch.before.relations) ? patch.before.relations : {},
      afterRefs = record(patch.after.relations) ? patch.after.relations : {};
    for (const field of [...new Set([...Object.keys(beforeRefs), ...Object.keys(afterRefs)])]) {
      if (equal(beforeRefs[field], afterRefs[field])) continue;
      const local = `rel-${patch.sourceType}-${field}`,
        edgeType = profile.edgeTypes.find(
          (type) => localType(profile, type.id, "relationship") === local,
        );
      if (!edgeType)
        fail(
          `The captured profile lacks native relationship ${local}.`,
          "NATIVE_SCHEMA_UNAVAILABLE",
        );
      const removed = new Set(
        Object.values(next.relationships)
          .filter((edge) => edge.sourceId === entity.id && edge.type === edgeType!.id)
          .map((edge) => edge.id),
      );
      for (const id of removed) {
        delete next.relationships[id];
        if (next.allLayout) delete next.allLayout.edges[id];
      }
      for (const view of Object.values(next.views))
        for (const [id, occurrence] of Object.entries(view.edges))
          if (removed.has(occurrence.relationshipId)) {
            delete view.edges[id];
            if (view.sourceMembership)
              view.sourceMembership.edgeIds = view.sourceMembership.edgeIds.filter(
                (value) => value !== id,
              );
          }
      const raw = afterRefs[field],
        ids = typeof raw === "string" ? [raw] : Array.isArray(raw) ? raw : [];
      for (const id of ids) {
        const targetType = relationTargets[patch.sourceType]?.[field];
        if (!targetType || typeof id !== "string")
          fail("Unsupported native reference field value.");
        const target = sourceEntity(next, targetType!, String(id));
        if (!target) fail(`The referenced ${targetType}/${id} is not captured.`);
        const relation: Relationship = {
          id: nativeEdgeId(patch.sourceType, patch.sourceId, field, targetType!, String(id)),
          type: edgeType!.id,
          sourceId: entity.id,
          targetId: target!.id,
          properties: {},
        };
        const port = entity.ports?.find((port) => port.edgeTypes?.includes(edgeType!.id));
        if (port) relation.sourcePortId = port.id;
        next.relationships[relation.id] = relation;
      }
    }
  }
  return { document: next, sources: records };
}
export function nativeIntentFromRecords(
  entityId: string,
  before: SourceObject,
  after: SourceObject,
): NativePatchIntent {
  const fields: Record<string, unknown> = {},
    relations: Record<string, string | string[] | null> = {};
  for (const key of [...new Set([...Object.keys(before.object), ...Object.keys(after.object)])]) {
    if (equal(before.object[key], after.object[key]) || ["updatedAt"].includes(key)) continue;
    if (key === "relations") {
      const a = sourceRelations(before),
        b = sourceRelations(after);
      for (const field of [...new Set([...Object.keys(a), ...Object.keys(b)])])
        if (!equal(a[field], b[field])) {
          const value = b[field];
          if (
            value !== undefined &&
            typeof value !== "string" &&
            (!Array.isArray(value) || value.some((id) => typeof id !== "string"))
          )
            fail("Unsupported native relationship merge value.");
          relations[field] = value === undefined ? null : (value as string | string[]);
        }
    } else {
      if (after.object[key] === undefined)
        fail("Removing this native scalar field is unsupported.", "NATIVE_CHANGE_UNSUPPORTED");
      fields[key] = after.object[key];
    }
  }
  return {
    entityId,
    ...(Object.keys(fields).length ? { fields } : {}),
    ...(Object.keys(relations).length ? { relations } : {}),
  };
}
