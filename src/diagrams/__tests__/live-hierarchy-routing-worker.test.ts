import assert from "node:assert/strict";
import { test } from "node:test";
import { createLayoutRunner } from "../client/schematic-layout-runner.js";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import type { Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import type { LiveHierarchyRoutingPlan } from "../live-hierarchy-routing.js";
import { portsForView } from "../port-placement.js";
import { inflate, segmentCrossesRectangle } from "../schematic-geometry.js";

const profile: Profile = {
  id: "live-options-worker",
  version: "1.0.0",
  label: "Live options",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#456" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};

test("the actual live-routing worker preserves explicit manual protection and session clearance overrides", async () => {
  const document = createDocument({ id: "live-options-worker", name: "Live options" }, profile),
    view = document.views.main;
  view.layout = { minimumNodeDistance: 24, minimumNodeEdgeDistance: 4, minimumEdgeDistance: 4 };
  for (const [id, x, y, width, height] of [
    ["a", 0, 500, 100, 60],
    ["b", 800, 500, 100, 60],
    ["c", 0, 0, 100, 60],
    ["d", 800, 0, 100, 60],
    ["wall", 350, -20, 180, 100],
    ["near", 1000, 500, 100, 60],
  ] as const) {
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y, width, height };
  }
  const manualBends = [
    { x: -600, y: -500 },
    { x: -600, y: 1000 },
  ];
  for (const [id, source, target] of [
    ["manual", "a", "b"],
    ["automatic", "c", "d"],
  ] as const) {
    document.relationships[id] = {
      id,
      type: "flow",
      sourceId: source,
      targetId: target,
      properties: {},
    };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: source,
      targetOccurrenceId: target,
      ...(id === "manual"
        ? { routeMode: "manual" as const, routing: "polyline" as const, routingPoints: manualBends }
        : { routeMode: "auto" as const, routing: "orthogonal-rounded" as const }),
    };
  }
  const before = structuredClone(document);
  const runner = createLayoutRunner({
    workerFactory: () =>
      new Worker(new URL("../client/schematic-layout-worker.ts", import.meta.url).href, {
        type: "module",
      }),
    timeoutMs: 10_000,
  });
  try {
    const plan = (await runner.plan(
      document,
      profile,
      "main",
      {
        algorithm: "schematic",
        operation: "route-only",
        arrangement: "banded",
        direction: "right",
        spacing: 72,
        caption: "hidden",
        respectPins: true,
        preserveManualRoutes: true,
        minimumNodeDistance: 180,
        minimumNodeEdgeDistance: 60,
        minimumEdgeDistance: 32,
      },
      { liveHierarchyRoutes: true },
    )) as LiveHierarchyRoutingPlan;
    assert(plan.liveRouting.complete, plan.warnings.join("\n"));
    assert.equal(plan.liveRouting.preservedManualEdges, 1);
    assert.equal(plan.liveRouting.obstacleViolations, 0);
    assert(
      plan.warnings.some((warning) => warning.includes("180-unit minimum node gap")),
      "session node distance reaches the worker even when no nodes may move",
    );
    const result = applyOperations(document, profile, plan.operations),
      after = result.views.main;
    assert.deepEqual(after.edges.manual, before.views.main.edges.manual);
    assert.deepEqual(after.nodes, before.views.main.nodes);
    assert.deepEqual(
      after.layout,
      before.views.main.layout,
      "session routing must not rewrite saved preferences",
    );
    const ports = portsForView(result, profile, after);
    const points = viewRoutePoints(
      result,
      after.edges.automatic,
      after.nodes.c,
      after.nodes.d,
      ports,
      profile.nodeTypes[0],
      profile.nodeTypes[0],
      after.layout,
    );
    const wall = inflate(after.nodes.wall, 60);
    for (let index = 1; index < points.length; index++)
      assert(
        !segmentCrossesRectangle(points[index - 1], points[index], wall),
        "route uses session clearance60, not saved4",
      );
    assert.deepEqual(document, before, "worker preview remains read-only");
  } finally {
    runner.dispose();
  }
});
