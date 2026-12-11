import assert from "node:assert/strict";
import test from "node:test";
import type { Entity, ModelDocument } from "../contracts.js";
import { createDocument } from "../domain.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { viewReferenceAddress } from "../view-references.js";

function fixture() {
  const profile = new ProfileRegistry().get("universal");
  const document = createDocument({ id: "local", name: "Local" }, profile);
  document.views.detail = { id: "detail", name: "Local detail", nodes: {}, edges: {} };
  document.views.dynamic = {
    id: "dynamic",
    name: "Current delivery",
    nodes: {},
    edges: {},
    sources: [{ id: "current" }],
  };
  document.views.paused = {
    id: "paused",
    name: "Paused delivery",
    nodes: {},
    edges: {},
    sources: [{ id: "paused", enabled: false }],
  };
  const add = (id: string, properties: Entity["properties"]) => {
    document.entities[id] = { id, type: "view", label: `Authored ${id}`, properties };
    document.views.main!.nodes[id] = { id, entityId: id, x: 0, y: 0, width: 180, height: 100 };
  };
  add("saved", { modelId: "local", viewId: "detail" });
  add("legacy", { viewId: "detail" });
  add("all", { modelId: "local", viewId: "@all" });
  add("dynamic", { modelId: "local", viewId: "dynamic" });
  add("paused", { modelId: "local", viewId: "paused" });
  add("external", { modelId: "remote", viewId: "detail" });
  add("external-all", { modelId: "remote", viewId: "@all" });
  add("missing", { modelId: "local", viewId: "absent" });
  const project = (model: ModelDocument = document, cache?: DiagramProjectionCache) =>
    projectDiagram(
      { document: model, checksum: "a".repeat(64) },
      projectView(model, profile, "main"),
      profile,
      cache,
    );
  return { document, profile, project };
}
const node = (graph: ReturnType<typeof projectDiagram>, id: string) => {
  const value = graph.children.find((child) => child.id === `node:${id}`);
  assert(value);
  return value;
};

test("view reference titles resolve saved, automatic, dynamic and external targets without borrowing local names", () => {
  const { document, project } = fixture(),
    before = structuredClone(document),
    graph = project();
  const expected = new Map([
    ["saved", "Local detail"],
    ["legacy", "Local detail"],
    ["all", "All model"],
    ["dynamic", "Current delivery"],
    ["paused", "Paused delivery"],
    ["external", "remote / detail"],
    ["external-all", "remote / All model"],
  ]);
  for (const [id, name] of expected) {
    const args = node(graph, id).args!;
    assert.equal(args.referencedViewName, name);
    assert.equal(
      args.label,
      `Authored ${id}`,
      "Resolving a target title must not rewrite the authored reference label.",
    );
    const address = viewReferenceAddress(document.entities[id]!, document.id);
    assert.equal(args.viewId, address?.viewId);
    assert.equal(
      args.referencedModelId,
      address?.modelId,
      "The displayed hint and navigation retain the same canonical owner.",
    );
  }
  assert.equal(
    node(graph, "missing").args?.referencedViewName,
    "",
    "A known missing local target must remain unavailable.",
  );
  assert.deepEqual(document, before);
});

test("cached reference captions follow target rename, removal and restoration independently of the pointer identity", () => {
  const { document, project } = fixture(),
    before = structuredClone(document),
    cache = new DiagramProjectionCache();
  const original = project(document, cache);
  const renamed = {
    ...document,
    views: { ...document.views, detail: { ...document.views.detail!, name: "Renamed detail" } },
  };
  const updated = project(renamed, cache);
  assert.equal(renamed.entities.saved, document.entities.saved);
  assert.equal(node(updated, "saved").args?.referencedViewName, "Renamed detail");
  assert.notEqual(node(updated, "saved"), node(original, "saved"));
  assert.equal(
    node(updated, "external"),
    node(original, "external"),
    "A same-ID local view rename cannot rename an external target.",
  );

  const missing: ModelDocument = { ...renamed, views: { ...renamed.views } };
  delete missing.views.detail;
  const unavailable = project(missing, cache);
  assert.equal(node(unavailable, "saved").args?.referencedViewName, "");
  assert.equal(
    node(unavailable, "saved").args?.viewId,
    "detail",
    "An unavailable target does not become an automatic-view pointer.",
  );
  assert.notEqual(node(unavailable, "saved"), node(updated, "saved"));
  const restored = project(renamed, cache);
  assert.equal(node(restored, "saved").args?.referencedViewName, "Renamed detail");
  assert.deepEqual(document, before);
});
