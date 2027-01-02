import type {
  AllViewLayout,
  Diagnostic,
  DiagramView,
  Entity,
  Profile,
  Relationship,
} from "./contracts.js";
import { relationshipCaption } from "./projections.js";
import {
  isRelationObjectId,
  isRelationObjectType,
  relationObjectId,
  relationObjectSourceId,
} from "./relation-object-identity.js";

export {
  isRelationObjectId,
  isRelationObjectType,
  relationObjectId,
  relationObjectSourceId,
} from "./relation-object-identity.js";

type RelationObjectSources = {
  readonly relationships: Readonly<Record<string, Relationship>>;
  readonly entities: Readonly<Record<string, Entity>>;
  readonly profile: Pick<Profile, "id" | "nodeTypes" | "edgeTypes">;
};

/** Resolve only explicitly used, absent pointers; unrelated edits do not scan or expand edges. */
export function projectRequestedRelationObjects(
  input: RelationObjectSources,
  objectIds: readonly string[],
): Entity[] {
  const requested = new Set(
    objectIds.filter((id) => isRelationObjectId(id) && !Object.hasOwn(input.entities, id)),
  );
  if (!requested.size) return [];
  const relationships = Object.values(input.relationships).filter((edge) =>
    requested.has(relationObjectId(edge.id)),
  );
  if (!relationships.length) return [];
  return projectRelationObjects({
    ...input,
    requestedRelationshipIds: relationships.map((edge) => edge.id),
  }).entities.filter((entity) => requested.has(entity.id));
}

/**
 * A relationship may be the endpoint of another relationship. Its node shape is
 * a read projection of that edge's identity, emitted only when referenced or placed.
 * Cyclic references are finite: IDs are computed directly, never recursively.
 * Unavailable backing edges propagate through dependants without fabricating objects.
 */
export function projectRelationObjects(
  input: RelationObjectSources & {
    readonly views?: Readonly<Record<string, Pick<DiagramView, "nodes">>>;
    readonly allLayout?: Pick<AllViewLayout, "nodes" | "nodeHints">;
    /** Guarded write preparation may request an endpoint before its first link exists. */
    readonly requestedRelationshipIds?: readonly string[];
  },
): { entities: Entity[]; issues: Diagnostic[]; unavailableRelationshipIds: string[] } {
  const { relationships, entities, profile } = input;
  const objects: Entity[] = [];
  const issues: Diagnostic[] = [];
  const report = (
    code: string,
    message: string,
    elementIds: string[],
    severity: Diagnostic["severity"] = "warning",
  ) => issues.push({ code, message, elementIds, severity });
  const type = profile.nodeTypes.find((type) => isRelationObjectType(type, profile.id));
  const byObjectId = new Map(
    Object.values(relationships).map((edge) => [relationObjectId(edge.id), edge.id]),
  );
  const requested = new Set(input.requestedRelationshipIds ?? []);
  const dependants = new Map<string, Set<string>>();
  const unavailable = new Set<string>();
  for (const edge of Object.values(relationships)) {
    for (const endpoint of [edge.sourceId, edge.targetId]) {
      const target = byObjectId.get(endpoint);
      if (target) {
        requested.add(target);
        const values = dependants.get(target) ?? new Set<string>();
        values.add(edge.id);
        dependants.set(target, values);
      } else if (!entities[endpoint] || isRelationObjectId(endpoint)) {
        unavailable.add(edge.id);
        if (isRelationObjectId(endpoint))
          report(
            "RELATION_OBJECT_TARGET_MISSING",
            "A relationship refers to a missing relationship source; its source is retained for repair.",
            [edge.id, endpoint],
          );
      }
    }
  }
  const pending = [...unavailable];
  for (let index = 0; index < pending.length; index++) {
    for (const dependant of dependants.get(pending[index]!) ?? []) {
      if (unavailable.has(dependant)) continue;
      unavailable.add(dependant);
      pending.push(dependant);
    }
  }
  for (const view of Object.values(input.views ?? {}))
    for (const node of Object.values(view.nodes ?? {})) {
      const id = byObjectId.get(node.entityId);
      if (id) requested.add(id);
    }
  for (const objectId of new Set([
    ...Object.keys(input.allLayout?.nodes ?? {}),
    ...Object.keys(input.allLayout?.nodeHints ?? {}),
  ])) {
    const id = byObjectId.get(objectId);
    if (id) requested.add(id);
  }
  for (const id of requested) {
    const edge = relationships[id];
    if (!edge || unavailable.has(id)) {
      report(
        "RELATION_OBJECT_SOURCE_UNAVAILABLE",
        "A relationship object has a missing or incomplete backing relationship; its source and view references are retained.",
        [relationObjectId(id), id],
      );
      continue;
    }
    if (!type) {
      report(
        "RELATION_OBJECT_TYPE_MISSING",
        "The relation-object presentation is unavailable in this model vocabulary.",
        [id],
      );
      continue;
    }
    const objectId = relationObjectId(id);
    const existing = entities[objectId];
    if (
      existing &&
      (!isRelationObjectType(
        profile.nodeTypes.find((type) => type.id === existing.type),
        profile.id,
      ) ||
        relationObjectSourceId(existing) !== id)
    ) {
      report(
        "RELATION_OBJECT_IDENTITY_CONFLICT",
        "A canonical relation-object identity is occupied by another object.",
        [objectId, id],
        "error",
      );
      continue;
    }
    if (relationships[objectId]) {
      report(
        "RELATION_OBJECT_IDENTITY_CONFLICT",
        "A canonical relation-object identity is occupied by a relationship.",
        [objectId, id],
        "error",
      );
      continue;
    }
    objects.push({
      id: objectId,
      type: type.id,
      label: relationshipCaption(
        edge,
        profile.edgeTypes.find((type) => type.id === edge.type),
        profile.id,
      ).slice(0, 256),
      properties: { relationshipId: id },
    });
  }
  return { entities: objects, issues, unavailableRelationshipIds: [...unavailable] };
}
