import assert from "node:assert/strict";
import test from "node:test";
import { measureViewEdgeLengths } from "../client/layout-metrics.js";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import { createDocument } from "../domain.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";

const profile = new ProfileRegistry().get("mindmap");
function fixture() {
  const document = createDocument({ id: "lengths", name: "Connection lengths" }, profile),
    view = document.views.main;
  for (const [id, x] of [
    ["a", 0],
    ["b", 400],
    ["isolated", 700],
  ] as const) {
    document.entities[id] = { id, type: "topic", label: id.toUpperCase(), properties: {} };
    view.nodes[id] = { id, entityId: id, x, y: 0, width: 100, height: 80 };
  }
  document.relationships.ab = {
    id: "ab",
    type: "parent",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  view.edges.manual = {
    id: "manual",
    relationshipId: "ab",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    routeMode: "manual",
    routing: "orthogonal-rounded",
    routingPoints: [
      { x: 150, y: 40 },
      { x: 150, y: 200 },
      { x: 350, y: 200 },
      { x: 350, y: 40 },
    ],
  };
  view.edges.direct = {
    id: "direct",
    relationshipId: "ab",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
  };
  return document;
}

test("whole-view length measurements include retained manual routes, parallel occurrences and isolated objects without thumbnail limits", () => {
  const document = fixture(),
    view = document.views.main;
  for (let index = 0; index < 80; index++)
    view.nodes[`repeat-${index}`] = {
      ...view.nodes.isolated,
      id: `repeat-${index}`,
      x: 700 + index * 200,
    };
  const before = structuredClone(document),
    result = measureViewEdgeLengths(document, profile, "main");
  assert.equal(result.summary.edgeCount, 2);
  assert.equal(result.summary.maxLength, 620);
  assert.equal(result.summary.totalLength, 920);
  assert.deepEqual(result.summary.byNode.a, { edgeCount: 2, maxLength: 620, totalLength: 920 });
  assert.deepEqual(result.summary.byNode.isolated, { edgeCount: 0, maxLength: 0, totalLength: 0 });
  assert.equal(Object.keys(result.summary.byNode).length, 83);
  assert.equal(result.labels.a, "A");
  assert.deepEqual(document, before);
});

test("saved bends and named endpoint ports are measured from the same full polyline used by preview drawing", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  document.entities.a.ports = [{ id: "out", label: "Out", direction: "out", side: "right" }];
  document.entities.b.ports = [{ id: "in", label: "In", direction: "in", side: "left" }];
  document.relationships.ab.sourcePortId = "out";
  document.relationships.ab.targetPortId = "in";
  const display = { mode: "structree-with-slots" } as const;
  const ports = portsForView(document, profile, view, display);
  const points = viewRoutePoints(document, view.edges.manual, view.nodes.a, view.nodes.b, ports);
  assert.deepEqual(points.slice(1, -1), view.edges.manual.routingPoints);
  assert(
    points[0].x > view.nodes.a.x + view.nodes.a.width,
    "The source anchor includes its named port tab.",
  );
  assert(points.at(-1)!.x < view.nodes.b.x, "The target anchor includes its named port tab.");
  const expected = points
    .slice(1)
    .reduce(
      (total, point, index) =>
        total + Math.hypot(point.x - points[index].x, point.y - points[index].y),
      0,
    );
  assert.equal(
    measureViewEdgeLengths(document, profile, "main", display).summary.maxLength,
    expected,
  );
});
