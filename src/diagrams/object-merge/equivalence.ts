import { DomainError, type Entity, type ModelDocument, type Profile } from "../contracts.js";
import { dotLocalTypeOrigin } from "../dot-local/catalog.js";
import { isRelationObjectType } from "../relation-object-identity.js";
import { resolveEntityAlias } from "./aliases.js";
import type {
  CanonicalObjectType,
  EquivalenceClass,
  EquivalenceOptions,
  EquivalentMergeGroup,
} from "./contracts.js";
import { compareIds } from "./values.js";

export function canonicalObjectType(
  document: ModelDocument,
  profile: Profile,
  entity: Entity,
): CanonicalObjectType {
  const definition = profile.nodeTypes.find((type) => type.id === entity.type);
  const localTypeId = definition?.localTypeId ?? entity.type;
  let systemId = definition?.systemId ?? profile.id;
  const sourceKind =
    definition?.sourceKind === "dot-local" ||
    (typeof entity.properties.sourceType === "string" &&
      typeof entity.properties.sourceId === "string")
      ? "dot-local"
      : "modeled";
  if (sourceKind === "dot-local" && systemId === "dot-local")
    systemId = dotLocalTypeOrigin(localTypeId).systemId ?? systemId;
  const version =
    (document.systems ?? [document.profile]).find((pin) => pin.id === systemId)?.version ??
    (profile.id === systemId ? profile.version : undefined);
  const key = JSON.stringify([sourceKind, systemId, version ?? "", localTypeId]);
  return {
    key,
    systemId,
    ...(version ? { version } : {}),
    localTypeId,
    sourceKind,
    typeId: entity.type,
  };
}

export function equivalenceRelationshipTypes(profile: Profile): Set<string> {
  return new Set(
    profile.edgeTypes.filter((type) => type.universalKind === "is-the-same").map((type) => type.id),
  );
}

export class EquivalenceComponents {
  private parents = new Map<string, string>();
  constructor(ids: readonly string[]) {
    for (const id of ids) this.parents.set(id, id);
  }
  find(id: string): string {
    const parent = this.parents.get(id);
    if (parent === undefined)
      throw new DomainError(
        "OBJECT_NOT_FOUND",
        `Object ${id} is not active in this model.`,
        [],
        404,
      );
    let root = parent;
    while (this.parents.get(root) !== root) root = this.parents.get(root)!;
    let current = id;
    while (current !== root) {
      const next = this.parents.get(current)!;
      this.parents.set(current, root);
      current = next;
    }
    return root;
  }
  join(a: string, b: string): boolean {
    const left = this.find(a),
      right = this.find(b);
    if (left === right) return false;
    this.parents.set(
      compareIds(left, right) < 0 ? right : left,
      compareIds(left, right) < 0 ? left : right,
    );
    return true;
  }
}

export function equivalenceClasses(
  document: ModelDocument,
  profile: Profile,
  options: EquivalenceOptions = {},
): EquivalenceClass[] {
  const ids = Object.keys(document.entities).sort(compareIds);
  const components = new EquivalenceComponents(ids),
    types = equivalenceRelationshipTypes(profile);
  const relationships = Object.values(document.relationships)
    .filter(
      (edge) =>
        types.has(edge.type) &&
        Object.hasOwn(document.entities, edge.sourceId) &&
        Object.hasOwn(document.entities, edge.targetId),
    )
    .sort((a, b) => compareIds(a.id, b.id));
  for (const edge of relationships) components.join(edge.sourceId, edge.targetId);
  const selected = options.memberId ? resolveEntityAlias(document, options.memberId) : undefined;
  if (selected && !Object.hasOwn(document.entities, selected))
    throw new DomainError(
      "OBJECT_NOT_FOUND",
      `Object ${options.memberId} has no active survivor.`,
      [],
      404,
    );
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const root = components.find(id);
    const members = groups.get(root) ?? [];
    members.push(id);
    groups.set(root, members);
  }
  const byClass = new Map<string, string[]>();
  for (const edge of relationships) {
    const root = components.find(edge.sourceId);
    const entries = byClass.get(root) ?? [];
    entries.push(edge.id);
    byClass.set(root, entries);
  }
  return [...groups]
    .filter(([root, members]) =>
      selected
        ? root === components.find(selected)
        : options.includeSingletons || members.length > 1,
    )
    .sort(([a], [b]) => compareIds(a, b))
    .map(([root, memberIds]) => {
      const members = memberIds.map((id) => ({
        id,
        label: document.entities[id]!.label,
        type: document.entities[id]!.type,
        canonicalType: canonicalObjectType(document, profile, document.entities[id]!),
      }));
      const typed = new Map<string, EquivalentMergeGroup>();
      for (const member of members) {
        if (
          isRelationObjectType(
            profile.nodeTypes.find((type) => type.id === member.type),
            profile.id,
          )
        )
          continue;
        const group = typed.get(member.canonicalType.key) ?? {
          canonicalType: member.canonicalType,
          memberIds: [],
        };
        group.memberIds.push(member.id);
        typed.set(member.canonicalType.key, group);
      }
      return {
        id: `equivalence:${root}`,
        memberIds,
        members,
        relationshipIds: byClass.get(root) ?? [],
        mergeGroups: [...typed.values()]
          .filter((group) => group.memberIds.length > 1)
          .sort((a, b) => compareIds(a.canonicalType.key, b.canonicalType.key)),
      };
    });
}
