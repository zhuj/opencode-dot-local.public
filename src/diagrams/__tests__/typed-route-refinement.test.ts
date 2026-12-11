import assert from "node:assert/strict";
import { test } from "node:test";
import type { Point, PortDefinition } from "../contracts.js";
import { polylineLength, summarizeEdgeLengths } from "../layered-layout/metrics.js";
import { nodePortLayoutBounds, portTabs } from "../port-geometry.js";
import type { SchematicRoutedEdge } from "../schematic-sharing.js";
import type { SchematicNode } from "../schematic-types.js";
import {
  compareRouteQuality,
  createTypedRouteQualityContext,
  emptyRouteQuality,
  isRouteQualityImprovement,
  routeQualityGoodEnough,
  scoreTypedRoutes,
  validTypedRoute,
} from "../typed-layout/route-quality.js";
import { refineTypedRoutes } from "../typed-layout/route-refinement.js";

const p = (x: number, y: number): Point => ({ x, y });
function node(
  id: string,
  x: number,
  y: number,
  width = 100,
  height = 60,
  ports: PortDefinition[] = [],
): SchematicNode {
  const occurrence = { id, entityId: id, x, y, width, height };
  return {
    occurrence,
    ports,
    envelope: nodePortLayoutBounds(occurrence, ports),
    type: { id: "box", label: "Box", shape: "rect", color: "#456" },
    band: { id: "main", order: 0 },
  };
}
function route(
  id: string,
  source: string,
  target: string,
  points: Point[],
  options: {
    manual?: boolean;
    title?: string;
    sourcePort?: string;
    targetPort?: string;
  } = {},
): SchematicRoutedEdge {
  return {
    points,
    edge: {
      occurrence: {
        id,
        relationshipId: id,
        sourceOccurrenceId: source,
        targetOccurrenceId: target,
        routeMode: options.manual ? "manual" : "auto",
        routing: "orthogonal-rounded",
        routingPoints: points.slice(1, -1),
      },
      relationship: {
        id,
        type: "flow",
        label: options.title ?? id,
        sourceId: source,
        targetId: target,
        properties: {},
        ...(options.sourcePort ? { sourcePortId: options.sourcePort } : {}),
        ...(options.targetPort ? { targetPortId: options.targetPort } : {}),
      },
      type: { id: "flow", label: "Flow", sources: ["box"], targets: ["box"] },
      caption: "",
      role: { role: "association", direction: "forward" },
    },
  };
}
function detourFixture() {
  const nodes = [node("a", 0, 0), node("b", 500, 200)];
  const edge = route("ab", "a", "b", [
    p(100, 30),
    p(120, 30),
    p(120, 300),
    p(360, 300),
    p(360, 80),
    p(480, 80),
    p(480, 230),
    p(500, 230),
  ]);
  return { nodes, routes: [edge] };
}
const yieldNow = async () => {};
function assertClear(input: { nodes: SchematicNode[] }, routes: readonly SchematicRoutedEdge[]) {
  const context = createTypedRouteQualityContext(input.nodes);
  for (const edge of routes)
    if (edge.edge.occurrence.routeMode !== "manual")
      assert(validTypedRoute(edge, context), `Invalid path: ${JSON.stringify(edge.points)}`);
}

test("straight anchor-to-anchor paths are valid, score as good enough, and are not given artificial bends", async () => {
  const input = {
    nodes: [node("a", 0, 0), node("b", 500, 0)],
    routes: [route("ab", "a", "b", [p(100, 30), p(500, 30)])],
  };
  const quality = scoreTypedRoutes(input);
  assert.equal(quality.invalidRoutes, 0);
  assert.equal(quality.bends, 0);
  assert.equal(quality.detourLength, 0);
  assert.equal(routeQualityGoodEnough(quality), true);
  const result = await refineTypedRoutes(input, { checkpoint: yieldNow });
  assert.equal(result.accepted, 0);
  assert.deepEqual(result.edges, {});
  assert.deepEqual(result.routes, input.routes);
});

test("redundant collinear waypoints and backtracking excursions are simplified only into a valid improvement", async () => {
  const input = {
    nodes: [node("a", 0, 0), node("b", 500, 0)],
    routes: [
      route("ab", "a", "b", [
        p(100, 30),
        p(120, 30),
        p(220, 30),
        p(180, 30),
        p(360, 30),
        p(480, 30),
        p(500, 30),
      ]),
    ],
  };
  const before = structuredClone(input),
    result = await refineTypedRoutes(input, { checkpoint: yieldNow });
  assert.equal(result.before.overlapLength > 0, true);
  assert.equal(result.after.overlapLength, 0);
  assert(result.after.segments < result.before.segments);
  assert(result.after.axisReversals < result.before.axisReversals);
  assert(isRouteQualityImprovement(result.after, result.before));
  assertClear(input, result.routes);
  assert.deepEqual(input, before);
  assert.deepEqual(result.routes[0].points.slice(0, 2), before.routes[0].points.slice(0, 2));
  assert.deepEqual(result.routes[0].points.slice(-2), before.routes[0].points.slice(-2));
});

test("an unnecessary down-up-down route becomes monotone without moving pinned nodes", async () => {
  const input = detourFixture();
  input.nodes[0].hint = { pinned: true };
  const before = structuredClone(input),
    result = await refineTypedRoutes(input, { checkpoint: yieldNow });
  assert(result.before.axisReversals >= 2);
  assert.equal(result.after.axisReversals, 0);
  assert(result.after.length < result.before.length);
  assert.equal(result.after.obstacleViolations, 0);
  assert.equal(compareRouteQuality(result.after, result.before), -1);
  assertClear(input, result.routes);
  assert.deepEqual(input, before);
  assert.deepEqual(result.edges.ab?.labelPlacement, null);
});

test("shortcuts stay outside inflated node and port clearance even when a straight route would be shorter", async () => {
  const input = detourFixture();
  input.nodes.push(node("wall", 160, -10, 150, 270));
  const result = await refineTypedRoutes(input, { checkpoint: yieldNow });
  assert.equal(result.before.invalidRoutes, 0);
  assert(result.accepted > 0);
  assert.equal(result.after.invalidRoutes, 0);
  assert.equal(result.after.obstacleViolations, 0);
  assertClear(input, result.routes);
  assert(result.after.detourLength > 0, "A real blocking obstacle requires a detour.");
});

test("unrelated coincident parallel tracks are separated in the available corridor", async () => {
  const input = {
    nodes: [
      node("a", 0, 0),
      node("b", 500, 0),
      node("c", 0, 160),
      node("d", 500, 160),
      node("top-block", 260, -20, 70, 90),
      node("bottom-block", 260, 150, 70, 90),
      node("ceiling", 150, -200, 300, 220),
      node("floor", 150, 200, 300, 200),
    ],
    routes: [
      route("ab", "a", "b", [
        p(100, 30),
        p(120, 30),
        p(200, 30),
        p(200, 110),
        p(400, 110),
        p(400, 30),
        p(480, 30),
        p(500, 30),
      ]),
      route("cd", "c", "d", [
        p(100, 190),
        p(120, 190),
        p(200, 190),
        p(200, 110),
        p(400, 110),
        p(400, 190),
        p(480, 190),
        p(500, 190),
      ]),
    ],
  };
  const result = await refineTypedRoutes(input, { checkpoint: yieldNow, maxCandidates: 1200 });
  assert.equal(result.before.invalidRoutes, 0);
  assert(result.before.overlapLength >= 200);
  assert(result.after.overlapLength < result.before.overlapLength);
  assert.equal(result.after.overlapLength, 0);
  assert(result.after.crossings <= result.before.crossings);
  assertClear(input, result.routes);
});

test("long shared semantic trunks remain spacing conflicts under every endpoint overlap policy", () => {
  const nodes = [node("a", 0, 0), node("b", 500, 0), node("c", 500, 160)];
  const routes = [
    route("ab", "a", "b", [p(100, 30), p(120, 30), p(300, 30), p(480, 30), p(500, 30)], {
      title: "shared",
    }),
    route(
      "ac",
      "a",
      "c",
      [p(100, 30), p(120, 30), p(300, 30), p(300, 190), p(480, 190), p(500, 190)],
      { title: "shared" },
    ),
  ];
  for (const edgeOverlap of ["all", "by-type", "none"] as const) {
    const quality = scoreTypedRoutes({ nodes, routes, edgeOverlap });
    assert.equal(quality.invalidRoutes, 0);
    assert(quality.overlapLength > 0);
    assert(quality.spacingViolations > 0);
  }
  routes[1].edge.relationship = { ...routes[1].edge.relationship, label: "different group" };
  const different = scoreTypedRoutes({ nodes, routes });
  assert(different.overlapLength > 0);
});

test("perpendicular interior crossings are counted once even at a redundant bend coordinate", () => {
  const nodes = [node("a", 0, 100), node("b", 500, 100), node("c", 250, -100), node("d", 250, 300)];
  const horizontal = route("ab", "a", "b", [
    p(100, 130),
    p(120, 130),
    p(300, 130),
    p(480, 130),
    p(500, 130),
  ]);
  const vertical = route("cd", "c", "d", [
    p(300, -40),
    p(300, -20),
    p(300, 130),
    p(300, 280),
    p(300, 300),
  ]);
  const quality = scoreTypedRoutes({ nodes, routes: [horizontal, vertical] });
  assert.equal(quality.invalidRoutes, 0);
  assert.equal(quality.overlapLength, 0);
  assert.equal(quality.crossings, 1);
});

test("named anchors, port sides, sibling tabs and short diagonal terminal fans survive refinement exactly", async () => {
  const nodes = [
    node("a", 0, 0, 120, 80, [
      { id: "out", label: "Out", side: "right", direction: "out" },
      { id: "other", label: "Other", side: "right", direction: "both" },
    ]),
    node("b", 600, 160, 120, 80, [{ id: "in", label: "In", side: "left", direction: "in" }]),
  ];
  const anchor = (index: number, id: string) => {
    const value = portTabs(nodes[index].ports, nodes[index].occurrence).find(
      (port) => port.id === id,
    )!;
    return p(
      nodes[index].occurrence.x + value.anchor.x,
      nodes[index].occurrence.y + value.anchor.y,
    );
  };
  const a = anchor(0, "out"),
    b = anchor(1, "in"),
    a1 = p(a.x + 10, a.y + 1),
    a2 = p(a.x + 14, a.y + 2),
    b1 = p(b.x - 10, b.y - 1),
    b2 = p(b.x - 14, b.y - 2);
  const input = {
    nodes,
    routes: [
      route("ab", "a", "b", [a, a1, a2, p(a2.x, 320), p(b2.x, 320), p(b2.x, 100), b2, b1, b], {
        sourcePort: "out",
        targetPort: "in",
      }),
    ],
  };
  const before = structuredClone(input),
    result = await refineTypedRoutes(input, { checkpoint: yieldNow });
  assert.equal(result.before.invalidRoutes, 0);
  assert(result.accepted > 0);
  assertClear(input, result.routes);
  assert.deepEqual(result.routes[0].points.slice(0, 3), [a, a1, a2]);
  assert.deepEqual(result.routes[0].points.slice(-3), [b2, b1, b]);
  assert.deepEqual(input, before);
});

test("a four-point local fan is not mistaken for a remote fan of the opposite endpoint", async () => {
  const nodes = [node("a", 889, 486), node("b", 886, 674)];
  const points = [p(939, 546), p(939, 556), p(936, 562), p(936, 674)];
  for (const reversed of [false, true]) {
    const input = {
      nodes,
      routes: [
        route(
          "ab",
          reversed ? "b" : "a",
          reversed ? "a" : "b",
          reversed ? [...points].reverse() : points,
        ),
      ],
    };
    const quality = scoreTypedRoutes(input);
    assert.equal(quality.invalidRoutes, 0);
    assert.equal(quality.obstacleViolations, 0);
    const result = await refineTypedRoutes(input, { checkpoint: yieldNow });
    assert.equal(result.accepted, 0);
    assert.deepEqual(result.routes[0].points, input.routes[0].points);
  }
});

test("protected and authored manual routes remain byte-for-byte while independent automatic geometry improves", async () => {
  const input = detourFixture();
  input.nodes.push(node("c", 0, 500), node("d", 500, 660));
  const manual = route("manual", "c", "d", [p(100, 530), p(300, 580), p(500, 690)], {
    manual: true,
  });
  input.routes.push(manual);
  const original = structuredClone(manual);
  const result = await refineTypedRoutes(
    { ...input, protectManual: true },
    { checkpoint: yieldNow },
  );
  assert(result.accepted > 0);
  assert.equal(
    result.before.invalidRoutes,
    0,
    "A retained diagonal is not an invalid automatic route.",
  );
  assert.equal(result.after.protectedRoutes, 1);
  assert.deepEqual(result.routes[1], original);
  assert.equal(result.edges.manual, undefined);
  const fixed = await refineTypedRoutes(
    { ...input, protectedEdgeIds: new Set(["ab"]) },
    { checkpoint: yieldNow },
  );
  assert.deepEqual(fixed.edges, {});
  assert.deepEqual(fixed.routes, input.routes);
});

test("a tempting shortcut cannot introduce a crossing through a protected manual corridor", async () => {
  const nodes = [node("a", 0, 0), node("b", 500, 0), node("c", 250, -200), node("d", 250, 200)];
  const manual = route("manual", "c", "d", [p(300, -140), p(300, 200)], { manual: true });
  const input = {
    nodes,
    routes: [
      route("ab", "a", "b", [
        p(100, 30),
        p(120, 30),
        p(120, 340),
        p(480, 340),
        p(480, 30),
        p(500, 30),
      ]),
      manual,
    ],
  };
  const result = await refineTypedRoutes(input, { checkpoint: yieldNow });
  assert.equal(result.before.invalidRoutes, 0);
  assert.equal(result.before.crossings, 0);
  assert(result.accepted > 0);
  assert.equal(result.after.crossings, 0);
  assert.equal(result.after.overlapLength, 0);
  assert(
    result.after.detourLength > 0,
    "The fixed manual corridor still requires going around an endpoint.",
  );
  assert.strictEqual(result.routes[1], manual);
  assert.equal(result.edges.manual, undefined);
  assertClear(input, result.routes);
  assert.deepEqual(
    result.after,
    scoreTypedRoutes({ ...input, routes: result.routes }),
    "Incremental scoring agrees with a fresh complete assessment.",
  );
});

test("the explicit manual-route override permits refinement while an explicit protected ID remains fixed", async () => {
  const input = detourFixture();
  input.routes[0].edge.occurrence.routeMode = "manual";
  const kept = await refineTypedRoutes({ ...input, protectManual: true }, { checkpoint: yieldNow });
  assert.equal(kept.accepted, 0);
  assert.strictEqual(kept.routes[0], input.routes[0]);
  const permitted = await refineTypedRoutes(
    { ...input, protectManual: false },
    { checkpoint: yieldNow },
  );
  assert(permitted.accepted > 0);
  assert.equal(permitted.after.protectedRoutes, 0);
  assert.equal(permitted.edges.ab.routeMode, "auto");
  const protectedResult = await refineTypedRoutes(
    { ...input, protectManual: false, protectedEdgeIds: new Set(["ab"]) },
    { checkpoint: yieldNow },
  );
  assert.equal(protectedResult.accepted, 0);
  assert.deepEqual(protectedResult.edges, {});
});

test("quality reports invalid obstacle corridors without mistaking a partial assessment for a winning score", () => {
  const input = {
    nodes: [node("a", 0, 0), node("b", 500, 0), node("wall", 250, 0)],
    routes: [route("ab", "a", "b", [p(100, 30), p(500, 30)])],
  };
  const quality = scoreTypedRoutes(input);
  assert(quality.invalidRoutes > 0);
  assert(quality.obstacleViolations > 0);
  const partial = scoreTypedRoutes(input, { deadline: 0, now: () => 0 });
  assert.equal(partial.complete, false);
  assert.equal(isRouteQualityImprovement(partial, quality), false);
  assert.equal(isRouteQualityImprovement(quality, partial), false);
});

test("deadline and cancellation return the last fully verified improvement and never reset the caller budget", async () => {
  const input = detourFixture();
  let now = 0,
    published = 0;
  const result = await refineTypedRoutes(input, {
    deadline: 100,
    now: () => now,
    checkpoint: yieldNow,
    onImprovement(progress) {
      published++;
      assert(progress.quality.complete);
      now = 100;
    },
  });
  assert.equal(result.stopped, "deadline");
  assert.equal(published, 1);
  assert.equal(result.accepted, 1);
  assert(result.after.complete);
  assert(isRouteQualityImprovement(result.after, result.before));
  assertClear(input, result.routes);
  const controller = new AbortController();
  controller.abort();
  const cancelled = await refineTypedRoutes(input, {
    signal: controller.signal,
    checkpoint: yieldNow,
  });
  assert.equal(cancelled.stopped, "aborted");
  assert.equal(cancelled.attempts, 0);
  assert.deepEqual(cancelled.edges, {});
  const exhausted = await refineTypedRoutes(input, { deadline: 0, now: () => 0 });
  assert.equal(exhausted.stopped, "deadline");
  assert.equal(exhausted.attempts, 0);
  assert.deepEqual(exhausted.routes, input.routes);
});

test("candidate and cooperative work budgets are bounded without publishing partially assessed geometry", async () => {
  const input = detourFixture();
  const bounded = await refineTypedRoutes(input, { maxCandidates: 1, checkpoint: yieldNow });
  assert.equal(bounded.stopped, "candidate-limit");
  assert.equal(bounded.attempts, 1);
  assert(bounded.after.complete);
  assertClear(input, bounded.routes);
  assert.deepEqual(bounded.after, scoreTypedRoutes({ ...input, routes: bounded.routes }));
  const stopped = await refineTypedRoutes(input, {
    shouldContinue: () => false,
    checkpoint: yieldNow,
  });
  assert.equal(stopped.stopped, "work-budget");
  assert.equal(stopped.attempts, 0);
  assert.equal(stopped.after.complete, false);
  assert.deepEqual(stopped.routes, input.routes);
  assert.deepEqual(stopped.edges, {});
});

test("explicit global length priorities and per-occurrence incident profiles use a lexicographic comparison", () => {
  const score = (lengths: number[]) => ({
    ...emptyRouteQuality(),
    edgeLengths: summarizeEdgeLengths(
      lengths.map((length, index) => ({
        id: `edge-${index}`,
        sourceId: index === 3 ? "b" : "a",
        targetId: index === 0 ? "b" : index === 1 || index === 3 ? "c" : "d",
        length,
      })),
      ["a", "b", "c", "d"],
    ),
  });
  const lowerMax = score([90, 90]),
    lowerTotal = score([100, 50]);
  assert.equal(compareRouteQuality(lowerMax, lowerTotal, "longest-first"), -1);
  assert.equal(compareRouteQuality(lowerTotal, lowerMax, "total-first"), -1);
  const concentrated = score([100, 100, 10, 10]),
    distributed = score([100, 10, 10, 100]);
  assert.equal(concentrated.edgeLengths.maxLength, distributed.edgeLengths.maxLength);
  assert.equal(concentrated.edgeLengths.totalLength, distributed.edgeLengths.totalLength);
  assert.equal(
    compareRouteQuality(distributed, concentrated),
    -1,
    "Equal global metrics compare the worst incident-node profiles.",
  );
  const wide = { ...lowerTotal, layerSpan: { target: 700, maximum: 1700, overflow: 1000 } };
  const compact = {
    ...lowerMax,
    crossings: 1,
    layerSpan: { target: 700, maximum: 650, overflow: 0 },
  };
  assert.equal(
    compareRouteQuality(compact, wide),
    -1,
    "A requested span precedes negotiable point crossings.",
  );
  assert.equal(
    compareRouteQuality({ ...compact, overlapLength: 10 }, wide),
    1,
    "Unwanted positive-length overlap remains ahead of span.",
  );
});

test("replacing the unique longest route recomputes global and incident maxima while retaining parallel and loop constants", async () => {
  const input = detourFixture();
  input.nodes.push(node("c", 0, -500), node("isolated", 800, -500));
  const parallel = route("parallel", "a", "b", [p(100, 30), p(300, -100), p(500, 230)], {
    manual: true,
  });
  const loop = route(
    "loop",
    "c",
    "c",
    [p(100, -470), p(180, -470), p(180, -550), p(50, -550), p(50, -500)],
    { manual: true },
  );
  input.routes.push(parallel, loop);
  const result = await refineTypedRoutes(input, { checkpoint: yieldNow, maxCandidates: 500 });
  assert(result.accepted > 0);
  assert(result.after.edgeLengths.maxLength < result.before.edgeLengths.maxLength);
  const expected = summarizeEdgeLengths(
    result.routes.map((value) => ({
      id: value.edge.occurrence.id,
      sourceId: value.edge.occurrence.sourceOccurrenceId,
      targetId: value.edge.occurrence.targetOccurrenceId,
      length: polylineLength(value.points),
    })),
    input.nodes.map((value) => value.occurrence.id),
  );
  assert.deepEqual(result.after.edgeLengths, expected);
  assert.deepEqual(result.after, scoreTypedRoutes({ ...input, routes: result.routes }));
  assert.equal(expected.byNode.a.edgeCount, 2);
  assert.equal(expected.byNode.c.edgeCount, 1);
  assert.deepEqual(expected.byNode.isolated, { edgeCount: 0, maxLength: 0, totalLength: 0 });
  assert.deepEqual(
    result.routes.find((value) => value.edge.occurrence.id === "parallel"),
    parallel,
  );
  assert.deepEqual(
    result.routes.find((value) => value.edge.occurrence.id === "loop"),
    loop,
  );
  assert.equal(result.edges.parallel, undefined);
  assert.equal(result.edges.loop, undefined);
});
