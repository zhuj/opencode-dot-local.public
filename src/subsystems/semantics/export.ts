import type { PropertySpec } from "../base/notation.ts";
import type { AssertionAnnotation, AssertionValue, SemanticAssertion } from "./contracts.ts";

const prefixes: Record<string, string> = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  prov: "http://www.w3.org/ns/prov#",
  skos: "http://www.w3.org/2004/02/skos/core#",
  sh: "http://www.w3.org/ns/shacl#",
  dl: "urn:dot-local:semantic:",
};

export interface SemanticExportOptions {
  /** Required export identity; local dot-local URIs remain scoped to their workspace. */
  namespace: string;
  objects?: readonly { reference: string; type: string; label?: string }[];
}

export const SEMANTIC_NAMESPACE_PATTERN =
  /^(?:https?:\/\/[^/\s<>#?]+(?:[/?][^\s<>#]*)?|urn:[A-Za-z0-9][A-Za-z0-9-]{0,31}:[^\s<>#]+)$/u;

export function isSemanticNamespace(namespace: string): boolean {
  if (namespace.length > 2048 || !SEMANTIC_NAMESPACE_PATTERN.test(namespace)) return false;
  try {
    const parsed = new URL(namespace);
    return parsed.protocol === "urn:" || parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function exporter(namespace: string) {
  if (!isSemanticNamespace(namespace))
    throw new Error("Supply an absolute HTTP(S) or urn workspace namespace without a fragment.");
  const base = /[/:]$/.test(namespace) ? namespace : `${namespace}/`;
  const scoped = (kind: string, value: string) => `${base}${kind}/${encodeURIComponent(value)}`;
  const iri = (value: string, kind = "reference"): string => {
    if (value.startsWith("dot-local:")) return scoped("object", value);
    if (/^(?:https?:|urn:|file:)/.test(value)) return value;
    const colon = value.indexOf(":");
    const prefix = prefixes[value.slice(0, colon)];
    return prefix ? `${prefix}${value.slice(colon + 1)}` : scoped(kind, value);
  };
  const value = (item: AssertionValue): Record<string, unknown> => {
    if (item.kind === "reference") return { "@id": iri(item.reference) };
    if (item.kind === "unknown" || item.kind === "none")
      return { "@type": item.kind === "unknown" ? "dl:UnknownValue" : "dl:NoValue" };
    const literal = {
      "@value": item.value,
      ...(item.language
        ? { "@language": item.language }
        : {
            "@type": iri(
              item.datatype ??
                (typeof item.value === "boolean"
                  ? "xsd:boolean"
                  : typeof item.value === "number"
                    ? "xsd:double"
                    : "xsd:string"),
              "datatype",
            ),
          }),
    };
    return item.unit
      ? { "@type": "dl:Quantity", "rdf:value": literal, "dl:unit": item.unit }
      : literal;
  };
  const annotation = (item: AssertionAnnotation): Record<string, unknown> => ({
    ...(item.origin ? { "dl:origin": item.origin } : {}),
    ...(item.reviewState ? { "dl:reviewState": item.reviewState } : {}),
    ...(item.qualifiers
      ? {
          "dl:qualifier": item.qualifiers.map((qualifier) => ({
            "@type": "dl:Qualifier",
            "dl:predicate": { "@id": iri(qualifier.predicate, "predicate") },
            "dl:value": value(qualifier.value),
          })),
        }
      : {}),
    ...(item.evidence
      ? {
          "dl:evidence": item.evidence.map((evidence) => ({
            "@type": "dl:Evidence",
            "prov:hadPrimarySource": { "@id": iri(evidence.reference) },
            ...(evidence.locator ? { "dl:locator": evidence.locator } : {}),
            ...(evidence.checksum ? { "dl:checksum": evidence.checksum } : {}),
          })),
        }
      : {}),
    ...(item.validFrom
      ? {
          "dl:validFrom": {
            "@value": item.validFrom,
            "@type": item.validFrom.includes("T") ? "xsd:dateTime" : "xsd:date",
          },
        }
      : {}),
    ...(item.validUntil
      ? {
          "dl:validUntil": {
            "@value": item.validUntil,
            "@type": item.validUntil.includes("T") ? "xsd:dateTime" : "xsd:date",
          },
        }
      : {}),
    ...(item.recordedAt
      ? { "prov:generatedAtTime": { "@value": item.recordedAt, "@type": "xsd:dateTime" } }
      : {}),
    ...(item.attributedTo
      ? {
          "prov:wasAttributedTo": {
            "@id": scoped("agent", item.attributedTo),
            "@type": "prov:Agent",
            "rdfs:label": item.attributedTo,
          },
        }
      : {}),
    ...(item.derivedFrom
      ? { "prov:wasDerivedFrom": item.derivedFrom.map((reference) => ({ "@id": iri(reference) })) }
      : {}),
    ...(item.rule
      ? {
          "dl:rule": {
            "@id": scoped("rule-version", JSON.stringify([item.rule.id, item.rule.version])),
            "dl:ruleId": { "@id": iri(item.rule.id, "rule") },
            "dl:version": item.rule.version,
          },
        }
      : {}),
    ...(item.reason ? { "dl:reason": item.reason } : {}),
  });
  return { scoped, iri, value, annotation };
}

/** RDF 1.1 statement reification preserves claims without asserting qualified/proposed triples. */
export function exportSemanticJsonLd(
  statements: readonly (SemanticAssertion & {
    origin?: {
      owner?: string;
      sourceRef?: string;
      path?: string;
      checksum?: string;
      fieldPath?: string;
      modelId?: string;
    };
  })[],
  options: SemanticExportOptions,
): Record<string, unknown> {
  const { scoped, iri, value, annotation } = exporter(options.namespace);
  return {
    "@context": { "@version": 1.1, ...prefixes },
    "@id": scoped("export", "assertions"),
    "dl:exportMode": "assertion-records",
    "@graph": [
      ...(options.objects ?? []).map((object) => ({
        "@id": iri(object.reference),
        "@type": iri(object.type, "type"),
        ...(object.label ? { "rdfs:label": object.label } : {}),
      })),
      ...statements.map((statement) => ({
        "@id": scoped("statement", statement.id),
        "@type": ["rdf:Statement", "prov:Entity"],
        "rdf:subject": { "@id": iri(statement.subject) },
        "rdf:predicate": { "@id": iri(statement.predicate, "predicate") },
        "rdf:object": value(statement.object),
        ...(statement.origin
          ? {
              "dl:sourceObservation": {
                "@type": "prov:Entity",
                ...(statement.origin.sourceRef
                  ? { "prov:hadPrimarySource": { "@id": iri(statement.origin.sourceRef) } }
                  : {}),
                ...(statement.origin.owner ? { "dl:owner": statement.origin.owner } : {}),
                ...(statement.origin.path ? { "dl:sourcePath": statement.origin.path } : {}),
                ...(statement.origin.checksum ? { "dl:checksum": statement.origin.checksum } : {}),
                ...(statement.origin.fieldPath
                  ? { "dl:fieldPath": statement.origin.fieldPath }
                  : {}),
                ...(statement.origin.modelId ? { "dl:modelId": statement.origin.modelId } : {}),
              },
            }
          : {}),
        ...(statement.annotation ? annotation(statement.annotation) : {}),
      })),
    ],
  };
}

export interface ShapeCatalog {
  types: readonly { id: string; kind: string }[];
  predicates: readonly {
    id: string;
    kind: string;
    domain: readonly string[];
    range: readonly string[];
    sourcePath?: string;
    cardinality?: "one" | "many";
    property?: PropertySpec;
  }[];
}

/** A portable subset for normalized entity graphs, plus a shape for exported assertion records. */
export function exportSemanticShapes(
  catalog: ShapeCatalog,
  options: Pick<SemanticExportOptions, "namespace">,
): Record<string, unknown> {
  const { scoped, iri } = exporter(options.namespace);
  const shapes = catalog.types
    .filter((type) => type.kind !== "edge")
    .map((type) => ({
      "@id": scoped("shape", type.id),
      "@type": "sh:NodeShape",
      "sh:targetClass": { "@id": iri(type.id, "type") },
      "sh:property": catalog.predicates
        .filter((predicate) => predicate.domain.includes(type.id))
        .map((predicate) => {
          const property = predicate.property;
          return {
            "sh:path": { "@id": iri(predicate.id, "predicate") },
            ...(predicate.cardinality === "one" ? { "sh:maxCount": 1 } : {}),
            ...(property?.required ? { "sh:minCount": 1 } : {}),
            ...(property?.minimum !== undefined ? { "sh:minInclusive": property.minimum } : {}),
            ...(property?.maximum !== undefined ? { "sh:maxInclusive": property.maximum } : {}),
            ...(property?.minLength !== undefined ? { "sh:minLength": property.minLength } : {}),
            ...(property?.maxLength !== undefined ? { "sh:maxLength": property.maxLength } : {}),
            ...(property?.unit ? { "dl:unit": property.unit } : {}),
            ...(property?.type === "enum" ? { "sh:in": { "@list": property.options ?? [] } } : {}),
            ...(property?.type === "number"
              ? { "sh:datatype": { "@id": property.integer ? "xsd:integer" : "xsd:double" } }
              : property?.type === "boolean"
                ? { "sh:datatype": { "@id": "xsd:boolean" } }
                : property?.format === "object-reference"
                  ? { "sh:nodeKind": { "@id": "sh:IRI" } }
                  : property?.type === "string" || property?.type === "enum"
                    ? {
                        "sh:datatype": {
                          "@id":
                            property.format === "date"
                              ? "xsd:date"
                              : property.format === "date-time"
                                ? "xsd:dateTime"
                                : "xsd:string",
                        },
                      }
                    : predicate.kind === "relationship"
                      ? {
                          "sh:nodeKind": { "@id": "sh:IRI" },
                          ...(predicate.range.length
                            ? {
                                "sh:or": {
                                  "@list": predicate.range.map((target) => ({
                                    "sh:class": { "@id": iri(target, "type") },
                                  })),
                                },
                              }
                            : {}),
                        }
                      : {}),
          };
        }),
    }));
  return {
    "@context": { "@version": 1.1, ...prefixes },
    "@id": scoped("export", "shapes"),
    "dl:limitations":
      "Entity shapes describe normalized source graphs. Assertion-record exports preserve claims by reification and do not assert those entity properties. Cross-field, topology, lifecycle and evidence rules remain authoritative runtime validations; this export does not execute SHACL or inference.",
    "@graph": [
      ...shapes,
      {
        "@id": scoped("shape", "Assertion"),
        "@type": "sh:NodeShape",
        "sh:targetClass": { "@id": "rdf:Statement" },
        "sh:property": ["rdf:subject", "rdf:predicate", "rdf:object"].map((path) => ({
          "sh:path": { "@id": path },
          "sh:minCount": 1,
          "sh:maxCount": 1,
          ...(path === "rdf:predicate" ? { "sh:nodeKind": { "@id": "sh:IRI" } } : {}),
        })),
      },
    ],
  };
}
