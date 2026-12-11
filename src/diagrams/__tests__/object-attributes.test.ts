import assert from "node:assert/strict";
import test from "node:test";
import {
  flexCardTypeOperations,
  objectAttributeOperations,
} from "../client/object-attribute-edits.js";
import { DomainError, type FlexCardType, type ObjectMetadata } from "../contracts.js";
import { applyOperations, createDocument, parseDocument, validateDocument } from "../domain.js";
import { orphanAnnotationFlexDiagnostics } from "../dot-local/source-annotations.js";
import { restoreOperations } from "../editing.js";
import {
  changedNativeFlexCardDiagnostics,
  flexCardSchema,
  flexCardTypeSchema,
  validateFlexCard,
} from "../flex-cards.js";
import { cloneJsonValue } from "../json-values.js";
import { objectMetadataSchema, objectTagsSchema } from "../object-attributes.js";
import { makePreparedChange, parsePreparedChange } from "../prepared-changes.js";
import { ProfileRegistry } from "../profiles.js";
import { parseQueryData, stringifyQueryData } from "../query-codec.js";

const profile = new ProfileRegistry().get("mindmap");
const empty = () =>
  createDocument({ id: "attributes", name: "Attributes", profileId: profile.id }, profile);
const definition: FlexCardType = {
  nodeTypes: ["topic"],
  schema: {
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    properties: {
      score: { $ref: "#/definitions/score" },
      notes: { type: "array", items: { type: ["string", "null"] } },
    },
    required: ["score"],
    additionalProperties: false,
    definitions: { score: { type: "integer", minimum: 0, maximum: 5, default: 1 } },
  },
};
const withCard = () =>
  applyOperations(empty(), profile, [
    { kind: "setFlexCardType", typeName: "Risk assessment", definition },
    {
      kind: "createEntity",
      entity: {
        id: "a",
        type: "topic",
        label: "A",
        properties: {},
        flex: [{ type: "Risk assessment", card: { score: 3, notes: ["review", null] } }],
      },
    },
  ]);

test("attributes preserve arbitrary nested JSON keys and string-map tags through domain parsing", () => {
  const metadata = JSON.parse(
    '{"__proto__":{"value":2},"constructor":{"nested key.文":[null,false,0,"x"]}}',
  ) as ObjectMetadata;
  const tags = JSON.parse('{"__proto__":"literal","space key":"Unicode 文","a.b":"dot"}') as Record<
    string,
    string
  >;
  assert.deepEqual(objectMetadataSchema.parse(metadata), metadata);
  assert.deepEqual(objectTagsSchema.parse(tags), tags);
  const document = applyOperations(empty(), profile, [
    {
      kind: "createEntity",
      entity: { id: "a", type: "topic", label: "A", properties: {}, metadata, tags },
    },
  ]);
  const read = parseDocument(JSON.parse(JSON.stringify(document)));
  assert.deepEqual(read.entities.a.metadata, metadata);
  assert.deepEqual(read.entities.a.tags, tags);
  assert.equal(Object.getPrototypeOf(read.entities.a.metadata), Object.prototype);
  assert.equal(({} as Record<string, unknown>).value, undefined);
});

test("JSON and YAML card payloads describe the same value without coercion or key loss", () => {
  const value = JSON.parse(
    '{"__proto__":{"safe":true},"date":"2026-11-27","list":[null,false,0,"01"]}',
  ) as ObjectMetadata;
  for (const format of ["json", "yaml"] as const)
    assert.deepEqual(parseQueryData(stringifyQueryData(value, format), format), value);
  assert.throws(() => cloneJsonValue({ bad: Infinity }));
  assert.throws(() => cloneJsonValue({ bad: new Date() }));
  const cycle: Record<string, unknown> = {};
  cycle.cycle = cycle;
  assert.throws(() => cloneJsonValue(cycle));
  assert.throws(() => objectTagsSchema.parse({ flag: true }));
});

test("the shared interpreter enforces local refs and composition without inserting defaults", () => {
  assert.deepEqual(flexCardTypeSchema.parse(definition), definition);
  const good = { type: "Risk assessment", card: { score: 2, notes: [null] } };
  assert.deepEqual(validateFlexCard(good, definition), []);
  const missing = { type: "Risk assessment", card: {} };
  assert(validateFlexCard(missing, definition).some((message) => message.includes("score")));
  assert.deepEqual(missing.card, {});
  assert(validateFlexCard({ type: "Risk assessment", card: { score: 8 } }, definition).length);
  assert(
    validateFlexCard({ type: "Risk assessment", card: { score: 2, extra: true } }, definition)
      .length,
  );
  const conditional: FlexCardType = {
    schema: {
      type: "object",
      properties: { kind: { enum: ["small", "large"] }, value: { type: "number" } },
      required: ["kind", "value"],
      if: { properties: { kind: { const: "large" } } },
      // biome-ignore lint/suspicious/noThenProperty: JSON Schema conditional keyword, not a thenable
      then: { properties: { value: { minimum: 10 } } },
    },
  };
  assert(
    validateFlexCard({ type: "conditional", card: { kind: "large", value: 3 } }, conditional)
      .length,
  );
  assert.deepEqual(
    validateFlexCard({ type: "conditional", card: { kind: "small", value: 3 } }, conditional),
    [],
  );
});

test("unsupported schema dialects, refs, formats, malformed schemas and cycles fail clearly", () => {
  for (const schema of [
    { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object" },
    { $ref: "https://example.test/schema" },
    { $ref: "#/missing" },
    { $ref: "#" },
    { type: "object", required: 3 },
    { type: "string", format: "unavailable-format" },
    { type: "object", unevaluatedProperties: false },
  ])
    assert.equal(flexCardTypeSchema.safeParse({ schema }).success, false, JSON.stringify(schema));
});

test("type bindings and schema changes validate existing cards as one atomic domain batch", () => {
  const document = withCard();
  const rejects = (code: string) => (error: unknown) =>
    error instanceof DomainError && error.details.some((issue) => issue.code === code);
  assert.throws(
    () =>
      applyOperations(document, profile, [
        { kind: "removeFlexCardType", typeName: "Risk assessment" },
      ]),
    rejects("unknown_flex_type"),
  );
  assert.throws(
    () =>
      applyOperations(document, profile, [
        {
          kind: "setFlexCardType",
          typeName: "Risk assessment",
          definition: {
            ...definition,
            schema: { type: "object", properties: { score: { maximum: 1 } } },
          },
        },
      ]),
    rejects("invalid_flex_card"),
  );
  assert.throws(
    () =>
      applyOperations(document, profile, [
        {
          kind: "setFlexCardType",
          typeName: "Risk assessment",
          definition: { ...definition, nodeTypes: [], edgeTypes: ["parent"] },
        },
      ]),
    rejects("flex_type_binding"),
  );
  assert.equal(document.entities.a.flex![0].card.score, 3);
  const removed = applyOperations(document, profile, [
    { kind: "removeFlexCardType", typeName: "Risk assessment" },
    { kind: "updateEntity", entityId: "a", flex: null },
  ]);
  assert.equal(removed.flexCardTypes, undefined);
  assert.equal(removed.entities.a.flex, undefined);
});

test("attribute replacements and registry edits undo exactly without shallow metadata merges", () => {
  const original = withCard();
  const changed = applyOperations(original, profile, [
    {
      kind: "updateEntity",
      entityId: "a",
      metadata: { nested: { a: 1, b: 2 } },
      tags: { owner: "team" },
      flex: [{ type: "Risk assessment", card: { score: 4 } }],
    },
    { kind: "setFlexCardType", typeName: "free", definition: { schema: { type: "object" } } },
  ]);
  const replaced = applyOperations(changed, profile, [
    { kind: "updateEntity", entityId: "a", metadata: { nested: { a: 9 } }, tags: null },
  ]);
  assert.deepEqual(replaced.entities.a.metadata, { nested: { a: 9 } });
  assert.equal(replaced.entities.a.tags, undefined);
  const restored = applyOperations(
    replaced,
    profile,
    restoreOperations(replaced, original, profile),
  );
  assert.deepEqual(restored.entities, original.entities);
  assert.deepEqual(restored.flexCardTypes, original.flexCardTypes);
});

test("the inspector plans whole-field edits and validates registry changes before saving", () => {
  const original = withCard();
  const before = JSON.stringify(original);
  const operations = objectAttributeOperations(
    original,
    profile,
    { kind: "entity", id: "a" },
    {
      metadata: { nested: [false, null] },
      tags: { category: "reviewed" },
      flex: original.entities.a.flex,
    },
  );
  assert.deepEqual(operations, [
    {
      kind: "updateEntity",
      entityId: "a",
      metadata: { nested: [false, null] },
      tags: { category: "reviewed" },
    },
  ]);
  assert.equal(JSON.stringify(original), before);
  assert.deepEqual(
    objectAttributeOperations(
      original,
      profile,
      { kind: "entity", id: "a" },
      { flex: original.entities.a.flex },
    ),
    [],
  );
  assert.throws(
    () =>
      objectAttributeOperations(
        original,
        profile,
        { kind: "entity", id: "a" },
        { tags: ["wrong representation"] },
      ),
    { code: "invalid_attributes" },
  );
  assert.throws(() => flexCardTypeOperations(original, profile, {}), {
    code: "invalid_flex_cards",
  });
  assert.deepEqual(flexCardTypeOperations(original, profile, original.flexCardTypes), []);
});

test("card schema versions default to one and mismatched versions are rejected explicitly", () => {
  assert.deepEqual(
    validateFlexCard({ type: "Risk assessment", card: { score: 1 } }, definition),
    [],
  );
  assert.deepEqual(
    validateFlexCard(
      { type: "Risk assessment", schemaVersion: 2, card: { score: 1 } },
      { ...definition, version: 2 },
    ),
    [],
  );
  assert.match(
    validateFlexCard(
      { type: "Risk assessment", schemaVersion: 2, card: { score: 1 } },
      definition,
    )[0],
    /version 2.*version 1/,
  );
  assert.equal(flexCardSchema.safeParse({ type: "x", schemaVersion: 0, card: {} }).success, false);
  assert.equal(flexCardTypeSchema.safeParse({ ...definition, version: 1.5 }).success, false);
});

test("native foreign cards remain visible and unvalidated while edited cards need an applicable definition", () => {
  const nativeProfile = {
    ...profile,
    nodeTypes: profile.nodeTypes.map((type) => ({ ...type, sourceKind: "dot-local" as const })),
  };
  const source = applyOperations(empty(), nativeProfile, [
    {
      kind: "createEntity",
      entity: {
        id: "native",
        type: "topic",
        label: "Native",
        properties: {},
        flex: [{ type: "foreign", schemaVersion: 2, card: { nested: { b: 2, a: 1 } } }],
      },
    },
  ]);
  const diagnostics = validateDocument(source, nativeProfile);
  assert(
    diagnostics.some(
      (issue) => issue.code === "unvalidated_native_flex_card" && issue.severity === "warning",
    ),
  );
  assert(!diagnostics.some((issue) => issue.severity === "error"));
  const before = source.entities.native;
  assert.deepEqual(
    changedNativeFlexCardDiagnostics(before, {
      ...before,
      flex: [{ ...before.flex![0], card: { nested: { a: 1, b: 2 } } }],
    }),
    [],
  );
  assert.deepEqual(changedNativeFlexCardDiagnostics(before, { ...before, flex: [] }), []);
  const changed = { ...before, flex: [{ ...before.flex![0], card: { score: 3 } }] };
  assert.equal(changedNativeFlexCardDiagnostics(before, changed)[0].code, "unknown_flex_type");
  assert.deepEqual(
    changedNativeFlexCardDiagnostics(before, changed, { foreign: { ...definition, version: 2 } }),
    [],
  );
  assert.equal(
    changedNativeFlexCardDiagnostics(before, changed, {
      foreign: { ...definition, version: 2, nodeTypes: [] },
    })[0].code,
    "flex_type_binding",
  );
  assert.deepEqual(
    objectAttributeOperations(
      source,
      nativeProfile,
      { kind: "entity", id: before.id },
      { metadata: { edited: true }, flex: before.flex },
    ),
    [{ kind: "updateEntity", entityId: before.id, metadata: { edited: true } }],
  );
  assert.throws(
    () =>
      objectAttributeOperations(
        source,
        nativeProfile,
        { kind: "entity", id: before.id },
        { flex: changed.flex },
      ),
    { code: "invalid_flex_cards" },
  );
  const registered = applyOperations(source, nativeProfile, [
    {
      kind: "setFlexCardType",
      typeName: "foreign",
      definition: { version: 2, schema: { type: "object" } },
    },
  ]);
  assert.throws(
    () =>
      applyOperations(registered, nativeProfile, [
        { kind: "removeFlexCardType", typeName: "foreign" },
      ]),
    { code: "invalid_flex_cards" },
  );
});

test("retained orphan edge cards guard registry edits and prepared summaries identify card definitions", () => {
  const document = empty();
  const operations = [
    { kind: "setFlexCardType" as const, typeName: "Risk assessment", definition },
  ];
  const next = applyOperations(document, profile, operations);
  const record = makePreparedChange(
    "a".repeat(64),
    document.id,
    { document, checksum: "b".repeat(64) },
    { document: next, checksum: "c".repeat(64) },
    {
      expectedRevision: document.revision,
      expectedChecksum: "b".repeat(64),
      operations,
    },
    profile,
  );
  assert.equal(record.changeSet.summary.totalChanges, 1);
  assert.deepEqual(record.changeSet.summary.changes, [
    { kind: "flexCardType", action: "create", id: "Risk assessment" },
  ]);
  assert.deepEqual(parsePreparedChange(JSON.stringify(record)), record);
  const annotations = [
    {
      id: "unavailable-edge",
      kind: "edge" as const,
      flex: [{ type: "Risk assessment", card: { score: 1 } }],
    },
  ];
  assert.equal(
    orphanAnnotationFlexDiagnostics(next, document, annotations)[0].code,
    "orphan_flex_card_type",
  );
  assert.deepEqual(orphanAnnotationFlexDiagnostics(next, next, annotations), []);
});
