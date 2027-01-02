import assert from "node:assert/strict";
import test from "node:test";
import {
  measureBalancedPair,
  measureBalancedRoutes,
  prepareBalancedRoute,
} from "../balanced-route-geometry.js";
import { originalBalancedRoute } from "../balanced-routing.js";
import { routeSchematicEdgesSync } from "../schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";
import { SchematicWorkBudget } from "../schematic-work-budget.js";
import { comparableCrossingFixture, crossingDetourFixture } from "./fixtures/balanced-crossing.js";

const node = (id: string, x: number, y: number, width = 100, height = 100): SchematicNode => ({
  occurrence: { id, entityId: id, x, y, width, height },
  envelope: { x, y, width, height },
  band: { id: "test", order: 0 },
  type: { id: "card", label: "Card", shape: "rect", color: "#555" },
});
const edge = (id: string, source: string, target: string): SchematicEdge => ({
  occurrence: {
    id,
    relationshipId: id,
    sourceOccurrenceId: source,
    targetOccurrenceId: target,
    routing: "orthogonal-rounded",
    routeMode: "auto",
  },
  relationship: { id, type: "link", sourceId: source, targetId: target, properties: {} },
  type: {
    id: "link",
    label: "Link",
    sources: ["card"],
    targets: ["card"],
    sourceMarker: "none",
    targetMarker: "none",
  },
  role: { role: "association", direction: "forward" },
  caption: "",
});
const route = (value: SchematicEdge, nodes: SchematicNode[]) =>
  originalBalancedRoute(value, new Map(nodes.map((node) => [node.occurrence.id, node])))!;
const clean = (metrics: ReturnType<typeof measureBalancedRoutes>) => {
  for (const field of [
    "overlaps",
    "nodeCollisions",
    "captionCollisions",
    "invalidCrossings",
    "selfIntersections",
    "spacingViolations",
  ] as const)
    assert.equal(metrics[field], 0, field);
};

test("a short clean crossing beats an already-valid large crossing-free detour", () => {
  const { nodes, moving, fixed } = crossingDetourFixture(),
    before = structuredClone({ nodes, moving, fixed });
  const original = route(moving, nodes),
    originalMetrics = measureBalancedRoutes(nodes, [original, fixed]);
  clean(originalMetrics);
  assert.equal(originalMetrics.cleanCrossings, 0);
  const result = routeSchematicEdgesSync(nodes, [moving], {
    crossingPolicy: "balanced",
    edgeOverlap: "none",
    fixedRoutes: [fixed],
  });
  assert.deepEqual(result.failed, [], result.warnings.join("\n"));
  const proposal = {
    edge: { ...moving, occurrence: { ...moving.occurrence, ...result.edges.moving } },
    points: result.paths.moving,
  };
  const after = measureBalancedRoutes(nodes, [proposal, fixed]);
  clean(after);
  assert.equal(after.cleanCrossings, 1);
  assert(
    after.totalLength < originalMetrics.totalLength - 1000,
    JSON.stringify({ before: originalMetrics, after }),
  );
  assert(after.cost < originalMetrics.cost);
  assert.deepEqual(
    { nodes, moving, fixed },
    before,
    "Routing must not edit endpoint geometry or protected routes.",
  );
});

test("a comparable-length crossing-free alternative wins the finite cost comparison", () => {
  const { nodes, moving, fixed } = comparableCrossingFixture();
  const originalMetrics = measureBalancedRoutes(nodes, [route(moving, nodes), fixed]);
  clean(originalMetrics);
  assert.equal(originalMetrics.cleanCrossings, 1);
  const result = routeSchematicEdgesSync(nodes, [moving], {
    crossingPolicy: "balanced",
    edgeOverlap: "none",
    fixedRoutes: [fixed],
  });
  assert.deepEqual(result.failed, [], result.warnings.join("\n"));
  const after = measureBalancedRoutes(nodes, [
    {
      edge: { ...moving, occurrence: { ...moving.occurrence, ...result.edges.moving } },
      points: result.paths.moving,
    },
    fixed,
  ]);
  clean(after);
  assert.equal(after.cleanCrossings, 0);
  assert(
    after.totalLength < originalMetrics.totalLength + 50,
    "Avoiding a crossing must not need a large detour.",
  );
  assert(after.cost < originalMetrics.cost);
});

test("impossible geometry is reported deterministically and excluded from the partial proposal", () => {
  const nodes = [node("source", 0, 0), node("target", 400, 0), node("blocker", -20, -20, 140, 140)];
  const moving = edge("blocked-link", "source", "target");
  const first = routeSchematicEdgesSync(nodes, [moving], { crossingPolicy: "balanced" });
  const second = routeSchematicEdgesSync(nodes, [moving], { crossingPolicy: "balanced" });
  assert.deepEqual(first.failed, ["blocked-link"]);
  assert.deepEqual(first.edges, {});
  assert.deepEqual(first.paths, {});
  assert.equal(first.balanced?.unresolved.length, 1);
  assert(first.balanced?.unresolved[0].reason.includes("endpoint"));
  assert.deepEqual(second, first);
});

test("a clear existing route and label stay byte-for-byte unchanged on a tie", () => {
  const nodes = [node("source", 0, 0), node("target", 400, 0)];
  const moving = edge("unchanged", "source", "target");
  moving.caption = "kept caption";
  moving.occurrence.routingPoints = [{ x: 250, y: 50 }];
  moving.occurrence.labelPlacement = { segment: 0, ratio: 0.5, offset: -24 };
  const result = routeSchematicEdgesSync(nodes, [moving], { crossingPolicy: "balanced" });
  assert.deepEqual(result.failed, []);
  assert.equal(result.reusedRoutes, 1);
  assert.deepEqual(result.edges.unchanged, {
    routing: "orthogonal-rounded",
    routeMode: "auto",
    routingPoints: [{ x: 250, y: 50 }],
    labelPlacement: { segment: 0, ratio: 0.5, offset: -24 },
  });
});

test("omitted and avoid crossing policies preserve established routing modes", () => {
  const nodes = [node("source", 0, 0), node("blocker", 200, -20), node("target", 400, 0)];
  const moving = edge("legacy", "source", "target");
  for (const edgeOverlap of ["none", "by-type", "all"] as const) {
    const omitted = routeSchematicEdgesSync(nodes, [moving], { edgeOverlap });
    const explicit = routeSchematicEdgesSync(nodes, [moving], {
      edgeOverlap,
      crossingPolicy: "avoid",
    });
    assert.deepEqual(explicit, omitted);
    assert.equal(explicit.balanced, undefined);
  }
});

test("an exhausted shared budget never silently returns a successful incomplete proposal", () => {
  const { nodes, moving, fixed } = crossingDetourFixture();
  const result = routeSchematicEdgesSync(nodes, [moving], {
    crossingPolicy: "balanced",
    fixedRoutes: [fixed],
    workBudget: new SchematicWorkBudget(0),
  });
  assert.deepEqual(result.failed, ["moving"]);
  assert.deepEqual(result.edges, {});
  assert.equal(result.balanced?.budgetExhausted, true);
  assert(result.balanced?.unresolved[0].reason.includes("budget"));
});

test("an unassessable protected route prevents an unsafe successful partial proposal", () => {
  const { nodes, moving, fixed } = crossingDetourFixture();
  fixed.points = [
    { x: Number.NaN, y: 0 },
    { x: 550, y: 900 },
  ];
  const result = routeSchematicEdgesSync(nodes, [moving], {
    crossingPolicy: "balanced",
    fixedRoutes: [fixed],
  });
  assert.deepEqual(result.failed, ["moving"]);
  assert.deepEqual(result.edges, {});
  assert(result.balanced?.unresolved[0].reason.includes("protected"));
  assert(result.balanced?.unresolved[0].reason.includes("cannot be assessed"));
});

test("a valid partial proposal is checked against the original geometry of an unresolved edge", () => {
  const { nodes, moving, fixed } = crossingDetourFixture();
  nodes.push(
    node("blocked-source", 2000, 400),
    node("blocked-target", -200, 400),
    node("enclosure", 1980, 380, 140, 140),
  );
  const blocked = edge("blocked-link", "blocked-source", "blocked-target");
  const result = routeSchematicEdgesSync(nodes, [moving, blocked], {
    crossingPolicy: "balanced",
    fixedRoutes: [fixed],
  });
  assert.deepEqual(result.failed, ["blocked-link"], result.warnings.join("\n"));
  assert.equal(result.edges["blocked-link"], undefined);
  assert(result.edges.moving, "Keep a valid proposal separately from the blocked relationship.");
  const proposed = {
    edge: { ...moving, occurrence: { ...moving.occurrence, ...result.edges.moving } },
    points: result.paths.moving,
  };
  const retained = route(blocked, nodes);
  assert.equal(
    measureBalancedPair(
      prepareBalancedRoute(proposed, nodes),
      prepareBalancedRoute(retained, nodes),
    ).problem,
    undefined,
    "The failed relationship is still displayed, so its original route constrains every accepted proposal.",
  );
  clean(measureBalancedRoutes(nodes, [proposed, fixed]));
  assert(
    measureBalancedRoutes(nodes, [proposed, fixed, retained], { unresolvedRoutes: 1 })
      .nodeCollisions > 0,
    "Whole-view diagnostics must expose hazards left in the unresolved original.",
  );
});
