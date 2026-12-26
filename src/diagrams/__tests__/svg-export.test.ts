import assert from "node:assert/strict";
import test from "node:test";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { compileSvgExport, svgExportFilename, svgExportRequestSchema } from "../export/svg.js";
import { exportModelSvg } from "../export/svg-service.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";
import { mermaidFixtures } from "./mermaid-export-fixtures.js";

const profile: Profile = {
  id: "svg-fixture",
  version: "1",
  label: "SVG",
  description: "",
  constraints: [],
  nodeTypes: [
    { id: "group", label: "Group", shape: "group", color: "#456" },
    { id: "box", label: "Box", shape: "rect", color: "#456" },
  ],
  edgeTypes: [
    { id: "contains", label: "Contains", sources: ["group"], targets: ["box"] },
    { id: "flow", label: "Flow", sources: ["box"], targets: ["box"], targetMarker: "open-arrow" },
  ],
};
function fixture(): ModelSnapshot {
  const document = createDocument({ id: "svg-model", name: "SVG model" }, profile),
    view = document.views.main;
  for (const [id, type, label, x, y, width, height] of [
    ["owner", "group", "Group header", 0, 0, 900, 600],
    ["a", "box", "<script>source</script>", 100, 150, 140, 80],
    ["b", "box", "Target", 600, 350, 140, 80],
    ["outside", "box", "Other view only", 1500, 100, 140, 80],
  ] as const) {
    document.entities[id] = { id, type, label, properties: {} };
    if (id !== "outside") view.nodes[id] = { id, entityId: id, x, y, width, height };
  }
  document.entities.a.ports = [
    { id: "out", label: "Named output", direction: "out", side: "right", edgeTypes: ["flow"] },
  ];
  for (const id of ["a", "b"])
    document.relationships[`owns-${id}`] = {
      id: `owns-${id}`,
      type: "contains",
      sourceId: "owner",
      targetId: id,
      properties: {},
    };
  document.relationships.link = {
    id: "link",
    type: "flow",
    label: "Caption <&>",
    sourceId: "a",
    targetId: "b",
    sourcePortId: "out",
    properties: {},
  };
  view.edges.link = {
    id: "link",
    relationshipId: "link",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    routing: "orthogonal-rounded",
    routeMode: "manual",
    routingPoints: [
      { x: 400, y: 190 },
      { x: 400, y: 390 },
    ],
    labelPlacement: { segment: 1, ratio: 0.4, offset: 20 },
  };
  view.layout = { caption: "label", connectionRouting: "perpendicular" };
  document.views.other = {
    id: "other",
    name: "Other",
    nodes: {
      outside: { id: "outside", entityId: "outside", x: 1500, y: 100, width: 140, height: 80 },
    },
    edges: {},
  };
  document.revision = 7;
  return { document, checksum: "a".repeat(64) };
}

test("SVG export preserves saved geometry, group layering, captions and source identity without writes", () => {
  const snapshot = fixture(),
    before = structuredClone(snapshot);
  const result = compileSvgExport(snapshot, profile, { viewId: "main" });
  assert.equal(result.completeness, "complete");
  assert.equal(result.artifacts.length, 1);
  const artifact = result.artifacts[0];
  assert.equal(artifact.filename, "svg-model-main.svg");
  assert.equal(artifact.mediaType, "image/svg+xml");
  assert.equal(result.manifest.model.revision, 7);
  assert.equal(result.manifest.model.checksum, snapshot.checksum);
  assert.deepEqual(result.manifest.counts, { nodes: 3, edges: 1 });
  assert(artifact.content.includes('data-group-frame="true"'));
  assert(artifact.content.includes("translate(100 150)"));
  assert(artifact.content.includes("Caption &lt;&amp;&gt;"));
  assert(artifact.content.includes("&lt;script&gt;"));
  assert(!artifact.content.includes("<script>"));
  assert(!artifact.content.includes("Other view only"));
  assert(
    artifact.content.indexOf('data-group-frame="true"') <
      artifact.content.indexOf('stroke-width="1.75"'),
  );
  assert(artifact.content.includes("dot-local-export-metadata"));
  assert.deepEqual(snapshot, before);
});

test("working and filtered SVG exports use complete logical membership with explicit sync metadata", () => {
  const snapshot = fixture(),
    projection = projectView(snapshot.document, profile, "main");
  projection.nodes = { a: projection.nodes.a };
  projection.edges = {};
  const sync = { status: "pending", confirmed: { revision: 7, checksum: snapshot.checksum } };
  const result = compileSvgExport(
    snapshot,
    profile,
    { viewId: "main", snapshot: "working", display: { mode: "structree-with-slots" } },
    { projection, sync },
  );
  assert.equal(result.completeness, "complete");
  assert.equal(result.artifacts[0].filename, "svg-model-main-working.svg");
  assert.equal(result.manifest.model.checksumScope, "last-confirmed-model");
  assert.equal(result.manifest.view.scope, "visible-view");
  assert.deepEqual(result.manifest.counts, { nodes: 1, edges: 0 });
  assert.deepEqual(result.manifest.sync, sync);
  assert(result.artifacts[0].content.includes("Named output"));
  assert(!result.artifacts[0].content.includes("Target"));
  assert(result.artifacts[0].content.includes('"snapshot":"working"'));
});

test("complete SVG files retain full relationship captions and every supplementary edge annotation", () => {
  const snapshot = fixture(),
    relation = snapshot.document.relationships.link;
  relation.label = `${"caption ".repeat(25)}visible end`;
  relation.properties = {
    sourceMultiplicity: "1..*",
    targetMultiplicity: "0..1",
    influenceStrength: "+<&>",
  };
  const result = compileSvgExport(snapshot, profile, { viewId: "main" });
  assert.equal(result.completeness, "complete");
  const svg = result.artifacts[0].content;
  assert(svg.includes("visible end"));
  assert(svg.includes('data-edge-annotation="sourceMultiplicity"'));
  assert(svg.includes(">1..*</text>"));
  assert(svg.includes('data-edge-annotation="targetMultiplicity"'));
  assert(svg.includes(">0..1</text>"));
  assert(svg.includes('data-edge-annotation="influenceStrength"'));
  assert(svg.includes(">+&lt;&amp;&gt;</text>"));
  const preview = renderViewSvg(snapshot, profile, projectView(snapshot.document, profile, "main"));
  assert(
    !preview.svg.includes("visible end"),
    "Preview text remains bounded independently from complete exports.",
  );
});

test("SVG scope rejects unavailable occurrences and explicit dangling connections instead of silently dropping them", () => {
  const snapshot = fixture();
  for (const request of [
    { viewId: "main", nodeIds: ["missing"] },
    { viewId: "main", edgeIds: ["missing"] },
    { viewId: "main", nodeIds: ["a"], edgeIds: ["link"] },
  ]) {
    const result = compileSvgExport(snapshot, profile, request);
    assert.equal(result.completeness, "blocked");
    assert.deepEqual(result.artifacts, []);
  }
  const isolated = compileSvgExport(snapshot, profile, { viewId: "main", nodeIds: ["a"] });
  assert.equal(isolated.completeness, "complete");
  assert.deepEqual(isolated.manifest.counts, { nodes: 1, edges: 0 });
  assert.throws(() => compileSvgExport(snapshot, profile, { viewId: "missing" }), /not found/);
  assert.throws(
    () =>
      compileSvgExport(
        snapshot,
        profile,
        { viewId: "other" },
        { projection: projectView(snapshot.document, profile, "main") },
      ),
    /different view/,
  );
});

test("full SVG export exceeds preview count limits while preserving their old bounded behavior", () => {
  const document = createDocument({ id: "large-svg", name: "Large SVG" }, profile),
    view = document.views.main;
  for (let i = 0; i < 225; i++) {
    const id = `n${i}`;
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    view.nodes[id] = {
      id,
      entityId: id,
      x: (i % 15) * 180,
      y: Math.floor(i / 15) * 130,
      width: 140,
      height: 80,
    };
  }
  for (let i = 0; i < 410; i++) {
    const id = `e${i}`;
    document.relationships[id] = {
      id,
      type: "flow",
      sourceId: "n0",
      targetId: "n1",
      properties: {},
    };
    view.edges[id] = { id, relationshipId: id, sourceOccurrenceId: "n0", targetOccurrenceId: "n1" };
  }
  view.layout = { caption: "hidden" };
  const snapshot = { document, checksum: "b".repeat(64) },
    projected = projectView(document, profile, "main");
  const preview = renderViewSvg(snapshot, profile, projected, 4_194_304);
  assert.equal(preview.nodes, 200);
  assert.equal(preview.edges, 400);
  const complete = compileSvgExport(snapshot, profile, {
    viewId: "main",
    limits: { bytes: 4_194_304 },
  });
  assert.equal(complete.completeness, "complete");
  assert.equal((complete.artifacts[0].content.match(/data-node-notation=/g) ?? []).length, 225);
  assert.equal((complete.artifacts[0].content.match(/stroke-width="1\.75"/g) ?? []).length, 410);
  for (const limits of [{ bytes: 4_096 }, { nodes: 200 }, { edges: 400 }]) {
    const result = compileSvgExport(snapshot, profile, { viewId: "main", limits });
    assert.equal(result.completeness, "blocked");
    assert.deepEqual(result.artifacts, []);
    assert.deepEqual(result.manifest.counts, { nodes: 225, edges: 410 });
  }
});

test("native SVG export uses its modeling scene and respects Structree graph presentation", () => {
  const { snapshot, profile: native } = mermaidFixtures().class;
  native.viewTypes = [{ id: "classes", label: "Classes", renderer: "class" }];
  const view = projectView(snapshot.document, native, "@all");
  snapshot.document.views.main = { ...view, id: "main", name: "Classes", viewTypeId: "classes" };
  const result = compileSvgExport(snapshot, native, { viewId: "main" });
  assert.equal(result.completeness, "complete");
  assert.equal(result.manifest.geometry, "derived-scene");
  assert(result.artifacts[0].content.includes("modeling-row"));
  assert(result.artifacts[0].content.includes("display name"));
  const graph = compileSvgExport(snapshot, native, {
    viewId: "main",
    display: { mode: "structree" },
  });
  assert.equal(graph.completeness, "complete");
  assert.equal(graph.manifest.view.renderer, "graph");
  assert.equal(graph.manifest.geometry, "saved-view");
  assert(!graph.artifacts[0].content.includes('class="modeling-object'));
});

test("unsupported native renderers block clearly, while their explicit Structree graph remains exportable", () => {
  const snapshot = fixture();
  const native = {
    ...profile,
    viewTypes: [{ id: "table-view", label: "Rows", renderer: "table" as const }],
  };
  snapshot.document.views.main.viewTypeId = "table-view";
  const result = compileSvgExport(snapshot, native, { viewId: "main" });
  assert.equal(result.completeness, "blocked");
  assert.deepEqual(result.artifacts, []);
  assert.equal(result.diagnostics[0].code, "SVG_RENDERER_UNSUPPORTED");
  assert.equal(
    compileSvgExport(snapshot, native, { viewId: "main", display: { mode: "structree" } })
      .completeness,
    "complete",
  );
});

test("SVG request and filenames stay bounded and filesystem independent", () => {
  assert.equal(
    svgExportRequestSchema.safeParse({ viewId: "main", filename: "../../escape.svg" }).success,
    false,
  );
  assert.equal(
    svgExportRequestSchema.safeParse({ viewId: "main", limits: { bytes: 16_777_217 } }).success,
    false,
  );
  assert.equal(svgExportRequestSchema.safeParse({ viewId: "../main" }).success, false);
  assert.equal(svgExportFilename("model", "@all"), "model-all.svg");
  assert(!svgExportFilename("../../model", "../../view").includes("/"));
  const all = compileSvgExport(fixture(), profile, { viewId: "@all" });
  assert.equal(all.completeness, "complete");
  assert.equal(all.manifest.view.all, true);
});

test("SVG host service performs one confirmed read and honors cancellation without any write capability", async () => {
  const snapshot = fixture();
  let reads = 0;
  const service = {
    async getModel() {
      reads++;
      return snapshot;
    },
    getModelProfile() {
      return profile;
    },
  };
  const result = await exportModelSvg(service, "svg-model", { viewId: "main" });
  assert.equal(result.completeness, "complete");
  assert.equal(reads, 1);
  await assert.rejects(
    exportModelSvg(service, "svg-model", { viewId: "main", snapshot: "working" }),
    /browser/,
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    exportModelSvg(service, "svg-model", { viewId: "main" }, { signal: controller.signal }),
    /abort/i,
  );
  assert.equal(reads, 1);
});
