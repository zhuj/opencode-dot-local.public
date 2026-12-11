import {
  DomainError,
  type Entity,
  type Operation,
  type Profile,
  type Relationship,
} from "../contracts.js";
import { assertSafeId } from "../storage.js";
import {
  type EvolutionParameter,
  type EvolutionValues,
  isNativeEntity,
  isNativeRelationship,
  type RecipeContext,
} from "./contracts.js";

export function fail(message: string, code = "MODEL_CHANGE_INVALID"): never {
  throw new DomainError(code, message, [], 422);
}
export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export function textValue(values: EvolutionValues, key: string, optional = false): string {
  const value = values[key];
  if (optional && (value === undefined || value === "")) return "";
  if (typeof value !== "string" || !value.trim() || value.length > 2000)
    fail(`Supply ${key} as nonempty text.`);
  return (value as string).trim();
}
export function idValue(values: EvolutionValues, key: string): string {
  const id = textValue(values, key);
  assertSafeId(id);
  return id;
}
export function localType(
  profile: Profile,
  id: string,
  kind: "entity" | "relationship" = "entity",
): string {
  const type = (kind === "entity" ? profile.nodeTypes : profile.edgeTypes).find(
    (type) => type.id === id,
  );
  return type?.localTypeId ?? id.slice(id.lastIndexOf(":") + 1);
}
export function typeId(
  profile: Profile,
  local: string,
  system: string,
  kind: "entity" | "relationship" = "entity",
): string {
  const types = (kind === "entity" ? profile.nodeTypes : profile.edgeTypes).filter(
    (type) =>
      localType(profile, type.id, kind) === local &&
      ((type.systemId ?? profile.id) === system ||
        (system === "archimate" && (type.systemId ?? profile.id).startsWith("archimate"))),
  );
  if (types.length !== 1)
    fail(
      `The profile does not expose one unambiguous ${system} ${local} type.`,
      "MODEL_CHANGE_TYPE_UNAVAILABLE",
    );
  return types[0]!.id;
}
export function node(context: RecipeContext, id: string, types?: string[]): Entity {
  const entity = context.document.entities[id];
  if (!entity) fail(`Object ${id} is unavailable.`, "MODEL_CHANGE_OBJECT_MISSING");
  if (types && !types.includes(localType(context.profile, entity!.type)))
    fail(`Object ${id} must have one of these types: ${types.join(", ")}.`);
  return entity!;
}
export function edge(context: RecipeContext, id: string, types?: string[]): Relationship {
  const relation = context.document.relationships[id];
  if (!relation) fail(`Relationship ${id} is unavailable.`, "MODEL_CHANGE_OBJECT_MISSING");
  if (types && !types.includes(localType(context.profile, relation!.type, "relationship")))
    fail(`Relationship ${id} must have one of these types: ${types.join(", ")}.`);
  if (isNativeRelationship(relation!, context.profile))
    fail(
      "Change this relationship through the owning native source field.",
      "NATIVE_SOURCE_EDIT_REQUIRED",
    );
  return relation!;
}
export function modeled(entity: Entity): void {
  if (isNativeEntity(entity))
    fail(
      "This operation requires an authored semantic object. Use the owning native source adapter for a native record.",
      "NATIVE_SOURCE_EDIT_REQUIRED",
    );
}
export function unused(context: RecipeContext, id: string): void {
  assertSafeId(id);
  if (
    Object.hasOwn(context.document.entities, id) ||
    Object.hasOwn(context.document.relationships, id)
  )
    fail(`Identity ${id} already exists.`);
}
export function nativeReference(entity: Entity, sourceType: string): string {
  if (
    !isNativeEntity(entity) ||
    entity.properties.sourceType !== sourceType ||
    entity.properties.sourcePartial === true
  )
    fail(`Select a complete native ${sourceType} record.`, "NATIVE_SOURCE_EDIT_REQUIRED");
  return String(entity.properties.sourceId);
}
export const objectParameter = (
  id: string,
  label: string,
  types: string[],
  required = true,
): EvolutionParameter => ({ id, label, kind: "object", objectKind: "entity", types, required });
export const relationParameter = (
  id: string,
  label: string,
  types: string[],
  required = false,
): EvolutionParameter => ({
  id,
  label,
  kind: "object",
  objectKind: "relationship",
  types,
  required,
});
export const stringParameter = (id: string, label: string): EvolutionParameter => ({
  id,
  label,
  kind: "string",
  required: true,
  maxLength: 200,
});
export const occurrenceParameters: EvolutionParameter[] = [
  {
    id: "viewHandling",
    label: "Existing view connections",
    kind: "select",
    default: "map-existing",
    options: [
      {
        value: "map-existing",
        label: "Use unique existing endpoint occurrences; require mappings when ambiguous",
      },
      {
        value: "remove-connections",
        label: "Remove affected connections from views; retain semantic relationships",
      },
    ],
    description:
      "A replacement must already appear uniquely in a view, or have an explicit occurrence mapping. Removing a connection never deletes its model relationship.",
  },
  {
    id: "occurrenceMappings",
    label: "Explicit view occurrence mappings",
    kind: "mapping",
    default: [],
    mapping: {
      fields: ["viewId", "occurrenceId", "sourceOccurrenceId", "targetOccurrenceId", "remove"],
    },
    description:
      "Each row names a view and existing connection occurrence, then its replacement source/target occurrence IDs, or remove:true.",
  },
];
export interface EndpointMapping {
  relationshipId: string;
  sourceId?: string;
  targetId?: string;
  remove?: boolean;
}
export function endpointMappings(
  context: RecipeContext,
  values: EvolutionValues,
  key = "mappings",
): EndpointMapping[] {
  const rows = values[key] ?? [];
  if (!Array.isArray(rows) || rows.length > 1000)
    fail(`${key} must be an array of at most 1000 explicit mappings.`);
  const seen = new Set<string>();
  return (rows as unknown[]).map((row) => {
    if (!record(row) || typeof row.relationshipId !== "string")
      fail("Each endpoint mapping requires a relationshipId.");
    const item = row as Record<string, unknown>,
      relationshipId = String(item.relationshipId);
    edge(context, relationshipId);
    if (seen.has(relationshipId)) fail(`Relationship ${relationshipId} is mapped twice.`);
    seen.add(relationshipId);
    for (const key of Object.keys(item))
      if (!["relationshipId", "sourceId", "targetId", "remove"].includes(key))
        fail(`Unknown mapping field ${key}.`);
    if (item.remove !== undefined && typeof item.remove !== "boolean")
      fail("Mapping remove must be boolean.");
    for (const end of ["sourceId", "targetId"] as const)
      if (item[end] !== undefined && (typeof item[end] !== "string" || !item[end]))
        fail(`${end} must be an explicit object ID.`);
    if (item.remove !== true && item.sourceId === undefined && item.targetId === undefined)
      fail(`Choose endpoints or explicit removal for ${relationshipId}.`);
    return item as unknown as EndpointMapping;
  });
}
export function mappingOperations(
  context: RecipeContext,
  mappings: EndpointMapping[],
  newIds: string[] = [],
): Operation[] {
  return mappings.map((mapping) => {
    if (mapping.remove)
      return { kind: "deleteRelationship", relationshipId: mapping.relationshipId };
    for (const id of [mapping.sourceId, mapping.targetId])
      if (id && !newIds.includes(id)) node(context, id);
    return {
      kind: "updateRelationship",
      relationshipId: mapping.relationshipId,
      ...(mapping.sourceId ? { sourceId: mapping.sourceId, sourcePortId: null } : {}),
      ...(mapping.targetId ? { targetId: mapping.targetId, targetPortId: null } : {}),
    };
  });
}
export function requireIncidentMappings(
  context: RecipeContext,
  removed: string[],
  mappings: EndpointMapping[],
): void {
  const gone = new Set(removed),
    mapped = new Map(mappings.map((mapping) => [mapping.relationshipId, mapping]));
  for (const relationship of Object.values(context.document.relationships)) {
    if (!gone.has(relationship.sourceId) && !gone.has(relationship.targetId)) continue;
    const mapping = mapped.get(relationship.id);
    if (!mapping)
      fail(
        `Map or remove every incident relationship before removing an object: ${relationship.id}.`,
        "MODEL_CHANGE_MAPPING_REQUIRED",
      );
    if (
      !mapping.remove &&
      (gone.has(mapping.sourceId ?? relationship.sourceId) ||
        gone.has(mapping.targetId ?? relationship.targetId))
    )
      fail(
        `Mapping ${relationship.id} still refers to an object being removed.`,
        "MODEL_CHANGE_MAPPING_REQUIRED",
      );
  }
}
/** Presentation choices are explicit; ambiguous occurrences never get a guessed target. */
export function reconcileChangedOccurrences(
  context: RecipeContext,
  operations: Operation[],
  values: EvolutionValues,
): Operation[] {
  const result = operations.filter((operation) => operation.kind !== "deleteEntity"),
    rows = values.occurrenceMappings ?? [];
  if (!Array.isArray(rows) || rows.length > 2000 || rows.some((row) => !record(row)))
    fail("Occurrence mappings must be a bounded array of objects.");
  const mappings = new Map<string, Record<string, unknown>>();
  for (const row of rows as Record<string, unknown>[]) {
    if (typeof row.viewId !== "string" || typeof row.occurrenceId !== "string")
      fail("Occurrence mapping requires viewId and occurrenceId.");
    const key = `${row.viewId}\0${row.occurrenceId}`;
    if (mappings.has(key)) fail("An occurrence has more than one mapping.");
    if (!context.document.views[String(row.viewId)]?.edges[String(row.occurrenceId)])
      fail("The mapped connection occurrence is unavailable.");
    mappings.set(key, row);
  }
  const used = new Set<string>();
  for (const operation of operations) {
    if (operation.kind !== "updateRelationship") continue;
    const original = context.document.relationships[operation.relationshipId];
    if (!original) continue;
    const sourceId = operation.sourceId ?? original.sourceId,
      targetId = operation.targetId ?? original.targetId;
    if (sourceId === original.sourceId && targetId === original.targetId) continue;
    for (const view of Object.values(context.document.views))
      for (const occurrence of Object.values(view.edges)) {
        if (occurrence.relationshipId !== original.id) continue;
        const key = `${view.id}\0${occurrence.id}`,
          mapping = mappings.get(key);
        if (mapping) used.add(key);
        if (values.viewHandling === "remove-connections" || mapping?.remove === true) {
          result.push({ kind: "removeOccurrence", viewId: view.id, occurrenceId: occurrence.id });
          continue;
        }
        const choose = (entityId: string, old: string, field: string): string => {
          if (mapping?.[field] !== undefined) {
            const candidate = view.nodes[String(mapping[field])];
            if (!candidate || candidate.entityId !== entityId)
              fail(`Occurrence mapping ${view.id}/${occurrence.id} must refer to ${entityId}.`);
            return candidate!.id;
          }
          if (view.nodes[old]?.entityId === entityId) return old;
          const candidates = Object.values(view.nodes).filter((node) => node.entityId === entityId);
          if (candidates.length !== 1)
            fail(
              `View ${view.name} needs an explicit occurrence mapping for ${original.id} to ${entityId}, or choose removal of affected view connections.`,
              "MODEL_CHANGE_OCCURRENCE_MAPPING_REQUIRED",
            );
          return candidates[0]!.id;
        };
        const sourceOccurrenceId = choose(
          sourceId,
          occurrence.sourceOccurrenceId,
          "sourceOccurrenceId",
        );
        const targetOccurrenceId = choose(
          targetId,
          occurrence.targetOccurrenceId,
          "targetOccurrenceId",
        );
        result.push(
          { kind: "removeOccurrence", viewId: view.id, occurrenceId: occurrence.id },
          {
            kind: "addEdgeOccurrence",
            viewId: view.id,
            occurrence: {
              id: occurrence.id,
              relationshipId: original.id,
              sourceOccurrenceId,
              targetOccurrenceId,
              routeMode: "auto",
              routingPoints: [],
            },
          },
        );
      }
  }
  for (const key of mappings.keys())
    if (!used.has(key)) fail("An occurrence mapping does not refer to a changed relationship.");
  return [...result, ...operations.filter((operation) => operation.kind === "deleteEntity")];
}
export function validateValues(
  parameters: EvolutionParameter[],
  raw: EvolutionValues,
): EvolutionValues {
  if (!record(raw)) fail("Recipe parameters must be an object.");
  for (const key of Object.keys(raw))
    if (!parameters.some((parameter) => parameter.id === key))
      fail(`Unknown recipe parameter ${key}.`);
  const values: EvolutionValues = {};
  for (const parameter of parameters) {
    const value = raw[parameter.id] ?? parameter.default;
    if (value === undefined || value === "") {
      if (parameter.required) fail(`${parameter.label} is required.`);
      continue;
    }
    if (
      ["object", "string", "select"].includes(parameter.kind) &&
      (typeof value !== "string" || value.length > (parameter.maxLength ?? 2000))
    )
      fail(`${parameter.label} must be text.`);
    if (parameter.kind === "select" && !parameter.options?.some((option) => option.value === value))
      fail(`${parameter.label} has an unsupported choice.`);
    if (parameter.kind === "boolean" && typeof value !== "boolean")
      fail(`${parameter.label} must be boolean.`);
    if (
      parameter.kind === "number" &&
      (typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < (parameter.min ?? -Infinity) ||
        value > (parameter.max ?? Infinity))
    )
      fail(`${parameter.label} is out of range.`);
    if (
      (parameter.kind === "objects" || parameter.kind === "mapping") &&
      (!Array.isArray(value) || value.length > 2000)
    )
      fail(`${parameter.label} must be a bounded array.`);
    if (
      parameter.kind === "objects" &&
      (value as unknown[]).some((item) => typeof item !== "string")
    )
      fail(`${parameter.label} must contain object IDs.`);
    values[parameter.id] = structuredClone(value);
  }
  return values;
}
