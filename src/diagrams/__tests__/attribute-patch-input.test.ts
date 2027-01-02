import assert from "node:assert/strict";
import test from "node:test";
import { nativeAttributeUpdate, nativeAttributeValues } from "../client/native-attribute-save.js";
import {
  type AttributeTarget,
  objectAttributeOperations,
  parseObjectAttributePatch,
} from "../client/object-attribute-edits.js";
import { applyOperations, createDocument } from "../domain.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import { ProfileRegistry } from "../profiles.js";

const profile = new ProfileRegistry().get("mindmap");
const attributes = {
  metadata: { subsystem: { retained: true } },
  tags: { owner: "architecture" },
  flex: [{ type: "assessment", card: { score: 3 } }],
};

function fixture() {
  return applyOperations(
    createDocument(
      { id: "attribute-patches", name: "Attribute patches", profileId: profile.id },
      profile,
    ),
    profile,
    [
      {
        kind: "setFlexCardType",
        typeName: "assessment",
        definition: { schema: { type: "object" } },
      },
      {
        kind: "createEntity",
        entity: {
          id: "a",
          type: "topic",
          label: "A",
          properties: {},
          ...structuredClone(attributes),
        },
      },
      { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
      {
        kind: "createRelationship",
        relationship: {
          id: "edge",
          type: "parent",
          sourceId: "a",
          targetId: "b",
          properties: {},
          ...structuredClone(attributes),
        },
      },
    ],
  );
}

const targets: AttributeTarget[] = [
  { kind: "entity", id: "a" },
  { kind: "relationship", id: "edge" },
];

test("partial inspector edits preserve unsupplied fields on nodes and relationships", () => {
  const original = fixture();
  const before = structuredClone(original);
  for (const target of targets) {
    assert.deepEqual(objectAttributeOperations(original, profile, target, {}), []);
    const operations = objectAttributeOperations(original, profile, target, {
      metadata: { reviewed: true },
    });
    assert.deepEqual(operations, [
      {
        ...(target.kind === "entity"
          ? { kind: "updateEntity", entityId: target.id }
          : { kind: "updateRelationship", relationshipId: target.id }),
        metadata: { reviewed: true },
      },
    ]);
    const changed = applyOperations(original, profile, operations);
    const object =
      target.kind === "entity" ? changed.entities[target.id] : changed.relationships[target.id];
    assert.deepEqual(
      object.metadata,
      { reviewed: true },
      "supplied attributes remain deliberate whole-field replacements",
    );
    assert.deepEqual(object.tags, attributes.tags);
    assert.deepEqual(object.flex, attributes.flex);
  }
  assert.deepEqual(original, before);
});

test("explicit null, empty maps and empty card lists clear only their named fields", () => {
  const original = fixture();
  for (const target of targets) {
    const clearTags = objectAttributeOperations(original, profile, target, { tags: null });
    assert.deepEqual(clearTags, [
      {
        ...(target.kind === "entity"
          ? { kind: "updateEntity", entityId: target.id }
          : { kind: "updateRelationship", relationshipId: target.id }),
        tags: null,
      },
    ]);
    const cleared = applyOperations(original, profile, clearTags);
    const object =
      target.kind === "entity" ? cleared.entities[target.id] : cleared.relationships[target.id];
    assert.equal(object.tags, undefined);
    assert.deepEqual(object.metadata, attributes.metadata);
    assert.deepEqual(object.flex, attributes.flex);
    assert.deepEqual(objectAttributeOperations(cleared, profile, target, { tags: null }), []);
    const empty = applyOperations(
      original,
      profile,
      objectAttributeOperations(original, profile, target, { metadata: {}, flex: [] }),
    );
    const emptied =
      target.kind === "entity" ? empty.entities[target.id] : empty.relationships[target.id];
    assert.deepEqual(emptied.metadata, {});
    assert.deepEqual(emptied.flex, []);
    assert.deepEqual(emptied.tags, attributes.tags);
  }
});

function sourceFixture(): SourceObject {
  return {
    type: "project",
    id: "project-a",
    entityId: "native-a",
    path: "projects/project-a.md",
    checksum: "captured",
    partial: false,
    object: {
      id: "project-a",
      title: "Project A",
      relations: { dependsOn: ["other"] },
      subsystemData: { retained: true },
      ...structuredClone(attributes),
    },
    body: "\nAuthored body.\n",
  };
}

test("native attribute inputs preserve omitted source data and express deliberate clears as empty values", () => {
  const source = sourceFixture();
  const before = structuredClone(source);
  assert.deepEqual(nativeAttributeUpdate(source, "captured", {}), {
    object: source.object,
    body: source.body,
    expectedChecksum: "captured",
  });
  const partial = nativeAttributeUpdate(source, "captured", { metadata: { reviewed: true } });
  assert.notEqual(partial.object.tags, source.object.tags);
  assert.deepEqual(partial.object, {
    ...source.object,
    metadata: { ...attributes.metadata, reviewed: true },
  });
  const cleared = nativeAttributeUpdate(source, "captured", { tags: null });
  assert.deepEqual(cleared.object, { ...source.object, tags: {} });
  const allEmpty = nativeAttributeUpdate(source, "captured", {
    metadata: null,
    tags: {},
    flex: null,
  });
  assert.deepEqual(allEmpty.object, { ...source.object, metadata: {}, tags: {}, flex: [] });
  assert.equal(allEmpty.body, source.body);
  assert.deepEqual(source, before);
  assert.throws(
    () => nativeAttributeUpdate(source, "stale", { metadata: null }),
    /native source changed/,
  );
});

test("native map previews retain omitted nested keys and match the materialized source update", () => {
  const document = fixture();
  const input = { metadata: { subsystem: { reviewed: true } }, tags: { review: "accepted" } };
  const values = nativeAttributeValues({ ...document.entities.a }, input);
  assert.deepEqual(values, {
    metadata: { subsystem: { retained: true, reviewed: true } },
    tags: { owner: "architecture", review: "accepted" },
  });
  const operations = objectAttributeOperations(
    document,
    profile,
    { kind: "entity", id: "a" },
    values,
  );
  const preview = applyOperations(document, profile, operations).entities.a;
  const source = sourceFixture();
  const update = nativeAttributeUpdate(source, source.checksum, input);
  assert.deepEqual(preview.metadata, update.object.metadata);
  assert.deepEqual(preview.tags, update.object.tags);
  assert.deepEqual(preview.flex, update.object.flex);
  assert.deepEqual(nativeAttributeUpdate(source, source.checksum, values), update);
  assert.deepEqual(
    nativeAttributeValues(
      { ...document.entities.a },
      { metadata: { subsystem: {} }, tags: null, flex: [] },
    ),
    {
      metadata: { subsystem: {} },
      tags: {},
      flex: [],
    },
  );
});

test("both attribute entry points reject unknown arguments and ambiguous undefined values", () => {
  const document = fixture();
  const source = sourceFixture();
  for (const invalid of [
    { label: "not an attribute" },
    { metadata: undefined },
    { tags: undefined },
    { flex: undefined },
    { tags: ["old representation"] },
    { flex: [{ type: "assessment", card: {}, unknown: true }] },
    { metadata: { nested: undefined } },
    { metadata: { value: Number.NaN } },
  ]) {
    assert.throws(
      () => objectAttributeOperations(document, profile, { kind: "entity", id: "a" }, invalid),
      { code: "invalid_attributes" },
    );
    assert.throws(() => nativeAttributeUpdate(source, "captured", invalid), {
      code: "invalid_attributes",
    });
  }
  assert.deepEqual(parseObjectAttributePatch({ metadata: null, tags: {}, flex: [] }), {
    metadata: null,
    tags: {},
    flex: [],
  });
});
