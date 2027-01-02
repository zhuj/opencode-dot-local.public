import assert from "node:assert/strict";
import test from "node:test";
import type { Entity, NodeType, Properties } from "../contracts.js";
import { memoryContentSource } from "../memory-content.js";

const type: NodeType = {
  id: "memory:memory",
  localTypeId: "memory",
  systemId: "memory",
  sourceKind: "dot-local",
  label: "Memory",
  shape: "document",
  color: "#52657c",
};
const entity: Entity = {
  id: "memory-example",
  type: type.id,
  label: "Example",
  properties: {
    sourceType: "memory",
    sourceId: "example",
    sourceChecksum: "a".repeat(64),
    sourcePartial: false,
  },
};

test("memory content resolves native and legacy source identities without depending on display notation", () => {
  const expected = { type: "memory", id: "example", checksum: "a".repeat(64), partial: false };
  assert.deepEqual(memoryContentSource(entity, type), expected);
  assert.deepEqual(
    memoryContentSource(entity, {
      ...type,
      id: "dot-local:memory",
      systemId: "dot-local",
      sourceKind: undefined,
    }),
    expected,
  );
  assert.deepEqual(
    memoryContentSource(
      entity,
      { ...type, id: "memory", localTypeId: undefined, systemId: undefined, sourceKind: undefined },
      "dot-local",
    ),
    expected,
  );
  assert.deepEqual(
    memoryContentSource(
      { ...entity, properties: { sourceType: "memory", sourceId: "example", sourcePartial: true } },
      type,
    ),
    { ...expected, checksum: "", partial: true },
    "Partial sources can expose an unavailable/empty preview without rewriting their source.",
  );
});

test("ordinary objects cannot opt into source reads through memory-looking properties or labels", () => {
  for (const other of [
    {
      ...type,
      id: "concept",
      localTypeId: "concept",
      systemId: "universal",
      sourceKind: undefined,
    },
    { ...type, sourceKind: undefined },
    { ...type, systemId: "project-sources" },
    { ...type, localTypeId: "project" },
    { ...type, special: "view" as const },
  ])
    assert.equal(memoryContentSource(entity, other), undefined);
  assert.equal(memoryContentSource(entity, undefined), undefined);
  assert.equal(memoryContentSource(undefined, type), undefined);
  const invalidSources: Properties[] = [
    { sourceType: "project", sourceId: "example" },
    { sourceType: "memory" },
    { sourceType: "memory", sourceId: "" },
    { sourceType: "memory", sourceId: "  " },
    { sourceType: "memory", sourceId: 1 },
  ];
  for (const properties of invalidSources)
    assert.equal(memoryContentSource({ ...entity, properties }, type), undefined);
});
