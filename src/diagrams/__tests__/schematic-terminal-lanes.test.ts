import assert from "node:assert/strict";
import test from "node:test";
import { EdgeSpacingIndex } from "../edge-spacing.js";
import { nodePortBounds } from "../port-geometry.js";
import { routeSchematicEdges } from "../schematic-routing.js";
import { type SchematicRoutedEdge, schematicOverlapProblem } from "../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

test("crowded named-slot groups reserve distinct departures before any core is routed", async () => {
  const nodes: SchematicNode[] = Array.from({ length: 12 }, (_, index) => {
    const id = `n${index}`,
      occurrence = {
        id,
        entityId: id,
        x: (index % 4) * 360,
        y: Math.floor(index / 4) * 210,
        width: 160,
        height: 100,
      };
    const ports = [{ id: "p", label: "Field", side: "right" as const, direction: "both" as const }];
    return {
      occurrence,
      ports,
      type: { id: "box", label: "Box", shape: "rect", color: "#444" },
      envelope: nodePortBounds(occurrence, ports),
      band: { id: "test", order: 0 },
    };
  });
  // Several incoming/outgoing groups contain two or three members. Their old
  // independently centered forks landed on identical lines and trapped later
  // edges even though the surrounding corridors were clear.
  const connections = [
    [7, 9],
    [7, 10],
    [9, 6],
    [9, 3],
    [7, 4],
    [1, 9],
    [11, 9],
    [1, 2],
    [8, 10],
    [8, 3],
    [6, 5],
    [10, 7],
    [0, 5],
    [2, 9],
    [11, 11],
    [7, 6],
    [7, 2],
    [6, 4],
    [4, 8],
    [1, 6],
    [4, 6],
    [4, 3],
    [1, 7],
    [3, 7],
    [10, 4],
    [0, 0],
    [9, 8],
    [11, 5],
    [2, 5],
    [3, 1],
  ];
  const edges: SchematicEdge[] = connections.map(([source, target], index) => ({
    occurrence: {
      id: `e${index}`,
      relationshipId: `r${index}`,
      sourceOccurrenceId: `n${source}`,
      targetOccurrenceId: `n${target}`,
    },
    relationship: {
      id: `r${index}`,
      type: "flow",
      label: `Flow ${index % 3}`,
      sourceId: `n${source}`,
      targetId: `n${target}`,
      sourcePortId: "p",
      targetPortId: "p",
      properties: {},
    },
    type: { id: "flow", label: "Flow", sources: ["box"], targets: ["box"] },
    role: { role: "association", direction: "forward" },
    caption: "",
  }));
  const result = await routeSchematicEdges(nodes, edges, { minimumEdgeDistance: 4 });
  assert.deepEqual(result.failed, [], result.warnings.join("\n"));
  assert.deepEqual(result.warnings, []);
  assert.equal(Object.keys(result.paths).length, edges.length);
  const accepted: SchematicRoutedEdge[] = [],
    nodeById = new Map(nodes.map((node) => [node.occurrence.id, node]));
  for (const edge of edges) {
    const route = { edge, points: result.paths[edge.occurrence.id] };
    assert.ok(route.points.length >= 2);
    assert.equal(schematicOverlapProblem(route, accepted, nodeById), undefined, edge.occurrence.id);
    accepted.push(route);
  }
  // A wider requested gap can make this fixed, crowded port arrangement
  // infeasible within the bounded search. Never silently accept a close track.
  const wider = await routeSchematicEdges(nodes, edges, { minimumEdgeDistance: 18 });
  const clearance = new EdgeSpacingIndex(18, nodeById, "none");
  for (const edge of edges) {
    const points = wider.paths[edge.occurrence.id];
    if (!points) {
      assert(wider.failed.includes(edge.occurrence.id));
      assert(
        wider.warnings.some((message) => message.includes(edge.occurrence.id)),
        "Every retained failed route needs an explicit warning.",
      );
      continue;
    }
    const route = { edge, points };
    assert.equal(clearance.problem(route), undefined, edge.occurrence.id);
    clearance.add(route);
  }
});
