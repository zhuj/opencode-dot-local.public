import { expect, test } from "bun:test";
import {
  domainObjectJsonSchema,
  validateDomainObject,
} from "../../subsystems/domain-objects/schema.ts";
import { composeModelProfile } from "../composition.js";
import { applyOperations, createDocument, parseDocument, validateDocument } from "../domain.js";
import { domainSourceOperations, parseDomainSourceObject } from "../dot-local/domain-sources.js";
import {
  sourceAnnotationFor,
  sourceAnnotationSchema,
  withoutSourceAnnotations,
} from "../dot-local/source-annotations.js";
import { ProfileRegistry, validateProfile } from "../profiles.js";

const registry = new ProfileRegistry();
function fixture() {
  const document = createDocument(
    { id: "semantic-constraints", name: "Constraints" },
    registry.get("universal"),
  );
  return { document, profile: composeModelProfile(document, registry.list()) };
}

test("WBS source and diagram writes reject negative effort while preserving authored zero", () => {
  const { document, profile } = fixture();
  const item = {
    id: "package",
    type: "wbs:work-package",
    label: "Scope",
    properties: { effortHours: -8 },
  };
  expect(() => validateDomainObject("entity", item, profile)).toThrow();
  expect(() =>
    applyOperations(document, profile, [{ kind: "createEntity", entity: item }]),
  ).toThrow();
  document.entities.package = item;
  expect(validateDocument(document, profile)).toContainEqual(
    expect.objectContaining({ code: "invalid_property", elementIds: ["package"] }),
  );
  item.properties.effortHours = 0;
  expect(validateDomainObject("entity", item, profile)).toEqual(item);
  expect(validateDocument(document, profile)).toEqual([]);
  expect(domainObjectJsonSchema("entity", item.type, profile)).toHaveProperty(
    "properties.properties.properties.effortHours.minimum",
    0,
  );
  expect(domainObjectJsonSchema("entity", item.type, profile)).toHaveProperty(
    "properties.properties.properties.effortHours.x-unit",
    "h",
  );
});

test("declaration validation and source codecs agree on dates, references and defaults", () => {
  const custom = validateProfile({
    id: "constraints",
    version: "1.0.0",
    label: "Constraints",
    description: "Test",
    nodeTypes: [
      {
        id: "item",
        label: "Item",
        shape: "rect",
        color: "#333333",
        properties: {
          count: { type: "number", label: "Count", minimum: 0, maximum: 10, integer: true },
          date: { type: "string", label: "Date", format: "date" },
          target: { type: "string", label: "Target", format: "object-reference" },
        },
      },
    ],
    edgeTypes: [],
    constraints: [],
  });
  const valid = {
    id: "a",
    type: "constraints:item",
    label: "A",
    properties: { count: 0, date: "2024-02-29", target: "dot-local://object/project/p" },
  };
  expect(validateDomainObject("entity", valid, custom)).toEqual(valid);
  for (const properties of [
    { count: 1.5 },
    { count: 11 },
    { date: "2026-02-29" },
    { target: "A display title" },
  ])
    expect(() => validateDomainObject("entity", { ...valid, properties }, custom)).toThrow();
  const bad = structuredClone(custom);
  bad.nodeTypes[0]!.properties!.count!.default = -1;
  expect(() => validateProfile(bad)).toThrow();
});

test("relationship assertion metadata survives parsing and partial source edits without changing endpoints", () => {
  const { document, profile } = fixture();
  document.entities.a = { id: "a", type: "concept", label: "A", properties: {} };
  document.entities.b = { id: "b", type: "concept", label: "B", properties: {} };
  const canonicalEdge = {
    id: "link",
    type: "universal:relates",
    sourceId: "a",
    targetId: "b",
    properties: {},
    assertion: {
      origin: "authored",
      reviewState: "proposed",
      qualifiers: [{ predicate: "env:environment", value: { kind: "literal", value: "staging" } }],
      evidence: [{ reference: "https://example.test/evidence", checksum: "abc" }],
    },
  };
  const existing = parseDomainSourceObject("edge:universal:relates", canonicalEdge, profile);
  if (existing.kind !== "relationship") throw new Error("Expected relationship fixture");
  document.relationships.link = existing.object;
  expect(parseDocument(document)).toEqual(document);
  const parsed = parseDomainSourceObject(
    "edge:universal:relates",
    { label: "Observed relationship" },
    profile,
    canonicalEdge,
  );
  const next = applyOperations(document, profile, domainSourceOperations(parsed, document, true));
  expect(next.relationships.link!.assertion).toEqual(document.relationships.link!.assertion);
  expect(next.relationships.link!.sourceId).toBe("a");
  const retracted = applyOperations(next, profile, [
    {
      kind: "updateRelationship",
      relationshipId: "link",
      assertion: {
        ...next.relationships.link!.assertion,
        reviewState: "retracted",
        reason: "Measurement was invalid",
      },
    },
  ]);
  expect(retracted.relationships.link!.assertion?.evidence).toEqual(
    document.relationships.link!.assertion?.evidence,
  );
  const sidecar = sourceAnnotationFor("edge", retracted.relationships.link!);
  expect(sourceAnnotationSchema.parse(sidecar)).toHaveProperty(
    "assertion.reviewState",
    "retracted",
  );
  expect(withoutSourceAnnotations("edge", retracted.relationships.link)).not.toHaveProperty(
    "assertion",
  );
  expect(() =>
    applyOperations(next, profile, [
      {
        kind: "updateRelationship",
        relationshipId: "link",
        assertion: { reviewState: "retracted" },
      },
    ]),
  ).toThrow();
});
