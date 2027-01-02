import assert from "node:assert/strict";
import test from "node:test";
import type { Entity, ModelSnapshot, NodeOccurrence } from "../contracts.js";
import { applyOperations, createDocument, parseChangeSet, parseDocument } from "../domain.js";
import { buildEmbeddedContent } from "../embedded-content/index.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { planSchematicLayout } from "../schematic-layout.js";

const profile = new ProfileRegistry().get("dot-local", "1.1.0");
const checksum = "a".repeat(64);
const native = (id: string, type: string): Entity => ({
  id,
  type,
  label: id,
  properties: { sourceType: type, sourceId: id, sourceChecksum: checksum },
});
const occurrence = (id: string, entityId: string, x: number): NodeOccurrence => ({
  id,
  entityId,
  x,
  y: 0,
  width: 360,
  height: 240,
});

function fixture(): ModelSnapshot {
  const document = createDocument(
    { id: "structree-markdown", name: "Structree Markdown" },
    profile,
  );
  document.entities = {
    feature: native("feature", "feature"),
    memory: native("memory", "memory"),
    missing: { ...native("missing", "feature"), properties: { sourceType: "feature" } },
  };
  const main = document.views.main;
  main.nodes = {
    feature: occurrence("feature", "feature", 0),
    duplicate: occurrence("duplicate", "feature", 400),
    memory: occurrence("memory", "memory", 800),
    missing: occurrence("missing", "missing", 1200),
  };
  main.nodeHints = {
    feature: { viewReferenceDisplay: "embed" },
    duplicate: { viewReferenceDisplay: "card" },
    memory: { viewReferenceDisplay: "embed" },
  };
  document.views.other = {
    ...structuredClone(main),
    id: "other",
    name: "Other view",
  };
  return { document, checksum };
}

test("Structree Markdown is saved per view, overrides occurrence hints, and leaves other nodes alone", () => {
  const snapshot = fixture(),
    original = snapshot.document,
    cache = new DiagramProjectionCache();
  const draw = (viewId: string) =>
    projectDiagram(snapshot, projectView(snapshot.document, profile, viewId), profile, cache);
  const enabled = (viewId: string) =>
    draw(viewId)
      .children.filter((node) => node.args?.embeddedKind)
      .map((node) => node.id)
      .sort();
  const save = (viewId: string, structreeMarkdown: string) => {
    const changes = parseChangeSet({
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [{ kind: "updateViewLayout", viewId, settings: { structreeMarkdown } }],
    });
    snapshot.document = parseDocument(
      JSON.parse(JSON.stringify(applyOperations(snapshot.document, profile, changes.operations))),
    );
  };

  assert.deepEqual(enabled("main"), ["node:feature", "node:memory"]);
  save("main", "show");
  const shown = draw("main").children.find((node) => node.id === "node:duplicate");
  assert.equal(shown?.args?.embeddedKind, "content");
  assert.equal(typeof shown?.args?.contentVersion, "string");
  assert.deepEqual(enabled("main"), ["node:duplicate", "node:feature", "node:memory"]);
  assert.deepEqual(enabled("other"), ["node:feature", "node:memory"]);
  assert.deepEqual(enabled(ALL_VIEW_ID), []);

  save("main", "hide");
  assert.deepEqual(enabled("main"), ["node:memory"]);
  save(ALL_VIEW_ID, "show");
  assert.deepEqual(enabled(ALL_VIEW_ID), ["node:feature"]);
  assert.deepEqual(enabled("main"), ["node:memory"]);
  save("main", "per-node");
  assert.deepEqual(enabled("main"), ["node:feature", "node:memory"]);
  assert.deepEqual(snapshot.document.views.main.nodes, original.views.main.nodes);
  assert.deepEqual(snapshot.document.views.main.nodeHints, original.views.main.nodeHints);
  assert.deepEqual(snapshot.document.entities, original.entities);
});

test("arranging a view preserves its Structree Markdown setting", async () => {
  const { document } = fixture();
  document.views.main.layout = { structreeMarkdown: "show" };
  const plan = await planSchematicLayout(document, profile, "main", {
    operation: "arrange-route",
    arrangement: "staggered",
    direction: "down",
    spacing: 72,
    caption: "label",
  });
  assert(plan.operations.some((operation) => operation.kind === "updateViewLayout"));
  const arranged = applyOperations(document, profile, plan.operations);
  assert.equal(arranged.views.main.layout?.structreeMarkdown, "show");
});

test("Structree inline previews put canonical Markdown before structured details", () => {
  const { document } = fixture();
  const entity = native("decision", "adr");
  const type = profile.nodeTypes.find((candidate) => candidate.id === entity.type);
  assert(type);
  const body = "# Decision\n\nUse **canonical** Markdown.";
  const preview = buildEmbeddedContent({
    document,
    profile,
    entity,
    type,
    system: "dot-local",
    kind: "adr",
    source: { object: { decision: { status: "accepted" } }, body },
  });
  assert.deepEqual(preview?.sections[0], { kind: "markdown", title: "Content", body });
  assert.equal(preview?.sections[1]?.kind, "facts");
});
