import assert from "node:assert/strict";
import test from "node:test";
import type { Bounds, Point } from "../contracts.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { inflate, SchematicSpatialIndex } from "../schematic-geometry.js";
import { reusableSchematicPath } from "../schematic-route-validation.js";
import { routeSchematicEdges } from "../schematic-routing.js";
import { type SchematicRoutedEdge, schematicOverlapProblem } from "../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

function fixture(): { nodes: SchematicNode[]; edges: SchematicEdge[] } {
  const type = { id: "box", label: "Box", shape: "rect" as const, color: "#444" };
  const nodes: SchematicNode[] = [
    [0, 0],
    [800, 400],
    [800, 800],
    [400, 1200],
  ].map(([x, y], index) => {
    const occurrence = { id: `n${index}`, entityId: `n${index}`, x, y, width: 160, height: 100 };
    const ports = [
      { id: "slot", label: "Links", direction: "both" as const, side: "right" as const },
    ];
    return {
      occurrence,
      type,
      ports,
      envelope: nodePortLayoutBounds(occurrence, ports),
      band: { id: "main", order: 0 },
    };
  });
  const edges: SchematicEdge[] = [
    [0, 1],
    [0, 2],
    [3, 2],
  ].map(([source, target], index) => ({
    occurrence: {
      id: `e${index}`,
      relationshipId: `r${index}`,
      sourceOccurrenceId: `n${source}`,
      targetOccurrenceId: `n${target}`,
      routing: "orthogonal-rounded",
    },
    relationship: {
      id: `r${index}`,
      type: "flow",
      label: "Flow",
      sourceId: `n${source}`,
      targetId: `n${target}`,
      sourcePortId: "slot",
      properties: {},
    },
    type: { id: "flow", label: "Flow", sources: ["box"], targets: ["box"] },
    role: { role: "association", direction: "forward" },
    caption: "",
    groupingTitle: "Flow",
  }));
  return { nodes, edges };
}
async function routedFixture() {
  const { nodes, edges } = fixture(),
    baseline = await routeSchematicEdges(nodes, edges, { channelDirection: "right" });
  assert.equal(baseline.failed.length, 0, baseline.warnings.join("\n"));
  return {
    nodes,
    edges: edges.map((edge) => ({
      ...edge,
      occurrence: { ...edge.occurrence, ...baseline.edges[edge.occurrence.id] },
    })),
    baseline,
  };
}
function currentIndex(nodes: readonly SchematicNode[]) {
  const obstacles = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const node of nodes)
    obstacles.add({ ...inflate(node.envelope, 10), id: node.occurrence.id });
  return { nodes: new Map(nodes.map((node) => [node.occurrence.id, node])), obstacles };
}
function assertValid(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  paths: Record<string, Point[]>,
): void {
  const current = currentIndex(nodes),
    accepted: SchematicRoutedEdge[] = [];
  for (const edge of edges) {
    const points = paths[edge.occurrence.id];
    assert(points);
    const saved = {
      ...edge,
      occurrence: {
        ...edge.occurrence,
        routing: "orthogonal-rounded" as const,
        routeMode: "auto" as const,
        routingPoints: points.slice(1, -1),
      },
    };
    assert(reusableSchematicPath(saved, current.nodes, current.obstacles), edge.occurrence.id);
    assert.equal(schematicOverlapProblem({ edge, points }, accepted, current.nodes), undefined);
    accepted.push({ edge, points });
  }
}

test("unchanged automatic routes are validated and reused exactly, without native or search work", async () => {
  const { nodes, edges, baseline } = await routedFixture(),
    before = structuredClone({ nodes, edges });
  const result = await routeSchematicEdges(nodes, edges, { reuseRoutes: true });
  assert.equal(result.reusedRoutes, 3);
  assert.equal(result.invalidatedRoutes, 0);
  assert.equal(result.nativeFallbackEdges, 0);
  assert.equal(result.repairAttempts, 0);
  assert.equal(result.libavoidUsed, false);
  assert.deepEqual(result.edges, baseline.edges);
  assert.deepEqual(result.paths, baseline.paths);
  assert.deepEqual({ nodes, edges }, before);
  assertValid(nodes, edges, result.paths);
});

test("a local node move invalidates remote diagonal leads and retains unrelated valid routes", async () => {
  const { nodes, edges, baseline } = await routedFixture();
  nodes[0].occurrence = { ...nodes[0].occurrence, y: nodes[0].occurrence.y + 30 };
  nodes[0].envelope = nodePortLayoutBounds(nodes[0].occurrence, nodes[0].ports);
  const current = currentIndex(nodes);
  assert.equal(reusableSchematicPath(edges[0], current.nodes, current.obstacles), undefined);
  assert.equal(reusableSchematicPath(edges[1], current.nodes, current.obstacles), undefined);
  const before = structuredClone({ nodes, edges }),
    result = await routeSchematicEdges(nodes, edges, { reuseRoutes: true });
  assert.equal(result.reusedRoutes, 1);
  assert.equal(result.invalidatedRoutes, 2);
  assert.deepEqual(result.paths.e2, baseline.paths.e2);
  assert.equal(result.failed.length, 0, result.warnings.join("\n"));
  assertValid(nodes, edges, result.paths);
  assert.deepEqual({ nodes, edges }, before);
});

test("a newly occupied corridor invalidates a route even when both endpoint objects are unchanged", async () => {
  const { nodes, edges, baseline } = await routedFixture();
  const path = baseline.paths.e0;
  const segment = path
    .slice(1)
    .map((b, index) => ({ a: path[index], b }))
    .find(({ a, b }) => Math.hypot(a.x - b.x, a.y - b.y) > 80);
  assert(segment);
  const { a, b } = segment;
  const occurrence = {
    id: "obstacle",
    entityId: "obstacle",
    x: (a.x + b.x) / 2 - 20,
    y: (a.y + b.y) / 2 - 20,
    width: 40,
    height: 40,
  };
  nodes.push({ occurrence, type: nodes[0].type, envelope: { ...occurrence }, band: nodes[0].band });
  const current = currentIndex(nodes);
  assert.equal(reusableSchematicPath(edges[0], current.nodes, current.obstacles), undefined);
});

for (const change of ["title", "type"] as const)
  test(`fresh ${change} changes retain already separated padded tracks`, async () => {
    const { nodes, edges, baseline } = await routedFixture();
    if (change === "title") {
      edges[1].relationship = { ...edges[1].relationship, label: "Different" };
      edges[1].groupingTitle = "Different";
    } else {
      edges[1].relationship = { ...edges[1].relationship, type: "different" };
      edges[1].type = { ...edges[1].type, id: "different" };
    }
    const result = await routeSchematicEdges(nodes, edges, { reuseRoutes: true });
    assert.equal(result.reusedRoutes, 3);
    assert.equal(result.invalidatedRoutes, 0);
    assert.deepEqual(result.paths.e0, baseline.paths.e0);
    assert.deepEqual(result.paths.e2, baseline.paths.e2);
    assert.equal(result.failed.length, 0, result.warnings.join("\n"));
    assertValid(nodes, edges, result.paths);
  });

test("current port sides, removed ports, and resized envelopes invalidate stale automatic geometry", async () => {
  const fixture = await routedFixture();
  for (const change of ["side", "removed", "envelope"] as const) {
    const { nodes, edges } = structuredClone(fixture);
    if (change === "side")
      nodes[0].ports = nodes[0].ports!.map((port) => ({ ...port, side: "left" }));
    else if (change === "removed") nodes[0].ports = [];
    else nodes[0].occurrence = { ...nodes[0].occurrence, width: 5000 };
    nodes[0].envelope = nodePortLayoutBounds(nodes[0].occurrence, nodes[0].ports);
    const current = currentIndex(nodes);
    assert.equal(
      reusableSchematicPath(edges[0], current.nodes, current.obstacles),
      undefined,
      change,
    );
  }
});

test("manual routes and malformed automatic geometry are never candidates for incremental reuse", async () => {
  const { nodes, edges } = await routedFixture(),
    current = currentIndex(nodes);
  for (const patch of [
    { routeMode: "manual" as const },
    { routing: "smooth" as const },
    { routingPoints: [{ x: Infinity, y: 0 }] },
    { routingPoints: [] },
    { routingPoints: Array.from({ length: 129 }, () => ({ x: 0, y: 0 })) },
  ]) {
    const edge = { ...edges[0], occurrence: { ...edges[0].occurrence, ...patch } };
    assert.equal(reusableSchematicPath(edge, current.nodes, current.obstacles), undefined);
  }
});

test("a saved body self-loop cannot reuse an inward bend hidden by endpoint obstacle exemptions", () => {
  const { nodes, edges } = fixture(),
    node = nodes[0];
  const edge = {
    ...edges[0],
    relationship: {
      ...edges[0].relationship,
      sourcePortId: undefined,
      targetId: node.occurrence.entityId,
    },
    occurrence: {
      ...edges[0].occurrence,
      targetOccurrenceId: node.occurrence.id,
      routing: "orthogonal-rounded" as const,
      routeMode: "auto" as const,
      routingPoints: [
        {
          x: node.occurrence.x + node.occurrence.width - 20,
          y: node.occurrence.y + node.occurrence.height / 2,
        },
      ],
    },
  };
  const current = currentIndex(nodes);
  assert.equal(reusableSchematicPath(edge, current.nodes, current.obstacles), undefined);
});
