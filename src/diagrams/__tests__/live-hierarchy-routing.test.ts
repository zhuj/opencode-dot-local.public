import assert from "node:assert/strict";
import test from "node:test";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import type {
  DiagramDisplayOptions,
  EdgeOccurrence,
  ModelDocument,
  Profile,
} from "../contracts.js";
import { applyOperations } from "../domain.js";
import { planLiveHierarchyRoutes } from "../live-hierarchy-routing.js";
import { nodePortLayoutBounds, portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import type { SchematicNode } from "../schematic-types.js";
import {
  createTypedRouteQualityContext,
  scoreTypedRoutes,
  validTypedRoute,
} from "../typed-layout/route-quality.js";

const profile: Profile = {
  id: "live-routing",
  version: "1.0.0",
  label: "Live routing",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#456" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
const options = {
  direction: "right" as const,
  spacing: 72,
  respectPins: true,
  preserveManualRoutes: true,
};
function fixture(
  positions: Record<string, [number, number]>,
  pairs: [string, string, string][],
): ModelDocument {
  return {
    id: "routing-test",
    name: "Live routing",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      Object.keys(positions).map((id) => [
        id,
        { id, type: "box", label: id, properties: { unchanged: true } },
      ]),
    ),
    relationships: Object.fromEntries(
      pairs.map(([id, sourceId, targetId]) => [
        id,
        { id, sourceId, targetId, type: "flow", label: id, properties: { unchanged: true } },
      ]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        layout: { preset: "schematic", direction: "down", spacing: 91, caption: "hidden" },
        nodeHints: { a: { pinned: true } },
        nodes: Object.fromEntries(
          Object.entries(positions).map(([id, [x, y]]) => [
            id,
            { id, entityId: id, x, y, width: 100, height: 60 },
          ]),
        ),
        edges: Object.fromEntries(
          pairs.map(([id, source, target]) => [
            id,
            {
              id,
              relationshipId: id,
              sourceOccurrenceId: source,
              targetOccurrenceId: target,
              routeMode: "auto",
              routing: "orthogonal-rounded",
            },
          ]),
        ),
      },
    },
  };
}
function obstacleFixture() {
  const document = fixture({ a: [0, 0], b: [700, 0], wall: [300, -60] }, [["ab", "a", "b"]]);
  Object.assign(document.views.main.nodes.wall, { width: 180, height: 180 });
  return document;
}
function displayed(document: ModelDocument, display?: DiagramDisplayOptions) {
  const view = document.views.main,
    ports = portsForView(document, profile, view, display);
  const nodes: SchematicNode[] = Object.values(view.nodes).map((occurrence) => ({
    occurrence,
    type: profile.nodeTypes[0],
    ports: ports.get(occurrence.id),
    envelope: nodePortLayoutBounds(occurrence, ports.get(occurrence.id)),
    band: { id: "main", order: 0 },
  }));
  const routes = Object.values(view.edges).map((occurrence) => {
    const relationship = document.relationships[occurrence.relationshipId];
    return {
      edge: {
        occurrence,
        relationship,
        type: profile.edgeTypes[0],
        role: { role: "association" as const, direction: "forward" as const },
        caption: "",
        groupingTitle: relationship.label,
      },
      points: viewRoutePoints(
        document,
        occurrence,
        view.nodes[occurrence.sourceOccurrenceId],
        view.nodes[occurrence.targetOccurrenceId],
        ports,
        profile.nodeTypes[0],
        profile.nodeTypes[0],
      ),
    };
  });
  return { nodes, routes };
}
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

test("clear displayed routes are an exact no-op and keep saved layout preferences", async () => {
  const document = freeze(fixture({ a: [0, 0], b: [600, 0] }, [["ab", "a", "b"]]));
  const before = structuredClone(document),
    result = await planLiveHierarchyRoutes(document, profile, "main", options);
  assert.deepEqual(result.operations, []);
  assert.equal(result.nodeCount, 0);
  assert.equal(result.edgeCount, 0);
  assert.deepEqual(result.liveRouting, {
    crossings: 0,
    overlaps: 0,
    spacingViolations: 0,
    obstacleViolations: 0,
    selfIntersections: 0,
    invalidRoutes: 0,
    complete: true,
    preservedManualEdges: 0,
    failedEdges: 0,
  });
  assert.deepEqual(document, before);
});

test("a long connection is routed around a node without moving nodes or changing semantics/settings", async () => {
  const document = freeze(obstacleFixture()),
    before = structuredClone(document),
    profileBefore = structuredClone(profile);
  assert(scoreTypedRoutes({ ...displayed(document), protectManual: false }).obstacleViolations > 0);
  const stages: string[] = [];
  const result = await planLiveHierarchyRoutes(
    document,
    profile,
    "main",
    { ...options, spacing: 800 },
    (progress) => stages.push(progress.stage),
  );
  assert.equal(result.liveRouting.complete, true, result.warnings.join("\n"));
  assert.equal(result.liveRouting.failedEdges, 0);
  assert.equal(result.liveRouting.obstacleViolations, 0);
  assert.equal(result.nodeCount, 0);
  assert.equal(result.edgeCount, 1);
  assert(result.operations.length);
  for (const operation of result.operations) {
    assert.equal(operation.kind, "updateViewLayout");
    assert.deepEqual(Object.keys(operation).sort(), ["edges", "kind", "viewId"]);
  }
  const changed = applyOperations(document, profile, result.operations);
  assert.deepEqual(changed.entities, before.entities);
  assert.deepEqual(changed.relationships, before.relationships);
  assert.deepEqual(changed.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(changed.views.main.nodeHints, before.views.main.nodeHints);
  assert.deepEqual(changed.views.main.layout, before.views.main.layout);
  const geometry = displayed(changed),
    quality = scoreTypedRoutes(geometry);
  assert.equal(quality.invalidRoutes, 0);
  assert.equal(quality.obstacleViolations, 0);
  assert.equal(quality.crossings, 0);
  assert(
    geometry.routes.every((route) =>
      validTypedRoute(route, createTypedRouteQualityContext(geometry.nodes)),
    ),
  );
  assert(stages.includes("routing"));
  assert(stages.includes("verifying"));
  assert.deepEqual(document, before);
  assert.deepEqual(profile, profileBefore);
});

test("removable crossings are reduced on complete displayed routes and repeating is a no-op", async () => {
  const document = fixture({ a: [0, 100], b: [600, 100], c: [300, -200], d: [300, 400] }, [
    ["ab", "a", "b"],
    ["cd", "c", "d"],
  ]);
  assert.equal(scoreTypedRoutes({ ...displayed(document), protectManual: false }).crossings, 1);
  const result = await planLiveHierarchyRoutes(document, profile, "main", options);
  assert.equal(result.liveRouting.complete, true, result.warnings.join("\n"));
  assert.equal(result.liveRouting.crossings, 0);
  assert.equal(result.liveRouting.overlaps, 0);
  assert.equal(result.liveRouting.obstacleViolations, 0);
  assert(result.edgeCount > 0);
  const changed = applyOperations(document, profile, result.operations),
    quality = scoreTypedRoutes(displayed(changed));
  assert.equal(quality.invalidRoutes, 0);
  assert.equal(quality.crossings, result.liveRouting.crossings);
  const again = await planLiveHierarchyRoutes(changed, profile, "main", options);
  assert.deepEqual(again.operations, []);
  assert.deepEqual(again.liveRouting, result.liveRouting);
});

test("named ports and manual geometry remain exact while an independent blocked automatic route improves", async () => {
  const document = obstacleFixture();
  const extra = fixture({ m: [0, 700], n: [700, 700] }, [["manual", "m", "n"]]);
  Object.assign(document.entities, extra.entities);
  Object.assign(document.relationships, extra.relationships);
  Object.assign(document.views.main.nodes, extra.views.main.nodes);
  Object.assign(document.views.main.edges, extra.views.main.edges);
  for (const id of ["a", "m"])
    document.entities[id].ports = [{ id: "out", label: "Out", side: "right", direction: "out" }];
  for (const id of ["b", "n"])
    document.entities[id].ports = [{ id: "in", label: "In", side: "left", direction: "in" }];
  for (const id of ["ab", "manual"])
    Object.assign(document.relationships[id], { sourcePortId: "out", targetPortId: "in" });
  Object.assign(document.views.main.edges.manual, {
    routeMode: "manual",
    routing: "polyline",
    routingPoints: [
      { x: 320, y: 860 },
      { x: 520, y: 860 },
    ],
    labelPlacement: { segment: 1, ratio: 0.4, offset: -14 },
  } satisfies Partial<EdgeOccurrence>);
  const display = { mode: "structree-with-slots" } as const,
    before = structuredClone(document);
  const result = await planLiveHierarchyRoutes(freeze(document), profile, "main", {
    ...options,
    display,
  });
  assert.equal(result.liveRouting.complete, true, result.warnings.join("\n"));
  assert.equal(result.liveRouting.preservedManualEdges, 1);
  assert.equal(result.liveRouting.obstacleViolations, 0);
  assert(result.edgeCount > 0);
  const changed = applyOperations(document, profile, result.operations);
  assert.deepEqual(changed.views.main.edges.manual, before.views.main.edges.manual);
  assert.deepEqual(changed.entities, before.entities);
  assert.deepEqual(changed.relationships, before.relationships);
  assert.deepEqual(changed.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(changed.views.main.layout, before.views.main.layout);
  const geometry = displayed(changed, display),
    route = geometry.routes.find((value) => value.edge.occurrence.id === "ab")!;
  const anchor = (id: string, portId: string) => {
    const node = geometry.nodes.find((value) => value.occurrence.id === id)!;
    const port = portTabs(node.ports, node.occurrence).find((value) => value.id === portId)!;
    return { x: node.occurrence.x + port.anchor.x, y: node.occurrence.y + port.anchor.y };
  };
  assert.deepEqual(route.points[0], anchor("a", "out"));
  assert.deepEqual(route.points.at(-1), anchor("b", "in"));
  assert(validTypedRoute(route, createTypedRouteQualityContext(geometry.nodes)));
  assert.deepEqual(document, before);
});

test("manual-only crossings and obstacle violations remain visible in quality rather than being reported clean", async () => {
  const document = fixture(
    { a: [0, 100], b: [600, 100], c: [300, -200], d: [300, 400], wall: [200, 100] },
    [
      ["ab", "a", "b"],
      ["cd", "c", "d"],
    ],
  );
  for (const edge of Object.values(document.views.main.edges)) edge.routeMode = "manual";
  const result = await planLiveHierarchyRoutes(document, profile, "main", options);
  assert.deepEqual(result.operations, []);
  assert.equal(result.liveRouting.preservedManualEdges, 2);
  assert.equal(result.liveRouting.complete, true);
  assert.equal(result.liveRouting.crossings, 1);
  assert(result.liveRouting.obstacleViolations > 0);
});

test("a preserved manual route crossing itself is reported even without pair crossings or obstacle hits", async () => {
  const document = fixture({ a: [0, 0], b: [600, 0] }, [["ab", "a", "b"]]);
  Object.assign(document.views.main.edges.ab, {
    routeMode: "manual",
    routing: "polyline",
    routingPoints: [
      { x: 150, y: 30 },
      { x: 450, y: 230 },
      { x: 150, y: 230 },
      { x: 450, y: 30 },
    ],
  } satisfies Partial<EdgeOccurrence>);
  const before = structuredClone(document),
    result = await planLiveHierarchyRoutes(document, profile, "main", options);
  assert.deepEqual(result.operations, []);
  assert.equal(result.liveRouting.complete, true);
  assert.equal(result.liveRouting.selfIntersections, 1);
  assert.equal(result.liveRouting.invalidRoutes, 0);
  assert.equal(result.liveRouting.crossings, 0);
  assert.equal(result.liveRouting.overlaps, 0);
  assert.equal(result.liveRouting.obstacleViolations, 0);
  assert.equal(result.liveRouting.preservedManualEdges, 1);
  assert.deepEqual(document, before);
});

test("valid diagonal straight paths and authored diagonal bends are not invalid automatic orthogonal routes", async () => {
  for (const routing of ["polyline", "smooth", "orthogonal-rounded"] as const) {
    const document = fixture({ a: [0, 0], b: [600, 300] }, [["ab", "a", "b"]]);
    const edge = document.views.main.edges.ab;
    edge.routing = routing;
    if (routing !== "orthogonal-rounded") {
      edge.routeMode = "manual";
      edge.routingPoints = [{ x: 320, y: 160 }];
    }
    const result = await planLiveHierarchyRoutes(document, profile, "main", options);
    assert.deepEqual(result.operations, []);
    assert.equal(result.liveRouting.complete, true);
    assert.equal(result.liveRouting.invalidRoutes, 0, routing);
    assert.equal(result.liveRouting.selfIntersections, 0);
  }
});

test("an unroutable connection keeps its old path in the measured result and is explicitly incomplete", async () => {
  const document = fixture({ a: [0, 0], b: [600, 0], enclosing: [-20, -20] }, [["ab", "a", "b"]]);
  Object.assign(document.views.main.nodes.enclosing, { width: 180, height: 120 });
  const before = structuredClone(document),
    expected = scoreTypedRoutes({ ...displayed(document), protectManual: false });
  assert(expected.obstacleViolations > 0);
  const result = await planLiveHierarchyRoutes(document, profile, "main", options);
  assert.deepEqual(result.operations, []);
  assert.equal(result.liveRouting.complete, false);
  assert.equal(result.liveRouting.failedEdges, 1);
  assert.equal(result.liveRouting.obstacleViolations, expected.obstacleViolations);
  assert(result.warnings.some((warning) => warning.includes("could not be rerouted")));
  assert.deepEqual(document, before);
});

test("cancellation aborts without mutation and an exhausted budget never publishes an unchecked clean result", async () => {
  const document = obstacleFixture(),
    before = structuredClone(document),
    controller = new AbortController();
  controller.abort();
  await assert.rejects(
    planLiveHierarchyRoutes(document, profile, "main", options, undefined, {
      signal: controller.signal,
    }),
    { name: "AbortError" },
  );
  const during = new AbortController();
  await assert.rejects(
    planLiveHierarchyRoutes(
      document,
      profile,
      "main",
      options,
      (progress) => {
        if (progress.stage === "routing") during.abort();
      },
      { signal: during.signal },
    ),
    { name: "AbortError" },
  );
  const expired = await planLiveHierarchyRoutes(document, profile, "main", options, undefined, {
    budgetMs: 0,
    now: () => 0,
  });
  assert.equal(expired.liveRouting.complete, false);
  assert.deepEqual(expired.operations, []);
  assert(expired.warnings.length);
  assert.deepEqual(document, before);
});

test("the shared deadline retains the last verified improvement and marks an interrupted search incomplete", async () => {
  const document = obstacleFixture();
  const extra = fixture({ m: [0, 900], n: [600, 900], p: [300, 650], q: [300, 1200] }, [
    ["mn", "m", "n"],
    ["pq", "p", "q"],
  ]);
  Object.assign(document.entities, extra.entities);
  Object.assign(document.relationships, extra.relationships);
  Object.assign(document.views.main.nodes, extra.views.main.nodes);
  Object.assign(document.views.main.edges, extra.views.main.edges);
  document.views.main.edges.mn.routeMode = "manual";
  document.views.main.edges.pq.routeMode = "manual";
  let clock = 0,
    attempts = 0;
  const result = await planLiveHierarchyRoutes(
    document,
    profile,
    "main",
    options,
    (progress) => {
      if (progress.stage === "improving" && ++attempts === 2) clock = 100;
    },
    { budgetMs: 100, now: () => clock },
  );
  assert(result.edgeCount > 0);
  assert.equal(result.liveRouting.complete, false);
  assert.equal(result.liveRouting.crossings, 1);
  assert.equal(result.liveRouting.obstacleViolations, 0);
  const changed = applyOperations(document, profile, result.operations),
    quality = scoreTypedRoutes({ ...displayed(changed), protectManual: false });
  assert.equal(quality.crossings, result.liveRouting.crossings);
  assert.equal(quality.obstacleViolations, result.liveRouting.obstacleViolations);
  assert.deepEqual(changed.views.main.edges.mn, document.views.main.edges.mn);
  assert.deepEqual(changed.views.main.edges.pq, document.views.main.edges.pq);
});
