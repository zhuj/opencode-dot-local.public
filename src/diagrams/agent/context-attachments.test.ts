import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { ModelSnapshot } from "../contracts.js";
import { builtInProfiles } from "../profiles.js";
import { editorAttachmentAccess } from "./context-attachments.js";
import { agentSnapshotBudget } from "./context-budget.js";
import { type AgentContext, type AgentDiagramAttachment, AgentError } from "./contracts.js";

function fixture() {
  const profile = structuredClone(builtInProfiles.find((value) => value.id === "mindmap")!);
  const type = profile.nodeTypes[0].id,
    edgeType = profile.edgeTypes[0].id;
  const snapshot: ModelSnapshot = {
    checksum: "a".repeat(64),
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Project",
      revision: 1,
      profile: { id: profile.id, version: profile.version },
      entities: {},
      relationships: {},
      views: {
        main: { id: "main", name: "View A", nodes: {}, edges: {} },
      },
    },
  };
  for (const [i, id] of ["a", "b", "c"].entries()) {
    snapshot.document.entities[id] = {
      id,
      type,
      label: id === "a" ? "<script>alert(1)</script>" : id.toUpperCase(),
      properties: {},
    };
    snapshot.document.views.main.nodes[`o-${id}`] = {
      id: `o-${id}`,
      entityId: id,
      x: 4000 + i * 220,
      y: 3000,
      width: 160,
      height: 80,
    };
  }
  for (const [source, target] of [
    ["a", "b"],
    ["b", "c"],
  ]) {
    const id = source + target;
    snapshot.document.relationships[id] = {
      id,
      type: edgeType,
      sourceId: source,
      targetId: target,
      properties: {},
    };
    snapshot.document.views.main.edges[`e-${id}`] = {
      id: `e-${id}`,
      relationshipId: id,
      sourceOccurrenceId: `o-${source}`,
      targetOccurrenceId: `o-${target}`,
    };
  }
  const access = editorAttachmentAccess({
    async getModel() {
      return structuredClone(snapshot);
    },
    getModelProfile() {
      return profile;
    },
  });
  const context = (nodeIds: string[] = [], edgeIds: string[] = []): AgentContext => ({
    modelId: "model",
    viewId: "main",
    revision: snapshot.document.revision,
    checksum: snapshot.checksum,
    capturedAt: new Date().toISOString(),
    freshness: "latest",
    nodeIds,
    edgeIds,
  });
  const change = () => {
    snapshot.document.revision++;
    snapshot.checksum = String(snapshot.document.revision).padStart(64, "b");
  };
  return { profile, snapshot, access, context, change };
}
type Snapshot = {
  source: AgentContext;
  graph: {
    scope: string;
    nodes: Array<{
      occurrenceId: string;
      entityId: string;
      selected: boolean;
      includedForEdge: boolean;
      bounds: { x: number };
    }>;
    edges: Array<{ occurrenceId: string; selected: boolean }>;
    boundary: Array<{ occurrenceId: string }>;
    counts: { nodes: number };
    truncated: boolean;
  };
  preview: { svg: string; renderer: string };
  link: { nodeIds: string[]; viewId: string };
};
const decoded = (value: Record<string, unknown>) => value as unknown as Snapshot;
const attachment = (
  resolved: Awaited<ReturnType<ReturnType<typeof editorAttachmentAccess>["resolveAttachment"]>>,
): AgentDiagramAttachment => ({
  ...resolved,
  id: "capture",
  requestId: "request",
  kind: "subdiagram",
  createdAt: new Date().toISOString(),
  digest: "d".repeat(64),
});

test("selected sub-diagram preserves occurrence/source identities, induced edges, boundary links and cropped inert preview", async () => {
  const f = fixture(),
    record = await f.access.resolveAttachment({ context: f.context(["o-a", "o-b"]) });
  const value = decoded(record.snapshot);
  assert.equal(value.graph.scope, "selection");
  assert.deepEqual(
    value.graph.nodes.map((node) => node.occurrenceId),
    ["o-a", "o-b"],
  );
  assert.deepEqual(
    value.graph.nodes.map((node) => node.entityId),
    ["a", "b"],
  );
  assert.deepEqual(
    value.graph.edges.map((edge) => edge.occurrenceId),
    ["e-ab"],
  );
  assert.deepEqual(
    value.graph.boundary.map((edge) => edge.occurrenceId),
    ["e-bc"],
  );
  assert.equal(
    value.graph.nodes[0].bounds.x,
    4000,
    "semantic geometry retains its original coordinates",
  );
  assert.ok(
    value.preview.svg.includes("translate(0 0)"),
    "the preview is cropped to the selected excerpt",
  );
  assert.ok(!value.preview.svg.includes("<script>"));
  assert.ok(value.preview.svg.includes("&lt;script&gt;"));
  assert.deepEqual(value.link, {
    modelId: "model",
    viewId: "main",
    nodeIds: ["o-a", "o-b"],
    edgeIds: [],
  });
  assert.equal(
    f.snapshot.document.views.main.nodes["o-a"].x,
    4000,
    "preview construction never writes layout",
  );
});

test("edge-only selection includes endpoints without pretending they were selected", async () => {
  const f = fixture(),
    value = decoded(
      (await f.access.resolveAttachment({ context: f.context([], ["e-bc"]) })).snapshot,
    );
  assert.deepEqual(
    value.graph.nodes.map((node) => node.occurrenceId),
    ["o-b", "o-c"],
  );
  assert.ok(value.graph.nodes.every((node) => !node.selected && node.includedForEdge));
  assert.deepEqual(
    value.graph.edges.map((edge) => [edge.occurrenceId, edge.selected]),
    [["e-bc", true]],
  );
  assert.deepEqual(value.link.nodeIds, []);
});

test("a prompt captures its view including selection, while an explicit attachment contains only its excerpt", async () => {
  const f = fixture(),
    context = f.context(["o-b"]);
  const prompt = decoded(await f.access.captureContext(context));
  const excerpt = decoded((await f.access.resolveAttachment({ context })).snapshot);
  assert.equal(prompt.graph.scope, "view");
  assert.equal(prompt.graph.nodes.length, 3);
  assert.deepEqual(
    prompt.graph.nodes.filter((node) => node.selected).map((node) => node.occurrenceId),
    ["o-b"],
  );
  assert.equal(excerpt.graph.nodes.length, 1);
  f.snapshot.document.entities.b.label = "Later";
  assert.ok(
    !JSON.stringify(prompt).includes("Later"),
    "captured values are detached from later source edits",
  );
});

test("attachment fingerprint permits unrelated edits but detects selected object, geometry, boundary or deletion changes", async () => {
  const f = fixture(),
    record = attachment(await f.access.resolveAttachment({ context: f.context(["o-a"]) }));
  f.snapshot.document.entities.c.label = "Unrelated";
  f.change();
  await f.access.validateAttachment(record);
  const unchanged = await f.access.resolveAttachment({ context: f.context(["o-a"]) });
  assert.equal(
    unchanged.sourceDigest,
    record.sourceDigest,
    "source revision and preview IDs do not define excerpt identity",
  );
  f.snapshot.document.entities.a.label = "Changed";
  f.change();
  await assert.rejects(
    f.access.validateAttachment(record),
    (error) => error instanceof AgentError && error.code === "ATTACHMENT_CHANGED",
  );
  f.snapshot.document.entities.a.label = "<script>alert(1)</script>";
  f.change();
  f.snapshot.document.views.main.nodes["o-a"].x++;
  await assert.rejects(f.access.validateAttachment(record), /changed/);
  f.snapshot.document.views.main.nodes["o-a"].x--;
  f.snapshot.document.relationships.ab.label = "Boundary changed";
  await assert.rejects(f.access.validateAttachment(record), /changed/);
  delete f.snapshot.document.views.main.nodes["o-a"];
  await assert.rejects(f.access.validateAttachment(record), /unavailable or changed/);
});

test("capture rejects a source race and never silently drops an oversized explicit selection", async () => {
  const f = fixture(),
    earlier = f.context(["o-a"]);
  f.change();
  await assert.rejects(
    f.access.captureContext(earlier),
    (error) => error instanceof AgentError && error.code === "CONTEXT_CHANGED",
  );
  for (let i = 0; i < 100; i++) {
    const id = `extra-${i}`;
    f.snapshot.document.views.main.nodes[id] = {
      id,
      entityId: "a",
      x: i * 200,
      y: 0,
      width: 160,
      height: 80,
    };
  }
  const overview = decoded(await f.access.captureContext(f.context()));
  assert.equal(overview.graph.truncated, true);
  assert.equal(overview.graph.counts.nodes, 103);
  assert.ok(Buffer.byteLength(JSON.stringify(overview)) <= 60 * 1024);
  await assert.rejects(
    f.access.resolveAttachment({
      context: f.context(Object.keys(f.snapshot.document.views.main.nodes)),
    }),
    (error) => error instanceof AgentError && error.code === "CONTEXT_SELECTION_TOO_LARGE",
  );
});

test("viewport capture freezes camera and filters, excludes an outside selection, and keeps saved geometry authoritative", async () => {
  const f = fixture();
  const scope = {
    kind: "viewport" as const,
    bounds: { x: 4230, y: 3010, width: 40, height: 15 },
    zoom: 1.5,
  };
  const captured = await f.access.resolveAttachment({
    context: { ...f.context(["o-a"], ["e-bc"]), scope },
  });
  const value = decoded(captured.snapshot),
    budget = agentSnapshotBudget(captured.snapshot);
  assert.equal(value.graph.scope, "viewport");
  assert.deepEqual(
    value.graph.nodes.map((node) => node.occurrenceId),
    ["o-b"],
  );
  assert.deepEqual(value.graph.edges, []);
  assert.deepEqual(value.source.scope, scope);
  assert.deepEqual(value.source.nodeIds, ["o-a"]);
  assert.equal(budget.omittedSelectedNodes, 1);
  assert.equal(budget.omittedSelectedEdges, 1);
  assert.ok(value.graph.nodes.every((node) => !node.selected && !node.includedForEdge));
  scope.bounds.x = 0;
  assert.equal(
    value.source.scope?.bounds.x,
    4230,
    "the captured camera is detached from subsequent browser changes",
  );
  f.snapshot.document.entities.c.label = "Unrelated changed object";
  f.change();
  await f.access.validateAttachment(attachment(captured));
  f.snapshot.document.entities.b.label = "Relevant changed object";
  f.change();
  await assert.rejects(f.access.validateAttachment(attachment(captured)), /changed/);
});

test("a visible route includes offscreen endpoints without claiming explicit selection or importing filtered-out relationships", async () => {
  const f = fixture();
  const scope = {
    kind: "viewport" as const,
    bounds: { x: 4170, y: 3035, width: 20, height: 10 },
    zoom: 2,
  };
  const value = decoded(await f.access.captureContext({ ...f.context(), scope }));
  assert.deepEqual(
    value.graph.nodes.map((node) => node.occurrenceId),
    ["o-a", "o-b"],
  );
  assert.deepEqual(
    value.graph.edges.map((edge) => edge.occurrenceId),
    ["e-ab"],
  );
  assert.ok(value.graph.nodes.every((node) => !node.selected && !node.includedForEdge));
  assert.ok(
    (value.graph.nodes as Array<{ includedForViewportEdge?: boolean }>).every(
      (node) => node.includedForViewportEdge,
    ),
  );
  const filtered = decoded(
    await f.access.captureContext({
      ...f.context(),
      scope: {
        ...scope,
        bounds: { x: 4000, y: 3000, width: 1000, height: 100 },
        filter: { nodeIds: ["o-b"], edgeIds: [], label: "Only B" },
      },
    }),
  );
  assert.deepEqual(
    filtered.graph.nodes.map((node) => node.occurrenceId),
    ["o-b"],
  );
  assert.deepEqual(filtered.graph.edges, []);
  assert.deepEqual(filtered.graph.boundary, []);
  await assert.rejects(
    f.access.captureContext({
      ...f.context(),
      scope: { ...scope, filter: { nodeIds: ["missing"], edgeIds: [] } },
    }),
    (error) => error instanceof AgentError && error.code === "CONTEXT_FILTER_CHANGED",
  );
});

test("context budgets count exact UTF-8 payload bytes and explain property, label and preview omissions", async () => {
  const f = fixture();
  f.snapshot.document.entities.b.properties = { long: "界".repeat(2000) };
  f.snapshot.document.entities.b.label = "B".repeat(900);
  const snapshot = await f.access.captureContext(f.context(["o-b"]));
  const budget = agentSnapshotBudget(snapshot);
  assert.equal(budget.bytes, Buffer.byteLength(JSON.stringify(snapshot)));
  assert.equal(budget.previewBytes, Buffer.byteLength(decoded(snapshot).preview.svg));
  assert.equal(budget.nodes.included, 3);
  assert.equal(budget.nodes.total, 3);
  assert.equal(budget.truncatedProperties, 1);
  assert.equal(budget.shortenedLabels, 1);
  assert.equal(budget.truncated, true);
  assert.equal(budget.propertyByteLimit, 640);
  const graph = snapshot.graph as { nodes: Array<{ properties: unknown }> };
  assert.ok(
    graph.nodes.every(
      (node) => Buffer.byteLength(JSON.stringify(node.properties)) <= budget.propertyByteLimit!,
    ),
  );
});
