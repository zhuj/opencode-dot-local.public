import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { DomainError } from "../contracts.js";
import { applyOperations, createDocument, parseDocument } from "../domain.js";
import { SOURCE_SCAN_MAX_ENTRIES } from "../dot-local/source-files.js";
import { SOURCE_INVENTORY_DEFAULT_MAX_ENTRIES } from "../dot-local/source-inventory.js";
import {
  SVG_EXPORT_LIMITS,
  SVG_EXPORT_MAX_BYTES,
  svgCapabilities,
  svgExportRequestSchema,
} from "../export/svg.js";
import { MAX_GEOMETRY_EDGES, MAX_GEOMETRY_NODES } from "../geometry-operations.js";
import { graphQueryLimits } from "../graph-query.js";
import {
  MAX_MODEL_ENTITIES,
  MAX_MODEL_OCCURRENCES,
  MAX_MODEL_RELATIONSHIPS,
  MAX_MODEL_VIEWS,
} from "../model-limits.js";
import { ProfileRegistry } from "../profiles.js";
import { FileModelRepository, serializeDocument } from "../storage.js";

const mindmap = new ProfileRegistry().get("mindmap");

test("domain caps are raised while operational layout caps stay at 2000/4000", () => {
  assert.equal(MAX_MODEL_ENTITIES, 32_768);
  assert.equal(MAX_MODEL_RELATIONSHIPS, 65_536);
  assert.equal(MAX_MODEL_VIEWS, 4_096);
  assert.equal(MAX_MODEL_OCCURRENCES, 128_000);
  assert.equal(MAX_GEOMETRY_NODES, 2_000);
  assert.equal(MAX_GEOMETRY_EDGES, 4_000);
  assert.equal(SOURCE_SCAN_MAX_ENTRIES, 150_000);
  assert.equal(SOURCE_INVENTORY_DEFAULT_MAX_ENTRIES, 250_000);
  assert.equal(SVG_EXPORT_LIMITS.nodes, MAX_MODEL_ENTITIES);
  assert.equal(SVG_EXPORT_LIMITS.edges, MAX_MODEL_RELATIONSHIPS);
  assert.equal(SVG_EXPORT_LIMITS.bytes, 1_048_576);
  assert.equal(SVG_EXPORT_MAX_BYTES, 16_777_216);
  assert.equal(svgCapabilities().maximumBytes, SVG_EXPORT_MAX_BYTES);
  assert.equal(graphQueryLimits.inputBytes, 128 * 1024 * 1024);
  assert.equal(graphQueryLimits.results, 250_000);
  assert.equal(graphQueryLimits.outputBytes, 8 * 1024 * 1024);
});

test("the 4096th view is accepted and the 4097th is rejected through domain ops", () => {
  const document = createDocument({ id: "many-views", name: "Many views" }, mindmap);
  for (const id of Object.keys(document.views)) delete document.views[id];
  for (let index = 0; index < MAX_MODEL_VIEWS - 1; index++)
    document.views[`view-${index}`] = {
      id: `view-${index}`,
      name: `View ${index}`,
      nodes: {},
      edges: {},
    };
  const withLast = applyOperations(document, mindmap, [
    { kind: "createView", viewId: "view-last", name: "Last" },
  ]);
  assert.equal(Object.keys(withLast.views).length, MAX_MODEL_VIEWS);
  assert.throws(
    () =>
      applyOperations(withLast, mindmap, [
        { kind: "createView", viewId: "view-overflow", name: "Overflow" },
      ]),
    (error: unknown) =>
      error instanceof DomainError && error.details.some((detail) => detail.code === "view_limit"),
  );
});

function rawDocument(overrides: Record<string, unknown>) {
  const base = createDocument({ id: "raw-scale", name: "Raw scale" }, mindmap);
  return {
    ...structuredClone(base),
    ...overrides,
  };
}

test("entity and relationship schema maxima follow the domain caps", () => {
  const entity = { id: "e0", type: "topic", label: "E0", properties: {} };
  const entitiesAtCap = Object.fromEntries(
    Array.from({ length: MAX_MODEL_ENTITIES }, (_, index) => [
      `e${index}`,
      { ...entity, id: `e${index}`, label: `E${index}` },
    ]),
  );
  assert.doesNotThrow(() => parseDocument(rawDocument({ entities: entitiesAtCap })));
  assert.throws(() =>
    parseDocument(
      rawDocument({
        entities: {
          ...entitiesAtCap,
          [`e${MAX_MODEL_ENTITIES}`]: {
            ...entity,
            id: `e${MAX_MODEL_ENTITIES}`,
            label: "Overflow",
          },
        },
      }),
    ),
  );
  const relationship = {
    id: "r0",
    type: "parent",
    sourceId: "e0",
    targetId: "e1",
    properties: {},
  };
  const relationshipsOverCap = Object.fromEntries(
    Array.from({ length: MAX_MODEL_RELATIONSHIPS + 1 }, (_, index) => [
      `r${index}`,
      { ...relationship, id: `r${index}` },
    ]),
  );
  assert.throws(() => parseDocument(rawDocument({ relationships: relationshipsOverCap })));
});

test("occurrence ceiling is enforced across views at parse time", () => {
  const node = (id: string, entityId: string) => ({
    id,
    entityId,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
  });
  const viewsAtCap: Record<string, unknown> = {};
  const perView = 32_000;
  for (let view = 0; view < 4; view++) {
    const nodes = Object.fromEntries(
      Array.from({ length: perView }, (_, index) => [
        `n${view}-${index}`,
        node(`n${view}-${index}`, "e0"),
      ]),
    );
    viewsAtCap[`v${view}`] = { id: `v${view}`, name: `V${view}`, nodes, edges: {} };
  }
  assert.doesNotThrow(() => parseDocument(rawDocument({ views: viewsAtCap })));
  const overflow = structuredClone(viewsAtCap) as Record<
    string,
    { nodes: Record<string, unknown> }
  >;
  overflow.v0!.nodes["n-overflow"] = node("n-overflow", "e0");
  assert.throws(() => parseDocument(rawDocument({ views: overflow })));
});

test("SVG request schema admits the 16 MiB ceiling and rejects beyond it", () => {
  assert.doesNotThrow(() =>
    svgExportRequestSchema.parse({
      viewId: "main",
      limits: {
        bytes: SVG_EXPORT_MAX_BYTES,
        nodes: MAX_MODEL_ENTITIES,
        edges: MAX_MODEL_RELATIONSHIPS,
      },
    }),
  );
  assert.throws(() =>
    svgExportRequestSchema.parse({
      viewId: "main",
      limits: { bytes: SVG_EXPORT_MAX_BYTES + 1 },
    }),
  );
});

test("storage round-trips a model file larger than the old 8 MiB limit", async () => {
  const scratchRoot = join(process.cwd(), ".tmp");
  await mkdir(scratchRoot, { recursive: true });
  const directory = await mkdtemp(join(scratchRoot, "model-scale-storage-"));
  try {
    const document = createDocument({ id: "large-model", name: "Large model" }, mindmap);
    const bulk = "x".repeat(4_096);
    for (let index = 0; index < 2_600; index++)
      document.entities[`bulk-${index}`] = {
        id: `bulk-${index}`,
        type: "topic",
        label: `Bulk ${index}`,
        properties: { bulk },
      };
    const serialized = serializeDocument(document);
    assert.ok(Buffer.byteLength(serialized) > 8 * 1024 * 1024);
    assert.ok(Buffer.byteLength(serialized) < 64 * 1024 * 1024);
    const repository = new FileModelRepository(directory);
    const created = await repository.create(document);
    assert.equal(created.document.id, "large-model");
    const loaded = await repository.get("large-model");
    assert.equal(
      Object.keys(loaded.document.entities).length,
      Object.keys(document.entities).length,
    );
    assert.equal(loaded.checksum, created.checksum);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
