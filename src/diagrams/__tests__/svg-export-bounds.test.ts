import assert from "node:assert/strict";
import test from "node:test";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { compileSvgExport } from "../export/svg.js";

test("full SVG bounds include the smooth quadratic route beyond its endpoint nodes", () => {
  const profile: Profile = {
    id: "svg-bounds",
    version: "1",
    label: "Bounds",
    description: "",
    constraints: [],
    nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#456" }],
    edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
  };
  const document = createDocument({ id: "curve-bounds", name: "Curve bounds" }, profile),
    view = document.views.main;
  for (const [id, x] of [
    ["a", 0],
    ["b", 1000],
  ] as const) {
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y: 0, width: 100, height: 60 };
  }
  document.relationships.ab = {
    id: "ab",
    type: "flow",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  view.edges.ab = {
    id: "ab",
    relationshipId: "ab",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    routing: "smooth",
    routeMode: "manual",
    routingPoints: [
      { x: 50, y: 800 },
      { x: 1050, y: 800 },
    ],
  };
  view.layout = { caption: "hidden" };
  const snapshot: ModelSnapshot = { document, checksum: "curve-bounds" },
    before = structuredClone(snapshot);
  const exported = compileSvgExport(snapshot, profile, { viewId: "main" });
  assert.equal(exported.completeness, "complete");
  const svg = exported.artifacts[0].content;
  const path = svg.match(/<path d="([^"]+)"/)?.[1];
  assert.equal(path, "M 50,60 Q 50,800 550,800 Q 1050,800 1050,60");

  const match = svg.match(/viewBox="([^"]+)"/);
  assert(match);
  const [x, y, width, height] = match[1].split(/\s+/).map(Number);
  // Each quadratic is monotone on both axes. The endpoints and the join
  // give the full path extrema, with room for its outline stroke.
  const margin = 1;
  assert(
    x <= 50 - margin &&
      y <= 60 - margin &&
      x + width >= 1050 + margin &&
      y + height >= 800 + margin,
    `The full visible curve must fit inside exported viewBox ${match[1]}.`,
  );
  assert.deepEqual(snapshot, before);
});
