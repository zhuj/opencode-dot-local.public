import assert from "node:assert/strict";
import test from "node:test";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import { LAYOUT_DIRECTIONS, type ModelDocument, type Point, type Profile } from "../contracts.js";
import { applyOperations } from "../domain.js";
import { orthogonalBodyAnchor } from "../edge-anchors.js";
import { EdgeSpacingIndex } from "../edge-spacing.js";
import { horizontalLayout, orientLayoutPosition } from "../layout-direction.js";
import { nodePortLayoutBounds, portTabs } from "../port-geometry.js";
import { portsForView, schemaOrderedPorts } from "../port-placement.js";
import { spreadSchematicChannels } from "../schematic-channels.js";
import { inflate, schematicRound } from "../schematic-geometry.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { schematicBand, schematicEdgeRole } from "../schematic-policy.js";
import { routeSchematicEdges } from "../schematic-routing.js";
import {
  type SchematicRoutedEdge,
  schematicOverlapProblem,
  schematicSegmentCrossesBounds,
} from "../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

const display = { mode: "structree-with-slots" } as const;

const profile: Profile = {
  id: "channels",
  version: "1.0.0",
  label: "Channels",
  description: "",
  nodeTypes: [
    {
      id: "box",
      label: "Box",
      shape: "rect",
      color: "#444",
      ports: [{ id: "slot", label: "Links", direction: "both", side: "right" }],
    },
  ],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
  constraints: [],
};
const idAt = (index: number) => `n${String(index).padStart(3, "0")}`;
function fixture(): ModelDocument {
  const ids = Array.from({ length: 128 }, (_, index) => idAt(index));
  const pairs = [...ids.slice(1).map((id, index) => [ids[index], id]), [ids[0], ids[2]]];
  return {
    id: "channels",
    name: "Channels",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          id,
          type: "box",
          label: id,
          properties: {},
          ports: [{ id: "slot", label: "Links", direction: "both", side: "right" }],
        },
      ]),
    ),
    relationships: Object.fromEntries(
      pairs.map(([source, target], index) => [
        `r${index}`,
        {
          id: `r${index}`,
          type: "flow",
          label: "Flow",
          sourceId: source,
          targetId: target,
          sourcePortId: "slot",
          properties: {},
        },
      ]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        layout: {
          representation: "structree",
          slotDisplay: "expanded",
          connectionRouting: "perpendicular",
          relationDirection: "forward",
        },
        nodes: Object.fromEntries(
          ids.map((id, index) => [
            id,
            {
              id,
              entityId: id,
              x: (index % 8) * 360,
              y: Math.floor(index / 8) * 200,
              width: 160,
              height: 100,
            },
          ]),
        ),
        edges: Object.fromEntries(
          pairs.map(([source, target], index) => [
            `e${index}`,
            {
              id: `e${index}`,
              relationshipId: `r${index}`,
              sourceOccurrenceId: source,
              targetOccurrenceId: target,
            },
          ]),
        ),
      },
    },
  };
}

function geometry(document: ModelDocument): { nodes: SchematicNode[]; edges: SchematicEdge[] } {
  const view = document.views.main,
    placed = portsForView(document, profile, view, display);
  const nodes = Object.values(view.nodes).map((occurrence) => {
    const type = profile.nodeTypes[0],
      ports = placed.get(occurrence.id);
    return {
      occurrence,
      type,
      ports,
      envelope: nodePortLayoutBounds(occurrence, ports),
      hint: view.nodeHints?.[occurrence.id],
      band: schematicBand(profile, type, view.nodeHints?.[occurrence.id]),
    };
  });
  const edges = Object.values(view.edges).map((occurrence) => {
    const relationship = document.relationships[occurrence.relationshipId],
      type = profile.edgeTypes[0];
    return {
      occurrence,
      relationship,
      type,
      caption: "Flow",
      groupingTitle: "Flow",
      role: schematicEdgeRole(profile, type),
    };
  });
  return { nodes, edges };
}

function assertAppliedRoutes(document: ModelDocument): void {
  const { nodes, edges } = geometry(document),
    byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const accepted: SchematicRoutedEdge[] = [];
  const clearance = new EdgeSpacingIndex(18, byId, "none");
  const anchor = (node: SchematicNode, portId: string | undefined, toward: Point): Point => {
    if (portId !== undefined) {
      const tab = portTabs(node.ports, node.occurrence).find((value) => value.id === portId);
      assert(tab);
      return {
        x: schematicRound(node.occurrence.x + tab.anchor.x),
        y: schematicRound(node.occurrence.y + tab.anchor.y),
      };
    }
    const value = orthogonalBodyAnchor(node.occurrence, node.type.shape, toward);
    return { x: schematicRound(value.x), y: schematicRound(value.y) };
  };
  for (const edge of edges) {
    const bends = edge.occurrence.routingPoints;
    assert(bends?.length);
    const source = byId.get(edge.occurrence.sourceOccurrenceId)!,
      target = byId.get(edge.occurrence.targetOccurrenceId)!;
    const points = [
      anchor(source, edge.relationship.sourcePortId, bends[0]),
      ...bends,
      anchor(target, edge.relationship.targetPortId, bends.at(-1)!),
    ];
    assert.equal(
      edge.occurrence.routing,
      undefined,
      "A planned inherited shape remains inherited.",
    );
    assert.equal(
      effectiveEdgeRouting(edge.occurrence, document.views.main.layout),
      "orthogonal-rounded",
    );
    assert(
      points.every(
        (point) =>
          Number.isFinite(point.x) &&
          Number.isFinite(point.y) &&
          Math.abs(point.x) <= 1_000_000 &&
          Math.abs(point.y) <= 1_000_000,
      ),
    );
    assert.equal(schematicOverlapProblem({ edge, points }, accepted, byId), undefined);
    assert.equal(clearance.problem({ edge, points }), undefined, edge.occurrence.id);
    for (let index = 1; index < points.length; index++)
      for (const node of nodes) {
        if ((index === 1 && node === source) || (index === points.length - 1 && node === target))
          continue;
        assert.equal(
          schematicSegmentCrossesBounds(
            points[index - 1],
            points[index],
            inflate(node.envelope, 10),
          ),
          false,
        );
      }
    accepted.push({ edge, points });
    clearance.add({ edge, points });
  }
}

test("channel placement preserves primary rank equality, explicit order and annotation rails in all directions", () => {
  for (const direction of LAYOUT_DIRECTIONS) {
    const document = fixture(),
      { nodes } = geometry(document);
    const sample = nodes.slice(0, 4).map((node, index) => {
      const x = horizontalLayout(direction) ? Math.floor(index / 2) * 600 : index * 300;
      const y = !horizontalLayout(direction) ? Math.floor(index / 2) * 300 : index * 200;
      const occurrence = { ...node.occurrence, x, y };
      Object.assign(occurrence, orientLayoutPosition(occurrence, occurrence, direction));
      return {
        ...node,
        occurrence,
        envelope: nodePortLayoutBounds(occurrence, node.ports),
        hint: { order: index === 1 ? -1 : 0 },
        band: index === 3 ? { id: "note", order: 1000, annotation: true } : node.band,
      };
    });
    const before = structuredClone(sample),
      spaced = spreadSchematicChannels(sample, [], 72, direction);
    assert(spaced);
    for (const node of sample)
      assert.equal(
        spaced[node.occurrence.id][horizontalLayout(direction) ? "x" : "y"],
        node.occurrence[horizontalLayout(direction) ? "x" : "y"],
      );
    const cross = horizontalLayout(direction) ? "y" : "x";
    assert(
      spaced.n001[cross] < spaced.n000[cross],
      "explicit order precedes the occurrence ID tie-breaker",
    );
    assert(
      spaced.n003[cross] > spaced.n002[cross],
      "annotations retain the outside cross-axis rail",
    );
    const relocated = sample.map((node) => {
      const occurrence = { ...node.occurrence, ...spaced[node.occurrence.id] };
      return { ...node, occurrence, envelope: nodePortLayoutBounds(occurrence, node.ports) };
    });
    assert.deepEqual(spreadSchematicChannels(relocated, [], 72, direction), spaced);
    assert.deepEqual(sample, before);
  }
});

test("channel placement bounds isolated nodes as well as connected endpoints", () => {
  const { nodes } = geometry(fixture());
  nodes[0].occurrence = { ...nodes[0].occurrence, y: 999_990 };
  nodes[0].envelope = nodePortLayoutBounds(nodes[0].occurrence, nodes[0].ports);
  assert.equal(spreadSchematicChannels([nodes[0]], [], 72, "right"), undefined);
});

for (const direction of LAYOUT_DIRECTIONS)
  test(`dense ${direction} arrangement routes the whole view and repeats as an exact no-op`, async () => {
    const document = fixture(),
      before = structuredClone(document),
      profileBefore = structuredClone(profile);
    const options = {
      display,
      operation: "arrange-route",
      arrangement: "staggered",
      direction,
      spacing: 72,
      caption: "hidden",
      edgeRoles: { flow: { role: "hierarchy", direction: "forward" } },
    } as const;
    const progress: { stage: string; completed?: number; total?: number }[] = [];
    const plan = await planSchematicLayout(document, profile, "main", options, (event) =>
      progress.push(event),
    );
    assert.equal(plan.stats.channelRouting, true);
    assert((plan.stats.channelRoutingAttempts ?? 0) >= 1);
    assert((plan.stats.compactionAttempts ?? 0) >= 1);
    assert.equal(plan.stats.routedEdges, 128);
    assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
    assert.equal(plan.stats.libavoidUsed, false);
    assert(plan.nodeCount > 120);
    assert(
      progress.some(
        (event) => event.stage === "routing" && event.completed === 128 && event.total === 128,
      ),
    );
    const after = applyOperations(document, profile, plan.operations);
    assertAppliedRoutes(after);
    const repeat = await planSchematicLayout(after, profile, "main", options);
    assert.deepEqual(repeat.operations, []);
    assert.equal(repeat.nodeCount, 0);
    assert.equal(repeat.edgeCount, 0);
    assert.deepEqual(document, before);
    assert.deepEqual(profile, profileBefore);
  });

test("compact routing space bypasses dense construction and is persisted", async () => {
  const document = fixture();
  const plan = await planSchematicLayout(document, profile, "main", {
    display,
    operation: "arrange-route",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    routingSpace: "compact",
    edgeRoles: { flow: { role: "hierarchy" } },
  });
  assert.equal(plan.stats.channelRoutingAttempts, undefined);
  assert.equal(plan.stats.routedEdges + plan.stats.failedEdges, 128);
  const after = applyOperations(document, profile, plan.operations);
  assert.equal(after.views.main.layout?.routingSpace, "compact");
  assert(
    new Set(Object.values(after.views.main.nodes).map((node) => node.y)).size < 10,
    "compact layout keeps the narrow hierarchy row",
  );
});

test("unknown routing space is rejected before any expensive layout work", async () => {
  await assert.rejects(
    planSchematicLayout(fixture(), profile, "main", {
      display,
      operation: "arrange-route",
      arrangement: "banded",
      direction: "right",
      spacing: 72,
      caption: "label",
      routingSpace: "invalid" as "auto",
    }),
    /routing-space/,
  );
});

test("an unsupported visible occurrence cannot turn a filtered projection into an eligible complete view", async () => {
  const document = fixture();
  document.entities.unknown = {
    id: "unknown",
    type: "unavailable",
    label: "Unknown",
    properties: {},
  };
  document.views.main.nodes.unknown = {
    id: "unknown",
    entityId: "unknown",
    x: 20_000,
    y: 0,
    width: 160,
    height: 100,
  };
  const plan = await planSchematicLayout(document, profile, "main", {
    display,
    operation: "arrange-route",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    edgeRoles: { flow: { role: "hierarchy" } },
  });
  assert.equal(plan.stats.selectedNodes, 128);
  assert.equal(plan.stats.channelRoutingAttempts, undefined);
  assert(plan.warnings.some((warning) => warning.includes("unavailable type")));
});

test("partial selections retain the conservative path and leave unselected nodes fixed", async () => {
  const document = fixture(),
    before = structuredClone(document);
  const plan = await planSchematicLayout(document, profile, "main", {
    display,
    operation: "arrange-route",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    nodeIds: ["n127"],
  });
  assert.equal(plan.stats.channelRoutingAttempts, undefined);
  for (const operation of plan.operations)
    if (operation.kind === "updateViewLayout")
      assert.deepEqual(
        Object.keys(operation.nodes ?? {}).filter((id) => id !== "n127"),
        [],
      );
  assert.deepEqual(document, before);
});

test("preserved manual routes keep their complete view out of channel construction", async () => {
  const document = fixture(),
    view = document.views.main;
  for (const edge of Object.values(view.edges)) {
    const source = view.nodes[edge.sourceOccurrenceId],
      target = view.nodes[edge.targetOccurrenceId];
    edge.routeMode = "manual";
    edge.routing = "orthogonal-rounded";
    edge.routingPoints = [
      { x: source.x + source.width + 30, y: source.y + 50 },
      { x: target.x - 30, y: target.y + 50 },
    ];
  }
  const before = structuredClone(document);
  const plan = await planSchematicLayout(document, profile, "main", {
    display,
    operation: "arrange-route",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    preserveManualRoutes: true,
  });
  assert.equal(plan.stats.channelRoutingAttempts, undefined);
  assert.equal(plan.stats.preservedManualEdges, 128);
  assert.equal(plan.nodeCount, 0);
  assert.equal(plan.edgeCount, 0);
  assert.deepEqual(document, before);
});

test("a failed channel candidate is discarded and work counters retain the unsuccessful attempt", async () => {
  const document = fixture();
  document.relationships.r0.targetPortId = "unavailable";
  const plan = await planSchematicLayout(document, profile, "main", {
    display,
    operation: "arrange-route",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    edgeRoles: { flow: { role: "hierarchy" } },
  });
  assert.equal(plan.stats.channelRoutingAttempts, 1);
  assert.equal(plan.stats.compactionAttempts, undefined);
  assert.equal(plan.stats.channelRouting, false);
  assert.equal(plan.stats.channelFailedEdges, 1);
  assert.equal(plan.stats.channelRoutedEdges, 127);
  assert.equal(plan.stats.routingAttempts, 3);
  assert.equal(plan.stats.routedEdges + plan.stats.failedEdges, 128);
  assert.equal(plan.nodeCount, 0, "an invalid route must never stay attached to moved nodes");
});

test("channel candidates remain subject to obstacle checks", async () => {
  const { nodes, edges } = geometry(fixture());
  const pair = nodes.slice(0, 2).map((node) => {
    const occurrence = { ...node.occurrence, x: 0, y: 0 };
    const ports = schemaOrderedPorts(profile.nodeTypes[0].ports, profile.nodeTypes[0]);
    return { ...node, occurrence, ports, envelope: nodePortLayoutBounds(occurrence, ports) };
  });
  const result = await routeSchematicEdges(pair, [edges[0]], { channelDirection: "right" });
  assert.equal(result.failed.length, 1);
  assert.deepEqual(result.edges, {});
});
