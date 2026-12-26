import assert from "node:assert/strict";
import test from "node:test";
import { containerMovementSelection } from "../client/container-layers.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { projectView } from "../projections.js";

const profile: Profile = {
  id: "memory-embed-test",
  version: "1.0.0",
  label: "Memory embedding",
  description: "",
  constraints: [],
  edgeTypes: [],
  nodeTypes: [
    {
      id: "native-memory",
      localTypeId: "memory",
      systemId: "memory",
      sourceKind: "dot-local",
      label: "Memory",
      shape: "document",
      color: "#52657c",
      properties: {
        sourceType: { type: "string", label: "Source type" },
        sourceId: { type: "string", label: "Source ID" },
        sourceChecksum: { type: "string", label: "Source checksum" },
        sourcePartial: { type: "boolean", label: "Partial source" },
      },
    },
  ],
};

function fixture(): ModelSnapshot {
  const document = createDocument({ id: "memory-embed", name: "Memory embed" }, profile);
  document.entities.memory = {
    id: "memory",
    type: "native-memory",
    label: "Reusable knowledge",
    properties: {
      sourceType: "memory",
      sourceId: "knowledge",
      sourceChecksum: "a".repeat(64),
      sourcePartial: false,
    },
  };
  document.views.main.nodes = {
    embedded: { id: "embedded", entityId: "memory", x: 0, y: 0, width: 400, height: 280 },
    card: { id: "card", entityId: "memory", x: 450, y: 0, width: 200, height: 90 },
  };
  document.views.main.nodeHints = {
    embedded: { viewReferenceDisplay: "embed" },
    card: { viewReferenceDisplay: "card" },
  };
  return { document, checksum: "b".repeat(64) };
}

test("memory Markdown presentation stays per occurrence across subsystem and source presentation modes", () => {
  const snapshot = fixture(),
    before = structuredClone(snapshot.document);
  for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
    const graph = projectDiagram(
      snapshot,
      projectView(snapshot.document, profile, "main"),
      profile,
      undefined,
      { mode },
    );
    const embedded = graph.children.find((node) => node.id === "node:embedded")!;
    const card = graph.children.find((node) => node.id === "node:card")!;
    assert.equal(embedded.args?.embedded, true);
    assert.equal(embedded.args?.embeddedKind, "memory");
    assert.equal(embedded.args?.entityId, "memory");
    assert.equal(embedded.args?.sourceChecksum, "a".repeat(64));
    assert.deepEqual(JSON.parse(String(embedded.args?.containerMembers)), []);
    assert.deepEqual(JSON.parse(String(embedded.args?.containerMoveMembers)), []);
    assert.deepEqual(
      containerMovementSelection(["node:embedded"], graph.children),
      ["node:embedded"],
      "An embedded memory frame does not turn its other appearances into movable members.",
    );
    assert.equal(
      embedded.args?.embedHref,
      undefined,
      "Markdown loads through the source reader rather than a view-image URL.",
    );
    assert.equal(card.args?.embedded, false);
    assert.equal(card.args?.embeddedKind, undefined);
    assert.equal(graph.children.length, 2);
  }
  assert.deepEqual(
    snapshot.document,
    before,
    "Projection does not copy Markdown or alter the native source.",
  );
  const changed = applyOperations(snapshot.document, profile, [
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { embedded: { viewReferenceDisplay: "card" } },
    },
  ]);
  assert.equal(changed.views.main.nodeHints?.embedded.viewReferenceDisplay, "card");
  assert.equal(changed.views.main.nodeHints?.card.viewReferenceDisplay, "card");
  assert.deepEqual(changed.entities, before.entities);
  assert.deepEqual(changed.relationships, before.relationships);
});

test("all-model memory presentation persists in layout hints without changing the source record", () => {
  const snapshot = fixture(),
    before = structuredClone(snapshot.document.entities);
  const changed = applyOperations(snapshot.document, profile, [
    {
      kind: "updateViewLayout",
      viewId: "@all",
      nodeHints: { memory: { viewReferenceDisplay: "embed" } },
    },
  ]);
  assert.equal(changed.allLayout?.nodeHints?.memory.viewReferenceDisplay, "embed");
  const graph = projectDiagram(
    { ...snapshot, document: changed },
    projectView(changed, profile, "@all"),
    profile,
  );
  assert.equal(
    graph.children.find((node) => node.id === "node:memory")?.args?.embeddedKind,
    "memory",
  );
  assert.deepEqual(changed.entities, before);
});

test("projection cache invalidates memory display changes even when bounds and entity identity stay unchanged", () => {
  const snapshot = fixture(),
    cache = new DiagramProjectionCache();
  const render = () =>
    projectDiagram(
      snapshot,
      projectView(snapshot.document, profile, "main"),
      profile,
      cache,
    ).children.find((node) => node.id === "node:embedded")!;
  const embedded = render();
  assert.equal(render(), embedded, "Unchanged projection reuses its cached node.");
  snapshot.document.views.main.nodeHints!.embedded.viewReferenceDisplay = "card";
  const card = render();
  assert.notEqual(card, embedded);
  assert.equal(card.args?.embedded, false);
  snapshot.document.views.main.nodeHints!.embedded.viewReferenceDisplay = "embed";
  const restored = render();
  assert.notEqual(restored, card);
  assert.equal(restored.args?.embeddedKind, "memory");
  snapshot.document.entities.memory.properties.sourceChecksum = "c".repeat(64);
  const refreshed = render();
  assert.notEqual(refreshed, restored);
  assert.equal(refreshed.args?.sourceChecksum, "c".repeat(64));
});

test("unsupported or missing memory source identities do not activate an embedded source reader", () => {
  const snapshot = fixture();
  delete snapshot.document.entities.memory.properties.sourceId;
  const graph = projectDiagram(snapshot, projectView(snapshot.document, profile, "main"), profile);
  assert.equal(graph.children.find((node) => node.id === "node:embedded")?.args?.embedded, false);
  assert.equal(
    graph.children.find((node) => node.id === "node:embedded")?.args?.embeddedKind,
    undefined,
  );
});
