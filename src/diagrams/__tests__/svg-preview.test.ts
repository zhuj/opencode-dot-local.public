import assert from "node:assert/strict";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { edgeLabelOccurrenceId } from "../edge-label-endpoints.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { projectRelationObjects, relationObjectId } from "../relation-objects.js";
import { renderViewSvg } from "../svg-preview.js";

test("SVG handoffs escape source text, respect a rendering budget and preserve saved geometry", () => {
  const profile = new ProfileRegistry().get("mindmap");
  const operations: Operation[] = [];
  for (let index = 0; index < 80; index++)
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id: `topic-${index}`,
          type: "topic",
          label: '<script>alert("untrusted")</script>',
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id: `node-${index}`,
          entityId: `topic-${index}`,
          x: index * 150,
          y: 40,
          width: 130,
          height: 60,
        },
      },
    );
  const document = applyOperations(
    createDocument({ id: "preview", name: "Preview", profileId: profile.id }, profile),
    profile,
    operations,
  );
  const before = structuredClone(document);
  const output = renderViewSvg(
    { document, checksum: "a".repeat(64) },
    profile,
    projectView(document, profile, "main"),
    4096,
  );
  assert.ok(Buffer.byteLength(output.svg) <= 4096);
  assert.ok(output.nodes > 0 && output.omittedNodes > 0);
  assert.ok(output.svg.includes("&lt;script&gt;"));
  assert.ok(!output.svg.includes("<script>"));
  assert.ok(output.svg.includes("translate(0 40)"));
  assert.deepEqual(document, before);
});

test("bounded SVG previews omit transitive label connectors when their backing edge is omitted", () => {
  const registry = new ProfileRegistry();
  const profile = composeModelProfile(
    { profile: { id: "universal", version: "1.0.0" } },
    registry.list(),
  );
  const concept = profile.nodeTypes.find((type) => type.localTypeId === "concept")!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const document = createDocument({ id: "bounded-labels", name: "Bounded labels" }, profile),
    view = document.views.main!;
  const baseAnchor = edgeLabelOccurrenceId("base"),
    noteAnchor = edgeLabelOccurrenceId("note");
  for (const [id, x, y] of [
    ["note", 200, 0],
    ["nested", 400, 0],
    ["a", 0, 200],
    ["b", 600, 200],
  ] as const) {
    document.entities[id] = { id, type: concept, label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y, width: 160, height: 80 };
  }
  document.relationships.base = {
    id: "base",
    type: relates,
    label: "Base connection",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  document.relationships.note = {
    id: "note",
    type: relates,
    label: "Note connection",
    sourceId: "note",
    targetId: relationObjectId("base"),
    properties: {},
  };
  document.relationships.nested = {
    id: "nested",
    type: relates,
    label: "Nested connection",
    sourceId: "nested",
    targetId: relationObjectId("note"),
    properties: {},
  };
  document.relationships.independent = {
    id: "independent",
    type: relates,
    label: "Independent connection",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  Object.assign(
    document.entities,
    Object.fromEntries(
      projectRelationObjects({ ...document, profile }).entities.map((entity) => [
        entity.id,
        entity,
      ]),
    ),
  );
  // Keep the joins before the backing nodes so a node cap can hide only the
  // real backing edge while both dependent endpoint pairs remain available.
  view.nodes = {
    note: view.nodes.note!,
    nested: view.nodes.nested!,
    [baseAnchor]: {
      id: baseAnchor,
      entityId: relationObjectId("base"),
      x: 300,
      y: 200,
      width: 12,
      height: 12,
    },
    [noteAnchor]: {
      id: noteAnchor,
      entityId: relationObjectId("note"),
      x: 300,
      y: 100,
      width: 12,
      height: 12,
    },
    a: view.nodes.a!,
    b: view.nodes.b!,
  };
  view.nodeHints = {
    [baseAnchor]: { edgeOccurrenceId: "base" },
    [noteAnchor]: { edgeOccurrenceId: "note" },
  };
  view.edges = {
    nested: {
      id: "nested",
      relationshipId: "nested",
      sourceOccurrenceId: "nested",
      targetOccurrenceId: noteAnchor,
    },
    note: {
      id: "note",
      relationshipId: "note",
      sourceOccurrenceId: "note",
      targetOccurrenceId: baseAnchor,
    },
    independent: {
      id: "independent",
      relationshipId: "independent",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "b",
    },
    base: { id: "base", relationshipId: "base", sourceOccurrenceId: "a", targetOccurrenceId: "b" },
  };
  const before = structuredClone(document),
    snapshot = { document, checksum: "bounded" };
  const projection = projectView(document, profile, "main");
  const full = renderViewSvg(snapshot, profile, projection);
  assert.equal(full.edges, 4);
  const edgeCapped = renderViewSvg(snapshot, profile, projection, 128 * 1024, {}, { maxEdges: 3 });
  assert.equal(edgeCapped.edges, 1);
  assert.equal(edgeCapped.omittedEdges, 3);
  assert(edgeCapped.svg.includes("Independent connection"));
  for (const label of ["Base connection", "Note connection", "Nested connection"])
    assert(!edgeCapped.svg.includes(label));
  const nodeCapped = renderViewSvg(snapshot, profile, projection, 128 * 1024, {}, { maxNodes: 4 });
  assert.equal(nodeCapped.edges, 0);
  assert.equal(nodeCapped.omittedEdges, 4);
  assert.deepEqual(document, before);
});
