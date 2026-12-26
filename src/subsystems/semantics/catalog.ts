import type {
  NotationEdge,
  NotationNode,
  NotationVocabulary,
  PropertySpec,
  SystemPin,
} from "../base/notation.ts";
import { canonicalObjectType, type SourceTypeIdentity } from "../domain-objects/storage.ts";
import { parseObjectReference } from "../object-reference-values.ts";
import type { AssertionValue } from "./contracts.ts";
import type {
  SemanticCatalog,
  SemanticPredicate,
  SemanticType,
  SubsystemManifest,
} from "./read-contracts.ts";

/** Structural vocabulary input; presentation adapters may add paint and layout fields. */
export interface SemanticTypeOrigin
  extends Pick<SourceTypeIdentity, "id" | "systemId" | "localTypeId"> {
  sourceKind?: "dot-local";
}
export type SemanticNodeType = Omit<NotationNode, "special"> &
  SemanticTypeOrigin & { special?: "annotation" | "view" };
export type SemanticEdgeType = NotationEdge & SemanticTypeOrigin;
export interface SemanticVocabulary extends Omit<NotationVocabulary, "nodeTypes" | "edgeTypes"> {
  nodeTypes: SemanticNodeType[];
  edgeTypes: SemanticEdgeType[];
  systems?: SystemPin[];
  viewTypes?: SemanticTypeOrigin[];
}

export interface NativeSemanticDefinition {
  name: string;
  group: string;
  description: string;
  schemaDigest?: string;
  properties?: Readonly<Record<string, PropertySpec>>;
  relations: readonly {
    path: string;
    targetType: string;
    cardinality: "one" | "many";
    kind: string;
    edgeId?: string;
    sourcePath?: string;
  }[];
}
export const nativePredicateId = (type: string, field: string): string => `native:${type}:${field}`;
export const fieldPredicateId = (type: string, field: string): string => `field:${type}:${field}`;
export const authoredPredicateId = (verb: string): string => `authored:${encodeURIComponent(verb)}`;
export const semanticStatementId = (
  subject: string,
  predicate: string,
  object: AssertionValue,
): string => `statement:${encodeURIComponent(JSON.stringify([subject, predicate, object]))}`;
/** A scalar source field keeps its identity when its value is edited. */
export const semanticFieldId = (subject: string, predicate: string): string =>
  `field:${encodeURIComponent(JSON.stringify([subject, predicate]))}`;

export const isNativeSemanticType = (type: SemanticNodeType | undefined): boolean =>
  type?.sourceKind === "dot-local" || type?.systemId === "dot-local";
const typeId = (type: SemanticNodeType, profile: SemanticVocabulary): string =>
  isNativeSemanticType(type)
    ? (type.localTypeId ?? type.id)
    : canonicalObjectType("entity", { type: type.id }, profile);

function nativeEdgeField(
  edge: SemanticEdgeType,
  profile: SemanticVocabulary,
): { type: string; field: string } | undefined {
  if (edge.sourceKind !== "dot-local") return;
  for (const source of edge.sources) {
    const type = profile.nodeTypes.find((value) => value.id === source);
    if (!type || !isNativeSemanticType(type)) continue;
    const port = type.ports?.find(
      (value) =>
        value.property?.startsWith("relations.") &&
        value.edgeTypes?.some((id) => id === edge.id || id === edge.localTypeId),
    );
    if (port?.property) return { type: typeId(type, profile), field: port.property.slice(10) };
  }
  return;
}

export function buildSemanticCatalog(
  definitions: readonly NativeSemanticDefinition[] = [],
  profiles: readonly SemanticVocabulary[] = [],
  declarations: readonly SemanticVocabulary[] = profiles,
): SemanticCatalog {
  const types = new Map<string, SemanticType>();
  const predicates = new Map<string, SemanticPredicate>();
  const manifests = new Map<string, SubsystemManifest>();
  const manifest = (id: string) => {
    let value = manifests.get(id);
    if (!value) {
      value = {
        id,
        versions: [],
        dependencies: [],
        typeIds: [],
        predicateIds: [],
        viewTypeIds: [],
        sourceKinds: [],
      };
      manifests.set(id, value);
    }
    return value;
  };
  const addType = (type: SemanticType) => {
    types.set(type.id, type);
    const owner = manifest(type.owner);
    owner.typeIds.push(type.id);
    owner.sourceKinds.push(type.sourceKind);
  };
  const addPredicate = (predicate: SemanticPredicate) => {
    predicates.set(predicate.id, predicate);
    manifest(predicate.owner).predicateIds.push(predicate.id);
  };
  const addProperties = (
    id: string,
    owner: string,
    properties: Readonly<Record<string, PropertySpec>> | undefined,
    prefix: string,
  ) => {
    for (const [field, property] of Object.entries(properties ?? {})) {
      if (prefix === "" && field.startsWith("source")) continue;
      addPredicate({
        id: fieldPredicateId(id, field),
        label: property.label,
        owner,
        kind: "field",
        domain: [id],
        range: [property.format === "object-reference" ? "reference" : property.type],
        cardinality: "one",
        sourcePath: `${prefix}${field}`,
        property,
        ...(property.description ? { description: property.description } : {}),
      });
    }
  };
  const nativeRelations = new Map(
    definitions.flatMap((definition) =>
      definition.relations.map((relation) => [relation.edgeId, { definition, relation }] as const),
    ),
  );
  for (const definition of definitions) {
    addType({
      id: definition.name,
      label: definition.name.replaceAll("_", " "),
      owner: definition.group,
      kind: "object",
      sourceKind: "native",
      description: definition.description,
      ...(definition.schemaDigest ? { schemaDigest: definition.schemaDigest } : {}),
    });
    addProperties(definition.name, definition.group, definition.properties, "");
    for (const relation of definition.relations)
      addPredicate({
        id: nativePredicateId(definition.name, relation.path),
        label: relation.path,
        owner: definition.group,
        kind: "relationship",
        domain: [definition.name],
        range: [relation.targetType],
        sourcePath: relation.sourcePath ?? `relations.${relation.path}`,
        cardinality: relation.cardinality,
        relationshipKind: relation.kind,
      });
  }
  for (const profile of profiles) {
    manifest(profile.id).versions.push(profile.version);
    for (const pin of profile.systems ?? [{ id: profile.id, version: profile.version }]) {
      const owner = manifest(pin.id);
      owner.versions.push(pin.version);
      const declared = declarations.find(
        (value) => value.id === pin.id && value.version === pin.version,
      );
      owner.dependencies.push(...(declared?.dependencies ?? []));
    }
    for (const type of profile.nodeTypes) {
      const id = typeId(type, profile);
      const owner =
        definitions.find((item) => item.name === id)?.group ?? type.systemId ?? profile.id;
      if (!types.has(id))
        addType({
          id,
          label: type.label,
          owner,
          kind: isNativeSemanticType(type) ? "object" : "node",
          sourceKind: isNativeSemanticType(type)
            ? "native"
            : type.special === "view" || id === "universal:relation"
              ? "projection"
              : "modeled",
          ...(type.description ? { description: type.description } : {}),
        });
      // The native codec descriptors win over display-only projected fields.
      if (!isNativeSemanticType(type) || !definitions.some((item) => item.name === id))
        addProperties(id, owner, type.properties, isNativeSemanticType(type) ? "" : "properties.");
    }
    for (const edge of profile.edgeTypes) {
      const native = nativeRelations.get(edge.localTypeId ?? edge.id);
      if (edge.sourceKind === "dot-local" && native) continue;
      const sourceField = nativeEdgeField(edge, profile);
      if (sourceField) {
        const owner =
          profile.nodeTypes.find((type) => typeId(type, profile) === sourceField.type)?.systemId ??
          profile.id;
        addPredicate({
          id: nativePredicateId(sourceField.type, sourceField.field),
          label: edge.label,
          owner,
          kind: "relationship",
          domain: [sourceField.type],
          range: edge.targets.map((id) => {
            const type = profile.nodeTypes.find((value) => value.id === id);
            return type ? typeId(type, profile) : id;
          }),
          cardinality: edge.maxOutgoing === 1 ? "one" : "many",
          sourcePath: `relations.${sourceField.field}`,
        });
        continue;
      }
      const id = canonicalObjectType("relationship", { type: edge.id }, profile);
      const owner = edge.systemId ?? profile.id;
      addType({
        id,
        label: edge.label,
        owner,
        kind: "edge",
        sourceKind: edge.sourceKind === "dot-local" ? "native" : "modeled",
      });
      const canonical = (id: string) => {
        const type = profile.nodeTypes.find((value) => value.id === id);
        return type ? typeId(type, profile) : id;
      };
      addPredicate({
        id,
        label: edge.label,
        owner,
        kind: "relationship",
        domain: edge.sources.map(canonical),
        range: edge.targets.map(canonical),
        ...(edge.description ? { description: edge.description } : {}),
      });
      addProperties(id, owner, edge.properties, "properties.");
    }
    const bpmnMembers = profile.nodeTypes.filter(
      (type) => (type.systemId ?? profile.id) === "bpmn" && !!type.properties?.participantId,
    );
    if (bpmnMembers.length)
      addPredicate({
        id: "bpmn:member-of-pool",
        label: "Member of pool",
        owner: "bpmn",
        kind: "relationship",
        domain: bpmnMembers.map((type) => typeId(type, profile)),
        range: ["bpmn:participant"],
        relationshipKind: "membership",
        description:
          "Read-only projection of canonical BPMN scope fields. Includes direct, lane, activity and process provenance; ambiguous scope makes no membership assertion. Edit the BPMN owner fields, never an independent edge.",
      });
    for (const view of profile.viewTypes ?? [])
      manifest(view.systemId ?? profile.id).viewTypeIds.push(
        `${view.systemId ?? profile.id}:${view.localTypeId ?? view.id}`,
      );
  }
  for (const value of manifests.values()) {
    value.typeIds = [...new Set(value.typeIds)].sort();
    value.predicateIds = [...new Set(value.predicateIds)].sort();
    value.viewTypeIds = [...new Set(value.viewTypeIds)].sort();
    value.versions = [...new Set(value.versions)].sort();
    value.sourceKinds = [...new Set(value.sourceKinds)].sort();
    value.dependencies = [
      ...new Map(value.dependencies.map((pin) => [`${pin.id}@${pin.version}`, pin])).values(),
    ].sort((a, b) => a.id.localeCompare(b.id) || a.version.localeCompare(b.version));
  }
  return {
    types: [...types.values()].sort((a, b) => a.id.localeCompare(b.id)),
    predicates: [...predicates.values()].sort((a, b) => a.id.localeCompare(b.id)),
    subsystems: [...manifests.values()].sort((a, b) => a.id.localeCompare(b.id)),
  };
}

export function semanticPropertyValue(
  value: string | number | boolean,
  spec?: PropertySpec,
): AssertionValue {
  if (
    spec?.format === "object-reference" &&
    typeof value === "string" &&
    parseObjectReference(value)
  )
    return { kind: "reference", reference: value };
  const datatype =
    typeof value === "number"
      ? spec?.integer && Number.isSafeInteger(value)
        ? "xsd:integer"
        : "xsd:double"
      : typeof value === "boolean"
        ? "xsd:boolean"
        : spec?.format === "date"
          ? "xsd:date"
          : spec?.format === "date-time"
            ? "xsd:dateTime"
            : spec?.format === "uri"
              ? "xsd:anyURI"
              : "xsd:string";
  return {
    kind: "literal",
    value,
    datatype,
    ...(typeof value === "number" && spec?.unit ? { unit: spec.unit } : {}),
  };
}
