import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeSourcePatch } from "../../subsystems/domain-objects/patch.ts";
import type { Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import {
  domainSourceOperations,
  domainSourceSchema,
  parseDomainSourceObject,
} from "../dot-local/domain-sources.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { ModelService } from "../service.js";

const profile: Profile = {
  id: "preservation",
  version: "1.0.0",
  label: "Preservation",
  description: "Source ownership fixture",
  nodeTypes: [
    {
      id: "component",
      label: "Component",
      shape: "rect",
      color: "#334455",
      properties: {
        owner: { type: "string", label: "Owner" },
        description: { type: "string", label: "Description" },
      },
      ports: [
        {
          id: "owner",
          label: "Owner",
          direction: "both",
          side: "right",
          property: "owner",
          edgeTypes: ["relates"],
        },
      ],
    },
  ],
  edgeTypes: [
    {
      id: "relates",
      label: "Relates",
      sources: ["component"],
      targets: ["component"],
      properties: {
        note: { type: "string", label: "Note" },
        reason: { type: "string", label: "Reason" },
      },
    },
  ],
  constraints: [],
};
const sourceType = "node:preservation:component";
const original = {
  id: "component",
  type: "preservation:component",
  label: "Original",
  properties: { owner: "subsystem", description: "Retain this description" },
  metadata: {
    subsystem: { value: 1, future: "preserved" },
    structree: { evidence: ["evidence-a"] },
  },
  tags: { owner: "architecture", context: "shared" },
  flex: [{ type: "review", card: { note: "Structree card" } }],
  ports: [
    {
      id: "owner",
      label: "Owner",
      direction: "both",
      property: "owner",
      edgeTypes: ["preservation:relates"],
    },
    { id: "context", label: "Context", direction: "both", edgeTypes: ["preservation:relates"] },
  ],
};

function fixture() {
  const document = createDocument(
    { id: "source-preservation", name: "Source preservation" },
    profile,
  );
  const source = parseDomainSourceObject(sourceType, original, profile);
  if (source.kind !== "entity") throw new Error("Expected node fixture");
  document.entities.component = source.object;
  document.entities.target = { ...structuredClone(source.object), id: "target" };
  document.flexCardTypes = {
    review: {
      schema: {
        type: "object",
        properties: { note: { type: "string" } },
        additionalProperties: false,
      },
    },
  };
  return document;
}

test("source maps preserve other namespaces, explicit nulls and opaque keys without mutating inputs", () => {
  const stamp = new Date("2026-11-29T00:00:00.000Z");
  const metadata = JSON.parse(
    '{"__proto__":{"retained":true},"constructor":{"owner":"source"},"nested":{"keep":1,"edit":2}}',
  );
  const previous = {
    metadata,
    relations: { parent: "project", dependsOn: ["a", "b"] },
    createdAt: stamp,
  };
  const patch = { metadata: { nested: { edit: 3 } }, relations: { parent: null } };
  const next = mergeSourcePatch(previous, patch);
  expect(next).toEqual({
    metadata: { ...metadata, nested: { keep: 1, edit: 3 } },
    relations: { parent: null, dependsOn: ["a", "b"] },
    createdAt: stamp,
  });
  expect(Object.hasOwn(next.metadata as object, "__proto__")).toBe(true);
  expect(Object.getPrototypeOf(next.metadata)).toBe(Object.prototype);
  expect(previous.metadata.nested.edit).toBe(2);
  expect(next.metadata).not.toBe(previous.metadata);
  expect(mergeSourcePatch(previous, { metadata: {}, relations: { dependsOn: [] } })).toEqual({
    metadata: {},
    relations: { parent: "project", dependsOn: [] },
    createdAt: stamp,
  });
});

test("partial domain source updates preserve labels, scalar fields, cards, ports and namespaces", () => {
  const patch = {
    properties: { owner: "new owner" },
    metadata: { subsystem: { value: 2 } },
    tags: { owner: "product" },
  };
  const parsed = parseDomainSourceObject(sourceType, patch, profile, original);
  const next = applyOperations(fixture(), profile, domainSourceOperations(parsed, fixture(), true));
  expect(next.entities.component).toMatchObject({
    id: original.id,
    type: "component",
    label: original.label,
    properties: { owner: "new owner", description: original.properties.description },
    metadata: {
      subsystem: { value: 2, future: "preserved" },
      structree: original.metadata.structree,
    },
    tags: { owner: "product", context: "shared" },
    flex: original.flex,
  });
  expect(next.entities.component.ports?.map((port) => port.id)).toEqual(["owner", "context"]);
  expect(original.metadata.subsystem.value).toBe(1);
  expect(patch).toEqual({
    properties: { owner: "new owner" },
    metadata: { subsystem: { value: 2 } },
    tags: { owner: "product" },
  });
});

test("complete legacy submissions do not erase omitted optional fields or unrelated properties", () => {
  const parsed = parseDomainSourceObject(
    sourceType,
    { id: "component", type: original.type, label: "Older editor", properties: { owner: "older" } },
    profile,
  );
  const before = fixture();
  const next = applyOperations(before, profile, domainSourceOperations(parsed, before, true));
  expect(next.entities.component).toMatchObject({
    label: "Older editor",
    properties: { owner: "older", description: original.properties.description },
    metadata: original.metadata,
    tags: original.tags,
    flex: original.flex,
  });
  expect(next.entities.component.ports).toEqual(before.entities.component.ports);
});

test("named port patches retain omitted ports, schema fields, bindings and historical placement", () => {
  const before = fixture();
  before.entities.component.ports![0].side = "left";
  before.entities.component.ports![0].offset = 0.25;
  const parsed = parseDomainSourceObject(
    sourceType,
    { ports: [{ id: "owner", label: "New owner label" }] },
    profile,
    original,
  );
  const next = applyOperations(before, profile, domainSourceOperations(parsed, before, true));
  expect(next.entities.component.ports).toEqual([
    {
      id: "owner",
      label: "New owner label",
      direction: "both",
      property: "owner",
      edgeTypes: ["relates"],
      side: "left",
      offset: 0.25,
    },
    { id: "context", label: "Context", direction: "both", edgeTypes: ["relates"], side: "right" },
  ]);
});

test("explicit empty source maps and lists clear only their selected namespaces", () => {
  const before = fixture();
  const parsed = parseDomainSourceObject(
    sourceType,
    { properties: {}, metadata: {}, tags: {}, flex: [], ports: [] },
    profile,
    original,
  );
  const next = applyOperations(before, profile, domainSourceOperations(parsed, before, true));
  expect(next.entities.component).toEqual({
    id: "component",
    type: "component",
    label: "Original",
    properties: {},
    metadata: {},
    tags: {},
    flex: [],
    ports: [],
  });
  expect(next.entities.target).toEqual(before.entities.target);
});

test("edge-only patches preserve endpoints, port bindings and unrelated relation data", () => {
  const edge = {
    id: "association",
    type: "preservation:relates",
    sourceId: "component",
    targetId: "target",
    sourcePortId: "owner",
    targetPortId: "context",
    label: "Original edge",
    properties: { note: "Note", reason: "Required" },
    metadata: { otherSubsystem: { keep: true } },
  };
  const before = fixture();
  const existing = parseDomainSourceObject("edge:preservation:relates", edge, profile);
  if (existing.kind !== "relationship") throw new Error("Expected relation fixture");
  before.relationships.association = existing.object;
  const parsed = parseDomainSourceObject(
    "edge:preservation:relates",
    { properties: { note: "Changed" } },
    profile,
    edge,
  );
  const next = applyOperations(before, profile, domainSourceOperations(parsed, before, true));
  expect(next.relationships.association).toEqual({
    ...edge,
    type: "relates",
    properties: { note: "Changed", reason: "Required" },
  });
  const older = parseDomainSourceObject(
    "edge:preservation:relates",
    {
      id: edge.id,
      type: edge.type,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      properties: { note: "Old client" },
    },
    profile,
  );
  const oldResult = applyOperations(before, profile, domainSourceOperations(older, before, true));
  expect(oldResult.relationships.association).toEqual({
    ...edge,
    type: "relates",
    properties: { note: "Old client", reason: "Required" },
  });
});

test("complete schema validation rejects unknown patch fields, invalid values and duplicate port IDs", () => {
  for (const patch of [
    { unowned: true },
    { properties: { unowned: "field" } },
    { properties: { owner: 42 } },
    { metadata: null },
    { properties: null },
    { ports: [{ id: "owner", unknown: true }] },
    { ports: undefined },
    { properties: { owner: undefined } },
    {
      ports: [
        { id: "owner", label: "A" },
        { id: "owner", label: "B" },
      ],
    },
    { ports: [{ id: "new-port", label: "Missing direction" }] },
  ]) {
    expect(() => parseDomainSourceObject(sourceType, patch, profile, original)).toThrow();
  }
  expect(() => parseDomainSourceObject(sourceType, { id: "different" }, profile, original)).toThrow(
    "preserve its ID",
  );
  expect(() =>
    parseDomainSourceObject(sourceType, { type: "another:component" }, profile, original),
  ).toThrow("canonical object type");
  expect(() =>
    parseDomainSourceObject(sourceType, { label: "Incomplete create" }, profile),
  ).toThrow();
});

test("source schema names slots from declarations and keeps presentation out of slot semantics", () => {
  const schema = domainSourceSchema(sourceType, profile, fixture(), "source-preservation");
  const studio = schema["x-studio"] as { slots: Record<string, unknown> };
  expect(studio.slots).toEqual({
    owner: {
      id: "owner",
      label: "Owner",
      direction: "both",
      property: "owner",
      edgeTypes: ["preservation:relates"],
    },
  });
  expect(studio.slots).not.toHaveProperty("context");
});

test("guarded source writes preserve omitted fields on disk and reject stale or invalid patches", async () => {
  const directory = await mkdtemp(join(tmpdir(), "source-patch-preservation-"));
  const storage = join(directory, "storage");
  const repository = new DotLocalRepository([storage], undefined, { indexIdleMs: 60_000 });
  const service = new ModelService(repository);
  try {
    const [model] = await service.listModels();
    const type = "node:estimation:estimate";
    await repository.createSource(model.id, {
      type,
      object: {
        id: "effort",
        type: "estimation:estimate",
        label: "Implementation",
        properties: { optimistic: 1, mostLikely: 2, pessimistic: 5 },
        metadata: { subsystem: { owner: "planning" }, structree: { review: "retained" } },
        tags: { team: "a" },
      },
    });
    const first = await repository.getSource(model.id, type, "effort");
    await repository.updateSource(model.id, type, "effort", {
      object: {
        id: "effort",
        properties: { mostLikely: 3 },
        metadata: { subsystem: { reviewed: true } },
      },
      body: "",
      expectedChecksum: first.checksum,
    });
    const updated = await repository.getSource(model.id, type, "effort");
    expect(updated.object).toMatchObject({
      id: "effort",
      type: "estimation:estimate",
      label: "Implementation",
      properties: { optimistic: 1, mostLikely: 3, pessimistic: 5 },
      metadata: {
        subsystem: { owner: "planning", reviewed: true },
        structree: { review: "retained" },
      },
      tags: { team: "a" },
    });
    const bytes = await readFile(join(storage, updated.path), "utf8");
    await expect(
      repository.updateSource(model.id, type, "effort", {
        object: { id: "effort", label: "Stale" },
        body: "",
        expectedChecksum: first.checksum,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      repository.updateSource(model.id, type, "effort", {
        object: { id: "effort", properties: { unexpected: true } },
        body: "",
        expectedChecksum: updated.checksum,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SOURCE" });
    expect(await readFile(join(storage, updated.path), "utf8")).toBe(bytes);
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
