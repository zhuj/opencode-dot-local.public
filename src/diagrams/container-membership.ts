import { CLASS_OWNERSHIP_EDGES } from "../subsystems/class/vocabulary.ts";
import { DATA_TYPE_OWNERSHIP_EDGES } from "../subsystems/data-type/vocabulary.ts";
import { ER_OWNERSHIP_EDGES } from "../subsystems/er/vocabulary.ts";
import { SEQUENCE_OWNERSHIP_EDGES } from "../subsystems/sequence/vocabulary.ts";
import type { EdgeType, Relationship } from "./contracts.js";
import { dotLocalCatalog } from "./dot-local/catalog.js";

const ownership = new Map<string, ReadonlySet<string>>([
  ["class", new Set(CLASS_OWNERSHIP_EDGES)],
  ["data-type", new Set(DATA_TYPE_OWNERSHIP_EDGES)],
  ["er", new Set(ER_OWNERSHIP_EDGES)],
  ["sequence", new Set(SEQUENCE_OWNERSHIP_EDGES)],
  ["planning", new Set(["contains"])],
  ["mindmap", new Set(["parent"])],
  ["wbs", new Set(["decomposes"])],
  ["estimation", new Set(["parent-of"])],
]);
const nativeSystems = new Set([
  "dot-local",
  "structree",
  "memory",
  "progress",
  "tasks",
  "project-sources",
]);
const sourceRelations = new Map(
  dotLocalCatalog.definitions.flatMap((definition) =>
    definition.relations.map(
      (relation) => [relation.edgeId, { kind: relation.kind, system: definition.group }] as const,
    ),
  ),
);
const safeParts = new Set(["organizes", "decomposesInto", "containsStage", "includes"]);

export function isNativeContainerRelation(type: EdgeType, fallbackSystemId = ""): boolean {
  const system =
    type.systemId ?? (type.id.includes(":") ? type.id.split(":")[0] : fallbackSystemId);
  return type.sourceKind === "dot-local" || nativeSystems.has(system ?? "");
}

/** Ownership is vocabulary data, not a guess from a label, icon, palette group,
 * or arrow marker. The returned end is the owner, never the member. */
export function containerRelationOwner(
  type: EdgeType | undefined,
  relation: Relationship,
  fallbackSystemId = "",
  sourceIsContainer = false,
): "source" | "target" | undefined {
  if (!type || relation.sourceId === relation.targetId) return;
  const kind = type.localTypeId ?? type.id.split(":").at(-1) ?? type.id;
  const system =
    type.systemId ?? (type.id.includes(":") ? type.id.split(":")[0] : fallbackSystemId);
  // Generated integration bridges retain native source provenance, but their
  // explicit modeled identity is not a dot-local registry slot name.
  if (system === "integration" && kind === "queued-in") return "target";
  if (isNativeContainerRelation(type, fallbackSystemId)) {
    if (type.containment) return type.containment;
    // Source slots point member → owner. Historical pins have no runtime
    // containment metadata, so consult their frozen descriptors exactly.
    const source = sourceRelations.get(kind);
    if (
      source &&
      (source.kind === "contains" || source.kind === "owns") &&
      (type.sourceKind === "dot-local" || system === "dot-local" || system === source.system)
    )
      return "target";
    if (
      kind === "rel-work_item-parent" &&
      (system === "progress" ||
        system === "dot-local" ||
        (type.sourceKind === "dot-local" && source?.system === "progress"))
    )
      return "target";
    return;
  }
  if (system === "use-case" && kind === "in-scope") return "target";
  if (
    system === "class" &&
    kind === "association" &&
    (relation.properties.aggregation === "shared" ||
      relation.properties.aggregation === "composite")
  )
    return relation.properties.aggregateEnd === "target" ? "target" : "source";
  if (ownership.get(system ?? "")?.has(kind)) return "source";
  if (["safe", "safe-core", "safe-ai"].includes(system ?? "") && safeParts.has(kind))
    return "source";
  if (kind === "composition" || kind === "aggregation") return "source";
  if (kind === "member-of" || kind === "context-member-of") return "target";
  if (kind === "contains" && sourceIsContainer) return "source";
}
