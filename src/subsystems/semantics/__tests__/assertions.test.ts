import { expect, test } from "bun:test";
import { memoryObject } from "../../../../test/helpers/memory-fixture.ts";
import { createMemoryRegistry } from "../../memory/registry.ts";
import type { SemanticAssertion } from "../contracts.ts";
import { exportSemanticJsonLd, exportSemanticShapes } from "../export.ts";
import { semanticAssertionsSchema } from "../schemas.ts";

const assertion: SemanticAssertion = {
  id: "latency",
  subject: "dot-local://object/node%3Aarchimate4%3AapplicationComponent/api",
  predicate: "ops:p95Latency",
  object: { kind: "literal", value: 180, datatype: "xsd:double", unit: "ms" },
  annotation: {
    origin: "authored",
    reviewState: "proposed",
    qualifiers: [{ predicate: "ops:environment", value: { kind: "literal", value: "staging" } }],
    evidence: [
      {
        reference: "https://example.test/load-test",
        locator: "run-1",
        checksum: "source-checksum",
      },
    ],
    validFrom: "2026-11-29",
    validUntil: "2026-11-30",
  },
};

test("native memory and diagram assertion schemas preserve typed values and reject ambiguous claims", () => {
  const registry = createMemoryRegistry();
  const object = memoryObject({ assertions: [assertion] });
  expect(registry.encode("memory", registry.decode("memory", object))).toEqual(object);
  for (const candidate of [
    { ...assertion, subject: "Payment API" },
    { ...assertion, object: { kind: "literal", value: "unknown", unit: "ms" } },
    { ...assertion, object: { kind: "literal", value: 180, datatype: "xsd:string" } },
    { ...assertion, object: { kind: "literal", value: 180, datatype: "xsd:anyURI" } },
    { ...assertion, object: { kind: "literal", value: "Name", datatype: "rdf:langString" } },
    { ...assertion, annotation: { reviewState: "retracted" } },
    { ...assertion, annotation: { origin: "inferred" } },
    { ...assertion, annotation: { validFrom: "2026-11-30", validUntil: "2026-11-29" } },
  ]) {
    expect(semanticAssertionsSchema.safeParse([candidate]).success).toBe(false);
    expect(() => registry.decode("memory", memoryObject({ assertions: [candidate] }))).toThrow();
  }
  expect(semanticAssertionsSchema.safeParse([assertion, assertion]).success).toBe(false);
  for (const object of [
    { kind: "unknown" },
    { kind: "none" },
    { kind: "literal", value: 0 },
    { kind: "literal", value: "Name", datatype: "rdf:langString", language: "en" },
  ])
    expect(semanticAssertionsSchema.safeParse([{ ...assertion, object }]).success).toBe(true);
});

test("JSON-LD preserves conditions and source snapshots without asserting timeless triples", () => {
  const source = {
    ...assertion,
    origin: {
      sourceRef: "dot-local://memory/benchmark",
      checksum: "revision-1",
      fieldPath: "assertions.latency",
    },
  };
  const first = exportSemanticJsonLd([source], { namespace: "urn:workspace:one:" });
  const second = exportSemanticJsonLd([source], { namespace: "urn:workspace:two:" });
  const graph = first["@graph"] as Record<string, unknown>[];
  expect(first["@context"]).toHaveProperty("@version", 1.1);
  expect(graph[0]).toHaveProperty("rdf:object.dl:unit", "ms");
  expect(graph[0]).toHaveProperty("dl:qualifier.0.dl:value.@value", "staging");
  expect(graph[0]).toHaveProperty("dl:evidence.0.dl:checksum", "source-checksum");
  expect(graph[0]).toHaveProperty("dl:sourceObservation.dl:checksum", "revision-1");
  expect(graph[0]).not.toHaveProperty("ops:p95Latency");
  expect(graph[0]?.["@id"]).not.toBe((second["@graph"] as Record<string, unknown>[])[0]?.["@id"]);
  expect(() => exportSemanticJsonLd([source], { namespace: "relative/path" })).toThrow();
  expect(() => exportSemanticJsonLd([source], { namespace: "http:///" })).toThrow();
  expect(() => exportSemanticJsonLd([source], { namespace: "https://:" })).toThrow();
  expect(() => exportSemanticJsonLd([source], { namespace: "urn:missing-namespace" })).toThrow();
});

test("SHACL export carries declared bounds and states its runtime validation limits", () => {
  const shapes = exportSemanticShapes(
    {
      types: [{ id: "wbs:work-package", kind: "node" }],
      predicates: [
        {
          id: "wbs:effortHours",
          kind: "field",
          domain: ["wbs:work-package"],
          range: ["number"],
          cardinality: "one",
          property: { type: "number", label: "Effort", minimum: 0, unit: "h" },
        },
      ],
    },
    { namespace: "urn:workspace:one:" },
  );
  const graph = shapes["@graph"] as Record<string, unknown>[];
  expect(graph[0]).toHaveProperty("sh:property.0.sh:minInclusive", 0);
  expect(graph[0]).toHaveProperty("sh:property.0.sh:maxCount", 1);
  expect(shapes["dl:limitations"]).toContain("do not assert");
});
