import assert from "node:assert/strict";
import test from "node:test";
import { type Bounds, LAYOUT_DIRECTIONS, type LayoutDirection, type Point } from "../contracts.js";
import { horizontalLayout, orientLayoutPosition } from "../layout-direction.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { SchematicChannelClearance } from "../schematic-channel-clearance.js";
import { packSchematicChannels, spreadSchematicChannels } from "../schematic-channels.js";
import { refineSchematicChannels, schematicPlanExtent } from "../schematic-compaction.js";
import { inflate, SchematicSpatialIndex } from "../schematic-geometry.js";
import { reusableSchematicPath } from "../schematic-route-validation.js";
import { routeSchematicEdges } from "../schematic-routing.js";
import { type SchematicRoutedEdge, schematicOverlapProblem } from "../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";
import { SchematicWorkBudget } from "../schematic-work-budget.js";

function fixture(direction: LayoutDirection): { nodes: SchematicNode[]; edges: SchematicEdge[] } {
  const type = { id: "box", label: "Box", shape: "rect" as const, color: "#444" };
  const nodes = Array.from({ length: 16 }, (_, index) => {
    const rank = index % 4,
      peer = Math.floor(index / 4);
    const occurrence = {
      id: `n${String(index).padStart(2, "0")}`,
      entityId: `n${index}`,
      x: horizontalLayout(direction) ? rank * 500 : peer * 300,
      y: horizontalLayout(direction) ? peer * 200 : rank * 300,
      width: 160,
      height: 100,
    };
    Object.assign(occurrence, orientLayoutPosition(occurrence, occurrence, direction));
    return {
      occurrence,
      type,
      envelope: { ...occurrence },
      band: { id: "main", order: 0 },
      hint: { order: peer === 1 ? -1 : 0 },
    };
  });
  const edges = nodes.flatMap((node, index) =>
    index % 4 === 3
      ? []
      : [
          {
            occurrence: {
              id: `e${index}`,
              relationshipId: `r${index}`,
              sourceOccurrenceId: node.occurrence.id,
              targetOccurrenceId: nodes[index + 1].occurrence.id,
            },
            relationship: {
              id: `r${index}`,
              type: "flow",
              sourceId: node.occurrence.entityId,
              targetId: nodes[index + 1].occurrence.entityId,
              label: "Flow",
              properties: {},
            },
            type: { id: "flow", label: "Flow", sources: ["box"], targets: ["box"] },
            role: { role: "association" as const, direction: "forward" as const },
            caption: "",
            groupingTitle: "Flow",
          },
        ],
  );
  return { nodes, edges };
}
function relocate(
  nodes: readonly SchematicNode[],
  positions: Record<string, Bounds>,
): SchematicNode[] {
  return nodes.map((node) => {
    const occurrence = { ...node.occurrence, ...positions[node.occurrence.id] };
    return { ...node, occurrence, envelope: nodePortLayoutBounds(occurrence, node.ports) };
  });
}
function assertValid(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  paths: Record<string, Point[]>,
): void {
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node])),
    accepted: SchematicRoutedEdge[] = [];
  const obstacles = new SchematicSpatialIndex<Bounds & { id: string }>(),
    clearance = new SchematicChannelClearance();
  for (const node of nodes)
    obstacles.add({ ...inflate(node.envelope, 10), id: node.occurrence.id });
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
    assert(reusableSchematicPath(saved, byId, obstacles));
    assert.equal(schematicOverlapProblem({ edge, points }, accepted, byId), undefined);
    assert.equal(clearance.blocks(points), false);
    accepted.push({ edge, points });
    clearance.add(edge.occurrence.id, points);
  }
}

for (const direction of LAYOUT_DIRECTIONS)
  test(`packed ${direction} rows preserve ranks, explicit peer order and exact repeat positions`, () => {
    const { nodes, edges } = fixture(direction),
      before = structuredClone(nodes);
    const positions = packSchematicChannels(nodes, edges, 72, direction);
    assert(positions);
    const primary = horizontalLayout(direction) ? "x" : "y",
      cross = horizontalLayout(direction) ? "y" : "x";
    for (const node of nodes)
      assert.equal(positions[node.occurrence.id][primary], node.occurrence[primary]);
    assert(positions.n04[cross] < positions.n00[cross]);
    assert.equal(positions.n04[cross], positions.n05[cross], "different ranks share one clear row");
    assert.deepEqual(
      packSchematicChannels(relocate(nodes, positions), edges, 72, direction),
      positions,
    );
    assert.deepEqual(nodes, before);
  });

test("packed placement bounds isolated nodes and keeps annotations outside regular peer rows", () => {
  const { nodes } = fixture("right");
  nodes[0].band = { id: "notes", order: 100, annotation: true };
  const positions = packSchematicChannels(nodes, [], 72, "right");
  assert(positions);
  assert(
    positions.n00.y >
      Math.max(
        ...Object.entries(positions)
          .filter(([id]) => id !== "n00")
          .map(([, bounds]) => bounds.y),
      ),
  );
  const unsafe = structuredClone(nodes.slice(0, 1));
  unsafe[0].occurrence.y = unsafe[0].envelope.y = 999_999;
  assert.equal(packSchematicChannels(unsafe, [], 72, "right"), undefined);
});

for (const direction of LAYOUT_DIRECTIONS)
  test(`bounded ${direction} compaction accepts only a complete smaller validated plan`, async () => {
    const { nodes, edges } = fixture(direction),
      input = structuredClone({ nodes, edges });
    const spread = spreadSchematicChannels(nodes, edges, 72, direction);
    assert(spread);
    const expandedNodes = relocate(nodes, spread),
      routing = await routeSchematicEdges(expandedNodes, edges, { channelDirection: direction });
    assert.equal(routing.failed.length, 0);
    const packed = packSchematicChannels(nodes, edges, 72, direction);
    assert(packed);
    const expanded = { nodes: expandedNodes, positions: spread, routing },
      before = structuredClone(expanded);
    const result = await refineSchematicChannels(
      expanded,
      { nodes: relocate(nodes, packed), positions: packed },
      edges,
      direction,
    );
    assert.notEqual(result.mode, "none");
    assert.equal(result.plan.routing.failed.length, 0);
    assert.equal(Object.keys(result.plan.routing.edges).length, edges.length);
    assert(result.workUnits > 0 && result.workUnits <= result.workLimit);
    const extent = schematicPlanExtent(result.plan.nodes, result.plan.routing.paths);
    assert(extent.width <= result.expandedWidth && extent.height <= result.expandedHeight);
    assert(extent.width * extent.height < result.expandedWidth * result.expandedHeight);
    assertValid(result.plan.nodes, edges, result.plan.routing.paths);
    assert.deepEqual(expanded, before);
    assert.deepEqual({ nodes, edges }, input);
  });

test("an exhausted refinement budget returns the original complete plan without exposing partial geometry", async () => {
  const { nodes, edges } = fixture("right"),
    spread = spreadSchematicChannels(nodes, edges, 72, "right");
  assert(spread);
  const expandedNodes = relocate(nodes, spread),
    routing = await routeSchematicEdges(expandedNodes, edges, { channelDirection: "right" });
  const expanded = { nodes: expandedNodes, positions: spread, routing },
    before = structuredClone(expanded);
  const packed = packSchematicChannels(nodes, edges, 72, "right");
  assert(packed);
  const result = await refineSchematicChannels(
    expanded,
    { nodes: relocate(nodes, packed), positions: packed },
    edges,
    "right",
    undefined,
    new SchematicWorkBudget(1000),
  );
  assert.equal(result.plan, expanded);
  assert.equal(result.mode, "none");
  assert.equal(result.budgetExhausted, true);
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].refinementAborted, true);
  assert(Object.keys(result.attempts[0].edges).length < edges.length);
  assert.deepEqual(expanded, before);
  assertValid(expanded.nodes, edges, expanded.routing.paths);
});

test("work limits are deterministic and reject invalid accounting values", () => {
  const budget = new SchematicWorkBudget(5);
  assert.equal(budget.consume(2), true);
  assert.equal(budget.consume(3), true);
  assert.equal(budget.consume(1), false);
  assert.equal(budget.used, 5);
  assert.equal(budget.exhausted, true);
  assert.equal(budget.consume(0), false);
  assert.throws(() => new SchematicWorkBudget(-1), RangeError);
  assert.throws(() => new SchematicWorkBudget(Infinity), RangeError);
  assert.throws(() => new SchematicWorkBudget().consume(0.5), RangeError);
});

test("an isolated node collision rejects packed placement before an otherwise valid route can hide it", async () => {
  const { nodes, edges } = fixture("right"),
    spread = spreadSchematicChannels(nodes, edges, 72, "right");
  assert(spread);
  const expandedNodes = relocate(nodes, spread),
    routing = await routeSchematicEdges(expandedNodes, edges, { channelDirection: "right" });
  const isolated = {
    occurrence: { id: "isolated", entityId: "isolated", x: -500, y: -500, width: 80, height: 80 },
    type: nodes[0].type,
    envelope: { x: -500, y: -500, width: 80, height: 80 },
    band: nodes[0].band,
  };
  expandedNodes.push(isolated);
  const expanded = { nodes: expandedNodes, positions: spread, routing };
  const packed = packSchematicChannels(nodes, edges, 72, "right");
  assert(packed);
  const packedNodes = relocate(nodes, packed),
    overlap = {
      ...isolated,
      occurrence: {
        ...isolated.occurrence,
        ...packedNodes[0].occurrence,
        id: "isolated",
        entityId: "isolated",
      },
      envelope: { ...packedNodes[0].envelope },
    };
  packedNodes.push(overlap);
  const result = await refineSchematicChannels(
    expanded,
    { nodes: packedNodes, positions: packed },
    edges,
    "right",
  );
  assert.notEqual(result.mode, "packed");
  assert.equal(
    result.plan.nodes.find((node) => node.occurrence.id === "isolated")?.occurrence.x,
    -500,
  );
});

test("different port-envelope widths do not split peers at one semantic rank", () => {
  const { nodes } = fixture("right");
  const peers = [nodes[0], nodes[4]].map((node, index) => ({
    ...node,
    envelope: {
      ...node.envelope,
      x: node.envelope.x - (index + 1) * 72,
      width: node.envelope.width + (index + 1) * 144,
    },
  }));
  const packed = packSchematicChannels(peers, [], 72, "right");
  assert(packed);
  assert(
    packed.n04.y < packed.n00.y,
    "one semantic rank keeps explicit peer order despite different port widths",
  );
  assert.equal(packed.n04.x, packed.n00.x);
});

test("budget exhaustion during caption placement also discards the entire refinement", async () => {
  const { nodes, edges } = fixture("right");
  for (const edge of edges) edge.caption = "Flow";
  const spread = spreadSchematicChannels(nodes, edges, 72, "right");
  assert(spread);
  const expandedNodes = relocate(nodes, spread),
    routing = await routeSchematicEdges(expandedNodes, edges, { channelDirection: "right" });
  assert.equal(routing.failed.length, 0);
  const expanded = { nodes: expandedNodes, positions: spread, routing },
    before = structuredClone(expanded);
  const packed = packSchematicChannels(nodes, edges, 72, "right");
  assert(packed);
  const candidate = { nodes: relocate(nodes, packed), positions: packed };
  const completed = await refineSchematicChannels(expanded, candidate, edges, "right");
  assert.notEqual(completed.mode, "none");
  const limited = await refineSchematicChannels(
    expanded,
    candidate,
    edges,
    "right",
    undefined,
    new SchematicWorkBudget(completed.workUnits - 1),
  );
  assert.equal(limited.budgetExhausted, true);
  assert.equal(limited.plan, expanded);
  const unfinished = limited.attempts.at(-1);
  assert(unfinished);
  assert.equal(unfinished.refinementAborted, true);
  assert.equal(
    Object.keys(unfinished.edges).length,
    edges.length,
    "all geometry was ready when late caption work exhausted the budget",
  );
  assert.deepEqual(expanded, before);
});
