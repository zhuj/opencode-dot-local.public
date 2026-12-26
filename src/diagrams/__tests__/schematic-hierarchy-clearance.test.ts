import assert from "node:assert/strict";
import test from "node:test";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import { applyOperations, createDocument } from "../domain.js";
import { layoutActionOptions } from "../layout-actions.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { builtInProfiles } from "../profiles.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { schematicBand, schematicEdgeRole } from "../schematic-policy.js";
import type { SchematicNode } from "../schematic-types.js";
import { scoreTypedRoutes } from "../typed-layout/route-quality.js";

test("a converging six-node hierarchy avoids the feasible crossing between its arrival and departure fans", async () => {
  const profile = builtInProfiles.find((value) => value.id === "archimate4")!;
  const document = createDocument(
      { id: "crossing-hierarchy", name: "Converging hierarchy" },
      profile,
    ),
    view = document.views.main;
  const initial = {
    root: [0, 220],
    a: [320, 40],
    b: [320, 400],
    c: [660, 40],
    d: [660, 400],
    sink: [980, 220],
  };
  for (const [id, [x, y]] of Object.entries(initial)) {
    document.entities[id] = { id, type: "businessActor", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y, width: 140, height: 76 };
  }
  for (const [sourceId, targetId] of [
    ["root", "a"],
    ["root", "b"],
    ["a", "d"],
    ["b", "c"],
    ["c", "sink"],
    ["d", "sink"],
  ]) {
    const id = `${sourceId}-${targetId}`,
      association = sourceId === "d";
    document.relationships[id] = {
      id,
      type: association ? "association" : "composition",
      sourceId,
      targetId,
      properties: association ? { directed: false } : {},
    };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
      routing: "orthogonal-rounded",
      routeMode: "auto",
    };
  }
  const options = layoutActionOptions(document, profile, "main", { preset: "hierarchy" });
  assert.equal(options.algorithm, "schematic");
  if (options.algorithm !== "schematic") throw new Error("Expected the general hierarchy planner.");
  const plan = await planSchematicLayout(document, profile, "main", options);
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  const saved = applyOperations(document, profile, plan.operations),
    result = saved.views.main;
  const ports = portsForView(saved, profile, result),
    type = profile.nodeTypes.find((value) => value.id === "businessActor")!;
  const nodes: SchematicNode[] = Object.values(result.nodes).map((occurrence) => ({
    occurrence,
    type,
    ports: ports.get(occurrence.id),
    envelope: nodePortLayoutBounds(occurrence, ports.get(occurrence.id)),
    band: schematicBand(profile, type),
  }));
  const routes = Object.values(result.edges).map((occurrence) => {
    const relationship = saved.relationships[occurrence.relationshipId],
      edgeType = profile.edgeTypes.find((value) => value.id === relationship.type)!;
    return {
      edge: {
        occurrence,
        relationship,
        type: edgeType,
        role: schematicEdgeRole(profile, edgeType),
        caption: "",
      },
      points: viewRoutePoints(
        saved,
        occurrence,
        result.nodes[occurrence.sourceOccurrenceId],
        result.nodes[occurrence.targetOccurrenceId],
        ports,
        type,
        type,
        result.layout,
      ),
    };
  });
  const quality = scoreTypedRoutes({
    nodes,
    routes,
    protectManual: false,
    minimumEdgeDistance: 18,
    edgeOverlap: "none",
  });
  for (const key of [
    "crossings",
    "obstacleViolations",
    "invalidRoutes",
    "spacingViolations",
    "selfIntersections",
  ] as const)
    assert.equal(quality[key], 0, `${key}: ${JSON.stringify(quality)}`);
  assert.deepEqual(saved.relationships, document.relationships);
});
