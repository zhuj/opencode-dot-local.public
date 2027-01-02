import { mergeSourcePatch } from "../../subsystems/domain-objects/patch.ts";
import {
  domainObjectJsonSchema,
  domainObjectSchema,
  validateDomainObject,
} from "../../subsystems/domain-objects/schema.ts";
import {
  canonicalObjectType,
  domainSourceDirectory,
  domainSourceOwner,
  sourceTypeDefinition,
} from "../../subsystems/domain-objects/storage.ts";
import { referenceSourceTypePattern } from "../../subsystems/object-references.ts";
import type {
  EdgeType,
  Entity,
  ModelDocument,
  NodeType,
  Operation,
  Profile,
  Relationship,
} from "../contracts.js";
import { DomainError } from "../contracts.js";
import { parseChangeSet } from "../domain.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import { relationObjectId } from "../relation-object-identity.js";
import { viewReferenceId } from "../view-references.js";
import { isDotLocalSourceType } from "./catalog.js";
import type { SourceObject, SourceTypeSummary } from "./storage-contracts.js";
import type { ParsedFile } from "./transaction-preparation.js";
import { VIEW_SOURCE_TYPE, viewSourceObjects } from "./view-sources.js";

/** Source namespaces distinguish nodes from edges without changing their identities. */
export const sourceTypePattern = referenceSourceTypePattern;
export const isDomainSourceType = (value: string): boolean => /^(?:node|edge):/.test(value);
export const isAuthoredSourceType = (value: string): boolean =>
  value === VIEW_SOURCE_TYPE || isDomainSourceType(value);

export interface DomainSourceDefinition extends SourceTypeSummary {
  kind: "entity" | "relationship";
  canonicalType: string;
  definition: NodeType | EdgeType;
}

/** The mounted notation supplies field descriptions; the domain owns each source. */
export function domainSourceDefinitions(profile: Profile): DomainSourceDefinition[] {
  return (["entity", "relationship"] as const).flatMap((kind) =>
    (kind === "entity" ? profile.nodeTypes : profile.edgeTypes)
      .filter(
        (definition) =>
          !isDotLocalSourceType(definition) &&
          !isLegacyStructreeType(definition) &&
          !("special" in definition && definition.special === "view") &&
          !(
            kind === "entity" &&
            canonicalObjectType(kind, { type: definition.id }, profile) === "universal:relation"
          ),
      )
      .map((definition) => {
        const directory = domainSourceDirectory(kind, { type: definition.id }, profile);
        const owner = domainSourceOwner(kind, { type: definition.id }, profile);
        const sharedGroup = kind === "entity" ? "objects" : "relations";
        const qualified = canonicalObjectType(kind, { type: definition.id }, profile);
        return {
          name: `${kind === "entity" ? "node" : "edge"}:${qualified}`,
          directory,
          description: definition.description ?? `${definition.label} shared by every view.`,
          group: owner === "shared" ? sharedGroup : owner,
          kind,
          canonicalType: qualified,
          definition,
        };
      }),
  );
}

export function domainSourceDefinition(type: string, profile: Profile): DomainSourceDefinition {
  const matches = domainSourceDefinitions(profile).filter((definition) => definition.name === type);
  if (matches.length !== 1)
    throw new DomainError(
      matches.length ? "AMBIGUOUS_SOURCE_TYPE" : "UNKNOWN_SOURCE_TYPE",
      "Unknown or ambiguous domain source type.",
      [],
      400,
    );
  return matches[0];
}

/** The file payload is authoritative, including records currently hidden by a view. */
export function domainSourceObjects(
  files: readonly ParsedFile[],
  profile: Profile,
): SourceObject[] {
  const definitions = domainSourceDefinitions(profile);
  const objects = files.flatMap((file) => {
    if (file.kind !== "entity" && file.kind !== "relationship") return [];
    if (!file.data || typeof file.data !== "object" || Array.isArray(file.data)) return [];
    const object = file.data as Record<string, unknown>;
    const definition = definitions.find(
      (item) =>
        item.kind === file.kind &&
        (item.definition.id === object.type || item.canonicalType === object.type),
    );
    if (!definition) return [];
    const semantic = { ...structuredClone(object), type: definition.canonicalType };
    if (file.kind === "entity") {
      const node = semantic as unknown as Entity;
      if (node.ports)
        node.ports = node.ports.map(({ side: _side, offset: _offset, ...port }) => ({
          ...port,
          ...(port.edgeTypes
            ? {
                edgeTypes: port.edgeTypes.map((type) =>
                  canonicalObjectType("relationship", { type }, profile),
                ),
              }
            : {}),
        })) as Entity["ports"];
      if (definition.canonicalType.startsWith("estimation:") && node.properties)
        delete node.properties.side;
    }
    return [
      {
        type: definition.name,
        id: file.key,
        entityId: file.kind === "relationship" ? relationObjectId(file.key) : file.key,
        object: semantic,
        body: "",
        path: file.path,
        checksum: file.checksum,
        partial: false,
      },
    ];
  });
  const modelId = files.find((file) => file.kind === "config")?.key;
  return [...objects, ...(modelId ? viewSourceObjects(files, modelId) : [])];
}

export function domainSourceSchema(
  type: string,
  profile: Profile,
  document: ModelDocument,
  storageId: string,
): Record<string, unknown> {
  const source = domainSourceDefinition(type, profile);
  const definition = source.definition;
  const schema = domainObjectJsonSchema(source.kind, source.canonicalType, profile);
  const properties = schema.properties as Record<string, Record<string, unknown>>;
  const semanticProperties = properties.properties.properties as Record<
    string,
    Record<string, unknown>
  >;
  properties.properties.default = {};
  for (const [name, property] of Object.entries(definition.properties ?? {})) {
    if (!semanticProperties[name]) continue;
    semanticProperties[name].title = property.label;
    if (property.default !== undefined) semanticProperties[name].default = property.default;
  }
  const targets: Record<string, unknown> = {};
  const slots =
    source.kind === "entity"
      ? Object.fromEntries(
          ((definition as NodeType).ports ?? []).map((port) => [
            port.id,
            {
              id: port.id,
              label: port.label,
              direction: port.direction,
              ...(port.property === undefined ? {} : { property: port.property }),
              ...(port.edgeTypes === undefined
                ? {}
                : {
                    edgeTypes: port.edgeTypes.map((edgeType) =>
                      canonicalObjectType("relationship", { type: edgeType }, profile),
                    ),
                  }),
            },
          ]),
        )
      : {};
  if (source.kind === "relationship") {
    const edge = definition as EdgeType;
    for (const [field, allowed] of [
      ["sourceId", edge.sources],
      ["targetId", edge.targets],
    ] as const) {
      const acceptsViews = profile.nodeTypes.some(
        (type) => type.special === "view" && allowed.includes(type.id),
      );
      const ids = [
        ...new Set([
          ...Object.values(document.entities)
            .filter((entity) => allowed.includes(entity.type))
            .map((entity) => entity.id),
          ...(acceptsViews
            ? Object.values(document.views).map((view) => viewReferenceId(storageId, view.id))
            : []),
        ]),
      ].sort();
      if (!acceptsViews && ids.length && ids.length <= 200) properties[field].enum = ids;
      // Another model in the same scope may own a view, so view-capable fields also accept an exact ID.
      targets[field] = {
        type: "node",
        cardinality: "one",
        ids: ids.slice(0, 200),
        truncated: acceptsViews || ids.length > 200,
      };
    }
  }
  return {
    ...schema,
    title: definition.label,
    "x-studio": {
      storageId,
      type,
      targets,
      slots,
      sourceOfTruth: "filesystem",
      bodySupported: false,
      immutablePaths: ["id", "type"],
      immutableReason: {
        id: "A source identity remains stable across views.",
        type: "The subsystem schema owns the source type.",
      },
      note: "This object is shared by every view. Source updates preserve omitted fields and merge nonempty maps; explicit empty maps or lists clear their field. Relationships use stable object IDs; geometry is saved only in views.",
    },
  };
}

/** A nonempty port patch addresses identities, not the complete list another editor may know. */
function patchPorts(previous: unknown, patch: unknown): unknown {
  if (!Array.isArray(previous) || !Array.isArray(patch) || patch.length === 0) return patch;
  const edits = new Map<string, Record<string, unknown>>();
  for (const port of patch) {
    if (!port || typeof port !== "object" || Array.isArray(port) || typeof port.id !== "string")
      throw new DomainError(
        "INVALID_SOURCE",
        "Every port patch requires a stable port ID.",
        [],
        400,
      );
    if (edits.has(port.id))
      throw new DomainError("INVALID_SOURCE", "Expected unique port IDs.", [], 400);
    edits.set(port.id, port);
  }
  const merged = previous.map((port) => {
    if (!port || typeof port !== "object" || Array.isArray(port) || typeof port.id !== "string")
      return port;
    const edit = edits.get(port.id);
    if (!edit) return port;
    edits.delete(port.id);
    return mergeSourcePatch(port, edit);
  });
  return [...merged, ...edits.values()];
}

function patchDomainObject(
  previous: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged = mergeSourcePatch(previous, patch);
  if (Object.hasOwn(patch, "ports")) merged.ports = patchPorts(previous.ports, patch.ports);
  return merged;
}

/**
 * Validate a complete create or a partial update against its complete source schema.
 * The writer supplies the freshly observed source after checking its checksum.
 * Only the transaction uses local type IDs; stored sources remain qualified.
 */
export function parseDomainSourceObject(
  type: string,
  input: unknown,
  profile: Profile,
  previous?: Record<string, unknown>,
):
  | { kind: "entity"; object: Entity; canonicalType: string }
  | { kind: "relationship"; object: Relationship; canonicalType: string } {
  const source = domainSourceDefinition(type, profile);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new DomainError(
      "INVALID_SOURCE",
      "Supply a source object or an explicit field patch.",
      [],
      400,
    );
  const patch = input as Record<string, unknown>;
  if (
    (Object.hasOwn(patch, "type") || previous === undefined) &&
    patch.type !== source.canonicalType
  )
    throw new DomainError(
      "SOURCE_TYPE_IMMUTABLE",
      "Use the canonical object type from its source schema.",
      [],
      400,
    );
  if (previous && Object.hasOwn(patch, "id") && patch.id !== previous.id)
    throw new DomainError("SOURCE_ID_IMMUTABLE", "A source edit must preserve its ID.", [], 400);
  let canonical: { type: string };
  try {
    const candidate = previous ? patchDomainObject(previous, patch) : patch;
    domainObjectSchema(source.kind, source.canonicalType, profile).parse(candidate);
    canonical = validateDomainObject(source.kind, candidate as { type: string }, profile);
  } catch (error) {
    throw new DomainError(
      "INVALID_SOURCE",
      error instanceof Error ? error.message : "The source does not match its domain schema.",
      [],
      400,
    );
  }
  const object = { ...canonical, type: source.definition.id };
  if (source.kind === "entity")
    for (const port of (object as Entity).ports ?? []) {
      if (port.side === undefined) port.side = "right";
      if (port.edgeTypes)
        port.edgeTypes = port.edgeTypes.map(
          (type) => sourceTypeDefinition("relationship", type, profile)?.id ?? type,
        );
    }
  const operation = parseChangeSet({
    expectedRevision: 0,
    expectedChecksum: "0".repeat(64),
    operations: [
      source.kind === "entity"
        ? { kind: "createEntity", entity: object }
        : { kind: "createRelationship", relationship: object },
    ],
  }).operations[0];
  const value =
    operation.kind === "createEntity"
      ? operation.entity
      : operation.kind === "createRelationship"
        ? operation.relationship
        : undefined;
  if (!value) throw new DomainError("INVALID_SOURCE", "The source is not a node or relationship.");
  return operation.kind === "createEntity"
    ? { kind: "entity", object: operation.entity, canonicalType: source.canonicalType }
    : { kind: "relationship", object: value as Relationship, canonicalType: source.canonicalType };
}

/** Source patches use ordinary domain operations and retain namespaces they do not address. */
export function domainSourceOperations(
  parsed: ReturnType<typeof parseDomainSourceObject>,
  document: ModelDocument,
  replace: boolean,
): Operation[] {
  const next = parsed.object;
  if (!replace)
    return parsed.kind === "entity"
      ? [{ kind: "createEntity", entity: parsed.object }]
      : [{ kind: "createRelationship", relationship: parsed.object }];
  const previous =
    parsed.kind === "entity" ? document.entities[next.id] : document.relationships[next.id];
  if (!previous) throw new DomainError("NOT_FOUND", "The domain source is unavailable.", [], 404);
  if (previous.type !== next.type)
    throw new DomainError(
      "SOURCE_TYPE_IMMUTABLE",
      "A source edit must preserve its type.",
      [],
      400,
    );
  const merged = patchDomainObject(
    previous as unknown as Record<string, unknown>,
    next as unknown as Record<string, unknown>,
  );
  const common = {
    properties: next.properties,
    // Missing keys in a nonempty properties patch belong to another caller.
    // Clearing the map is explicit; legacy presentation remains view-owned.
    ...(Object.keys(next.properties).length === 0
      ? {
          unsetProperties: Object.keys(previous.properties).filter(
            (key) => !(parsed.canonicalType.startsWith("estimation:") && key === "side"),
          ),
        }
      : {}),
    ...(Object.hasOwn(merged, "metadata")
      ? { metadata: merged.metadata as Entity["metadata"] }
      : {}),
    ...(Object.hasOwn(merged, "tags") ? { tags: merged.tags as Entity["tags"] } : {}),
    ...(Object.hasOwn(merged, "flex") ? { flex: merged.flex as Entity["flex"] } : {}),
  };
  if (parsed.kind === "entity")
    return [
      { kind: "updateEntity", entityId: next.id, label: parsed.object.label, ...common },
      ...(Object.hasOwn(merged, "ports")
        ? [
            {
              kind: "setEntityPorts" as const,
              entityId: next.id,
              ports: (merged.ports as NonNullable<Entity["ports"]>).map((port) => {
                const old = (previous as Entity).ports?.find(
                  (candidate) => candidate.id === port.id,
                );
                return {
                  ...port,
                  ...(old
                    ? {
                        side: old.side,
                        ...(old.offset === undefined ? {} : { offset: old.offset }),
                      }
                    : {}),
                };
              }),
            },
          ]
        : []),
    ];
  return [
    {
      kind: "updateRelationship",
      relationshipId: next.id,
      ...common,
      ...(Object.hasOwn(merged, "assertion")
        ? { assertion: merged.assertion as Relationship["assertion"] }
        : {}),
      sourceId: parsed.object.sourceId,
      targetId: parsed.object.targetId,
      ...(Object.hasOwn(merged, "sourcePortId")
        ? { sourcePortId: merged.sourcePortId as string }
        : {}),
      ...(Object.hasOwn(merged, "targetPortId")
        ? { targetPortId: merged.targetPortId as string }
        : {}),
      ...(Object.hasOwn(merged, "label") ? { label: merged.label as string } : {}),
    },
  ];
}
