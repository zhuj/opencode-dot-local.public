import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import {
  DEFAULT_CONNECTION_PREFERENCES,
  resolveConnectionPreferences,
} from "../connection-preferences.js";
import type { Bounds, ModelDocument, Profile } from "../contracts.js";
import { applyOperations, createDocument, operationSchema, parseDocument } from "../domain.js";
import { restoreOperations } from "../editing.js";
import { DEFAULT_FORCE_LAYOUT_OPTIONS, ForceLayoutSimulation } from "../force-layout.js";
import { planViewLayout } from "../layout.js";
import { defaultLayoutOptions, layoutActionOptions } from "../layout-actions.js";
import {
  enhancedLayeredLayoutOptionsSchema,
  layeredLayoutOptionsSchema,
  schematicOptionsSchema,
  typedLayoutOptionsSchema,
} from "../layout-planning.js";
import { planLiveHierarchyRoutes } from "../live-hierarchy-routing.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { inflate, segmentCrossesRectangle } from "../schematic-geometry.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { routeSchematicEdgesSync } from "../schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";
import { scoreTypedRoutes } from "../typed-layout/route-quality.js";

const profile: Profile = {
  id: "layout-distances",
  version: "1.0.0",
  label: "Distances",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#456" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
function fixture(): ModelDocument {
  const document = createDocument({ id: "layout-distances", name: "Distances" }, profile);
  for (const [index, id] of ["a", "b", "c", "d", "e"].entries()) {
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    document.views.main.nodes[id] = {
      id,
      entityId: id,
      x: 60 + index * 360,
      y: (index % 2) * 280,
      width: 100,
      height: 60,
    };
  }
  document.relationships.ab = {
    id: "ab",
    type: "flow",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  document.views.main.edges.ab = {
    id: "ab",
    relationshipId: "ab",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [
      { x: 250, y: -200 },
      { x: 480, y: -200 },
    ],
  };
  document.views.main.nodeHints = { e: { pinned: true } };
  return document;
}
function nodeGap(a: Bounds, b: Bounds): number {
  return Math.hypot(
    Math.max(0, b.x - a.x - a.width, a.x - b.x - b.width),
    Math.max(0, b.y - a.y - a.height, a.y - b.y - b.height),
  );
}
function assertNodeGaps(document: ModelDocument, distance: number): void {
  const nodes = Object.values(document.views.main.nodes);
  for (const [index, a] of nodes.entries())
    for (const b of nodes.slice(index + 1))
      assert(nodeGap(a, b) >= distance - 0.002, `${a.id}/${b.id}: ${nodeGap(a, b)} < ${distance}`);
}
const body = (id: string, x: number, y: number, width = 100, height = 60): SchematicNode => {
  const occurrence = { id, entityId: id, x, y, width, height };
  return {
    occurrence,
    envelope: occurrence,
    type: profile.nodeTypes[0],
    band: { id: "main", order: 0 },
  };
};
function obstacleGeometry() {
  const nodes = [body("a", 0, 0), body("b", 800, 0), body("wall", 350, -20, 180, 100)];
  const edge: SchematicEdge = {
    occurrence: {
      id: "ab",
      relationshipId: "ab",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "b",
      routing: "orthogonal-rounded",
      routeMode: "auto",
    },
    relationship: { id: "ab", type: "flow", sourceId: "a", targetId: "b", properties: {} },
    type: profile.edgeTypes[0],
    role: { role: "association", direction: "forward" },
    caption: "",
  };
  return { nodes, edge };
}
function obstacleDocument(): ModelDocument {
  const document = createDocument({ id: "distances-obstacle", name: "Obstacle" }, profile),
    { nodes, edge } = obstacleGeometry();
  for (const node of nodes) {
    document.entities[node.occurrence.id] = {
      id: node.occurrence.id,
      type: "box",
      label: node.occurrence.id,
      properties: {},
    };
    document.views.main.nodes[node.occurrence.id] = node.occurrence;
  }
  document.relationships.ab = edge.relationship;
  document.views.main.edges.ab = edge.occurrence;
  return document;
}

test("all three minimum distances resolve independently and round-trip without materializing legacy settings", () => {
  assert.deepEqual(resolveConnectionPreferences(), {
    ...DEFAULT_CONNECTION_PREFERENCES,
    minimumNodeDistance: 24,
    minimumNodeEdgeDistance: 10,
    minimumEdgeDistance: 18,
  });
  const saved = Object.freeze({
    spacing: 72,
    minimumNodeDistance: 80,
    minimumNodeEdgeDistance: 30,
  });
  assert.deepEqual(resolveConnectionPreferences(saved, { minimumNodeEdgeDistance: 45 }), {
    ...DEFAULT_CONNECTION_PREFERENCES,
    minimumNodeDistance: 80,
    minimumNodeEdgeDistance: 45,
  });
  const original = fixture();
  original.views.main.layout = { spacing: 72 };
  assert.deepEqual(parseDocument(original).views.main.layout, { spacing: 72 });
  const settings = {
    minimumNodeDistance: 100,
    minimumNodeEdgeDistance: 40,
    minimumEdgeDistance: 32,
  };
  const changed = applyOperations(original, profile, [
    { kind: "updateViewLayout", viewId: "main", settings },
  ]);
  assert.deepEqual(parseDocument(changed).views.main.layout, settings);
  assert.deepEqual(
    applyOperations(changed, profile, restoreOperations(changed, original, profile)).views,
    original.views,
  );
  for (const [field, minimum, maximum] of [
    ["minimumNodeDistance", 4, 240],
    ["minimumNodeEdgeDistance", 4, 120],
    ["minimumEdgeDistance", 4, 120],
  ] as const) {
    for (const value of [minimum, maximum, (minimum + maximum) / 2])
      assert(
        operationSchema.safeParse({
          kind: "updateViewLayout",
          viewId: "main",
          settings: { [field]: value },
        }).success,
      );
    for (const value of [minimum - 0.1, maximum + 0.1, NaN, Infinity]) {
      assert.throws(() => resolveConnectionPreferences({ [field]: value }));
      assert(
        !operationSchema.safeParse({
          kind: "updateViewLayout",
          viewId: "main",
          settings: { [field]: value },
        }).success,
      );
    }
  }
});

test("standard actions and live options release pins/manual routes while API schemas preserve an omitted protection choice", () => {
  const document = fixture();
  for (const preset of ["hierarchy", "flow", "route"] as const) {
    const defaults = layoutActionOptions(document, profile, "main", { preset });
    assert.equal(defaults.respectPins, false);
    assert.equal(defaults.preserveManualRoutes, false);
    const protectedOptions = layoutActionOptions(document, profile, "main", {
      preset,
      respectPins: true,
      preserveManualRoutes: true,
    });
    assert.equal(protectedOptions.respectPins, true);
    assert.equal(protectedOptions.preserveManualRoutes, true);
  }
  assert.equal(defaultLayoutOptions(document, profile, "main").respectPins, false);
  for (const [schema, input] of [
    [schematicOptionsSchema, {}],
    [typedLayoutOptionsSchema, { algorithm: "typed", layoutId: "example" }],
    [layeredLayoutOptionsSchema, { algorithm: "layered" }],
    [enhancedLayeredLayoutOptionsSchema, { algorithm: "layered-enhanced" }],
  ] as const) {
    const options = schema.parse(input);
    assert.equal(options.respectPins, schema === typedLayoutOptionsSchema ? undefined : false);
    for (const respectPins of [false, true])
      assert.equal(schema.parse({ ...input, respectPins }).respectPins, respectPins);
    assert.equal(
      options.preserveManualRoutes,
      undefined,
      "Keep omission available for Balanced and ArchiMate defaults until planning.",
    );
    for (const preserveManualRoutes of [false, true])
      assert.equal(
        schema.parse({ ...input, preserveManualRoutes }).preserveManualRoutes,
        preserveManualRoutes,
      );
  }
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.respectPins, false);
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.preserveManualRoutes, false);
});

for (const algorithm of ["layered", "layered-enhanced", "radial", "grid", "circle"] as const)
  test(`${algorithm} honors node gaps and explicit pin/manual opt-in`, () => {
    const before = fixture(),
      copy = structuredClone(before);
    const options = {
      algorithm,
      direction: "right" as const,
      spacing: 24,
      minimumNodeDistance: 120,
    };
    const plan = planViewLayout(before, profile, "main", options);
    assert(plan.nodeCount > 0, plan.warnings.join("\n"));
    const after = applyOperations(before, profile, plan.operations);
    assertNodeGaps(after, 120);
    assert.notDeepEqual(
      after.views.main.nodes.e,
      before.views.main.nodes.e,
      "saved pin is released by default",
    );
    assert.deepEqual(after.views.main.edges.ab.routingPoints, []);
    assert.equal(after.views.main.edges.ab.routeMode, "auto");
    assert.equal(
      after.views.main.edges.ab.routing,
      "polyline",
      "layout does not remove an explicit style without Reset routes",
    );
    const protectedPlan = planViewLayout(before, profile, "main", {
      ...options,
      respectPins: true,
      preserveManualRoutes: true,
    });
    const protectedView = applyOperations(before, profile, protectedPlan.operations).views.main;
    for (const id of ["a", "b", "e"])
      assert.deepEqual(protectedView.nodes[id], before.views.main.nodes[id]);
    assert.deepEqual(protectedView.edges.ab, before.views.main.edges.ab);
    for (const id of ["c", "d"])
      for (const other of ["a", "b", "e"])
        assert(nodeGap(protectedView.nodes[id], protectedView.nodes[other]) >= 120 - 0.002);
    assert.deepEqual(before, copy);
  });

test("Schematic uses the node minimum for sibling packing in all four directions and preserves explicit fixed endpoints", async () => {
  for (const direction of ["right", "left", "down", "up"] as const) {
    const before = fixture(),
      options = {
        operation: "arrange-route" as const,
        arrangement: "banded" as const,
        direction,
        spacing: 24,
        caption: "hidden" as const,
      };
    const compact = applyOperations(
      before,
      profile,
      (await planSchematicLayout(before, profile, "main", { ...options, minimumNodeDistance: 24 }))
        .operations,
    );
    const spacious = applyOperations(
      before,
      profile,
      (await planSchematicLayout(before, profile, "main", { ...options, minimumNodeDistance: 140 }))
        .operations,
    );
    assertNodeGaps(spacious, 140);
    assert.notDeepEqual(
      spacious.views.main.nodes,
      compact.views.main.nodes,
      "the control changes real arrangement",
    );
    const protectedResult = applyOperations(
      before,
      profile,
      (
        await planSchematicLayout(before, profile, "main", {
          ...options,
          respectPins: true,
          preserveManualRoutes: true,
          minimumNodeDistance: 80,
        })
      ).operations,
    );
    for (const id of ["a", "b", "e"])
      assert.deepEqual(protectedResult.views.main.nodes[id], before.views.main.nodes[id]);
    assert.deepEqual(protectedResult.views.main.edges.ab, before.views.main.edges.ab);
  }
});

test("automatic routes and quality checks enforce the same requested node-edge distance", () => {
  const { nodes, edge } = obstacleGeometry();
  let previous: ReturnType<typeof routeSchematicEdgesSync> | undefined;
  for (const distance of [4, 36, 100]) {
    const result = routeSchematicEdgesSync(nodes, [edge], { minimumNodeEdgeDistance: distance });
    assert.deepEqual(result.failed, [], result.warnings.join("\n"));
    const points = result.paths.ab,
      obstacle = inflate(nodes[2].envelope, distance);
    for (let index = 1; index < points.length; index++)
      assert(!segmentCrossesRectangle(points[index - 1], points[index], obstacle));
    const quality = scoreTypedRoutes({
      nodes,
      routes: [{ edge, points }],
      minimumNodeEdgeDistance: distance,
    });
    assert.equal(quality.obstacleViolations, 0);
    assert.equal(quality.invalidRoutes, 0);
    assert(
      scoreTypedRoutes({ nodes, routes: [{ edge, points }], minimumNodeEdgeDistance: distance + 1 })
        .obstacleViolations > 0,
      "the oracle detects an actual boundary, not an unused option",
    );
    if (previous) assert.notDeepEqual(result.paths.ab, previous.paths.ab);
    previous = result;
  }
});

test("increasing node-edge clearance invalidates old reusable geometry, including after movement", async () => {
  const { nodes, edge } = obstacleGeometry();
  const original = routeSchematicEdgesSync(nodes, [edge], { minimumNodeEdgeDistance: 4 });
  const saved = { ...edge, occurrence: { ...edge.occurrence, ...original.edges.ab } };
  const changed = routeSchematicEdgesSync(nodes, [saved], {
    minimumNodeEdgeDistance: 60,
    reuseRoutes: true,
  });
  assert.equal(changed.invalidatedRoutes, 1);
  assert.deepEqual(changed.failed, []);
  const before = obstacleDocument();
  before.views.main.layout = { minimumNodeEdgeDistance: 60, connectionRouting: "perpendicular" };
  const planned = await planSchematicLayout(before, profile, "main", {
    operation: "route-only",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
  });
  const routed = applyOperations(before, profile, planned.operations),
    wall = routed.views.main.nodes.wall;
  const moved = applyOperations(routed, profile, [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "wall",
      bounds: { x: wall.x, y: wall.y - 80, width: wall.width, height: wall.height },
    },
  ]);
  const view = moved.views.main,
    ports = portsForView(moved, profile, view),
    occurrence = view.edges.ab;
  const points = viewRoutePoints(
    moved,
    occurrence,
    view.nodes.a,
    view.nodes.b,
    ports,
    profile.nodeTypes[0],
    profile.nodeTypes[0],
    view.layout,
  );
  const obstacle = inflate(view.nodes.wall, 60);
  for (let index = 1; index < points.length; index++)
    assert(!segmentCrossesRectangle(points[index - 1], points[index], obstacle));
  assert.equal(occurrence.routing, routed.views.main.edges.ab.routing);
  assert.equal(occurrence.routeMode, routed.views.main.edges.ab.routeMode);
});

test("typed ArchiMate honors the node gap with protection defaulted on or explicitly disabled", async () => {
  const typedProfile = new ProfileRegistry().get("archimate4");
  let document = createDocument({ id: "typed-distances", name: "Typed distances" }, typedProfile);
  document = applyOperations(document, typedProfile, [
    { kind: "setViewType", viewId: "main", viewTypeId: "process" },
  ]);
  for (const [index, id] of ["a", "b", "c", "d"].entries()) {
    document.entities[id] = { id, type: "process", label: id, properties: {} };
    document.views.main.nodes[id] = {
      id,
      entityId: id,
      x: index * 20,
      y: index * 10,
      width: 140,
      height: 70,
    };
  }
  document.views.main.nodeHints = { d: { pinned: true } };
  const options = {
    algorithm: "typed",
    layoutId: "archimate.process-spine",
    direction: "right",
    spacing: 24,
    minimumNodeDistance: 140,
    routeEdges: false,
  } as const;
  const protectedPlan = await planTypedViewLayout(document, typedProfile, "main", options);
  const protectedView = applyOperations(document, typedProfile, protectedPlan.operations);
  assertNodeGaps(protectedView, 140);
  assert.deepEqual(protectedView.views.main.nodes.d, document.views.main.nodes.d);
  const plan = await planTypedViewLayout(document, typedProfile, "main", {
    ...options,
    respectPins: false,
  });
  const after = applyOperations(document, typedProfile, plan.operations);
  assertNodeGaps(after, 140);
  assert.notDeepEqual(after.views.main.nodes.d, document.views.main.nodes.d);
});

test("settled live routing releases a blocked authored route by default and keeps it exact on explicit preservation", async () => {
  const before = obstacleDocument();
  Object.assign(before.views.main.edges.ab, {
    routeMode: "manual",
    routingPoints: [
      { x: 250, y: 30 },
      { x: 650, y: 30 },
    ],
  });
  const options = { direction: "right" as const, spacing: 72, minimumNodeEdgeDistance: 48 };
  const plan = await planLiveHierarchyRoutes(before, profile, "main", options);
  assert.equal(plan.liveRouting.obstacleViolations, 0, plan.warnings.join("\n"));
  const after = applyOperations(before, profile, plan.operations);
  assert.equal(after.views.main.edges.ab.routeMode, "auto");
  assert.notDeepEqual(
    after.views.main.edges.ab.routingPoints,
    before.views.main.edges.ab.routingPoints,
  );
  const protectedPlan = await planLiveHierarchyRoutes(before, profile, "main", {
    ...options,
    preserveManualRoutes: true,
  });
  assert.deepEqual(protectedPlan.operations, []);
  assert(protectedPlan.liveRouting.obstacleViolations > 0);
  assert.equal(protectedPlan.liveRouting.preservedManualEdges, 1);
});

test("free and hierarchical live simulations enforce feasible node spacing within per-tick movement limits and keep explicit session pins exact", () => {
  for (const mode of ["free", "hierarchical"] as const)
    for (const minimumNodeDistance of [24, 80, 160]) {
      const graph = {
        nodes: [
          { id: "a", x: 0, y: 0, width: 100, height: 60 },
          { id: "b", x: 0, y: 0, width: 100, height: 60 },
        ],
        edges: [],
      };
      const simulation = new ForceLayoutSimulation(graph, {
        mode,
        minimumNodeDistance,
        repelForce: 0,
        keepSettling: true,
        maxVelocity: 12,
      });
      while (!simulation.stats.settled && simulation.stats.ticks < 10000) {
        const before = simulation.positions();
        simulation.tick();
        const after = simulation.positions();
        for (let index = 0; index < graph.nodes.length; index++)
          assert(
            Math.hypot(
              after[index * 2] - before[index * 2],
              after[index * 2 + 1] - before[index * 2 + 1],
            ) < 12.001,
          );
      }
      assert(simulation.stats.settled);
      const points = simulation.positions();
      assert(
        nodeGap(
          { ...graph.nodes[0], x: points[0], y: points[1] },
          { ...graph.nodes[1], x: points[2], y: points[3] },
        ) >=
          minimumNodeDistance - 0.002,
      );
      simulation.updatePositions([{ id: "a", pinned: true }]);
      const fixed = simulation.positions().slice(0, 2);
      simulation.configure({ minimumNodeDistance: 200 });
      while (!simulation.stats.settled && simulation.stats.ticks < 20000) simulation.tick(24);
      assert.deepEqual(simulation.positions().slice(0, 2), fixed);
    }
});
