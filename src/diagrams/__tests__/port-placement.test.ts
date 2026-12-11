import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GNode, GPort } from "@eclipse-glsp/graph";
import type { Bounds, ModelDocument, PortDefinition, Profile } from "../contracts.js";
import { projectDiagram } from "../glsp/model.js";
import { planViewLayout } from "../layout.js";
import {
  nodePortBounds,
  nodePortLayoutBounds,
  PORT_TAB_GAP,
  PORT_TAB_HEIGHT,
  PORT_TAB_INSET,
  portTabs,
} from "../port-geometry.js";
import { placePorts, portsForView, schemaOrderedPorts } from "../port-placement.js";
import { planSchematicLayout } from "../schematic-layout.js";

const port = (id: string, offset = 0.5): PortDefinition => ({
  id,
  label: id,
  direction: "both",
  side: "top",
  offset,
});
const bounds = (id: string, x: number, ports: PortDefinition[] = []) => ({
  id,
  x,
  y: 0,
  width: 100,
  height: 80,
  ports,
});
const sides = (ports: PortDefinition[] | undefined) =>
  Object.fromEntries((ports ?? []).map((item) => [item.id, item.side]));

test("named slots use incident first/last bends, center fallback, strict majority and right defaults without source mutation", () => {
  const ports = ["out", "incoming", "majority", "tie", "unused", "vertical"].map((id) => port(id));
  const before = JSON.stringify(ports);
  const nodes = [bounds("middle", 200, ports), bounds("left", -200), bounds("right", 600)];
  const placed = placePorts(nodes, [
    {
      sourceId: "middle",
      sourcePortId: "out",
      targetId: "right",
      routingPoints: [
        { x: 100, y: 20 },
        { x: 800, y: 20 },
      ],
    },
    {
      sourceId: "right",
      targetId: "middle",
      targetPortId: "incoming",
      routingPoints: [
        { x: 700, y: 20 },
        { x: 100, y: 20 },
      ],
    },
    { sourceId: "middle", sourcePortId: "majority", targetId: "left" },
    { sourceId: "middle", sourcePortId: "majority", targetId: "left" },
    { sourceId: "middle", sourcePortId: "majority", targetId: "right" },
    { sourceId: "middle", sourcePortId: "tie", targetId: "left" },
    { sourceId: "middle", sourcePortId: "tie", targetId: "right" },
    {
      sourceId: "middle",
      sourcePortId: "vertical",
      targetId: "left",
      routingPoints: [{ x: 250, y: -100 }],
    },
    { sourceId: "middle", sourcePortId: "unused", targetId: "missing" },
  ]);
  assert.deepEqual(sides(placed.get("middle")), {
    out: "left",
    incoming: "left",
    majority: "left",
    tie: "right",
    unused: "right",
    vertical: "left",
  });
  assert.equal(JSON.stringify(ports), before);
  assert.notEqual(placed.get("middle")?.[0], ports[0]);
});

test("each side packs in schema order, ignoring old offsets and leaving no holes for opposite-side slots", () => {
  const schema = { ports: [port("first"), port("second"), port("third"), port("removed")] };
  const ordered = schemaOrderedPorts(
    [port("third", 0.01), port("second", 0.9), port("first", 0.99)],
    schema,
  );
  assert.deepEqual(
    ordered.map((item) => item.id),
    ["first", "second", "third"],
  );
  const placed = placePorts(
    [bounds("a", 0, ordered), bounds("b", -300)],
    [
      { sourceId: "a", sourcePortId: "first", targetId: "b" },
      { sourceId: "a", sourcePortId: "third", targetId: "b" },
    ],
  ).get("a");
  const tabs = portTabs(placed, { width: 100, height: 80 });
  assert.deepEqual(
    tabs.map(({ id, side, y }) => ({ id, side, y })),
    [
      { id: "first", side: "left", y: PORT_TAB_INSET },
      { id: "second", side: "right", y: PORT_TAB_INSET },
      { id: "third", side: "left", y: PORT_TAB_INSET + PORT_TAB_HEIGHT + PORT_TAB_GAP },
    ],
  );
  const envelope = nodePortLayoutBounds({ x: 40, y: 20, width: 100, height: 20 }, ordered);
  for (let mask = 0; mask < 8; mask++) {
    const actual = nodePortBounds(
      { x: 40, y: 20, width: 100, height: 20 },
      ordered.map((item, index) => ({ ...item, side: mask & (1 << index) ? "left" : "right" })),
    );
    assert(
      actual.x >= envelope.x &&
        actual.y >= envelope.y &&
        actual.x + actual.width <= envelope.x + envelope.width &&
        actual.y + actual.height <= envelope.y + envelope.height,
    );
  }
});

function fixture(): { document: ModelDocument; profile: Profile } {
  const declarations = [port("first"), port("second"), port("third")];
  const profile: Profile = {
    id: "slots",
    version: "1",
    label: "Slots",
    description: "",
    constraints: [],
    nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333", ports: declarations }],
    edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
  };
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "model",
    name: "Slots",
    revision: 0,
    profile: { id: "slots", version: "1" },
    entities: {
      shared: {
        id: "shared",
        type: "box",
        label: "Shared",
        properties: {},
        ports: [port("third", 0.01), port("first", 0.99), port("second", 0.5)],
      },
      other: { id: "other", type: "box", label: "Other", properties: {}, ports: [port("first")] },
    },
    relationships: {
      forward: {
        id: "forward",
        type: "flow",
        sourceId: "shared",
        targetId: "other",
        sourcePortId: "first",
        targetPortId: "first",
        properties: {},
      },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          west: { id: "west", entityId: "shared", x: 0, y: 0, width: 100, height: 80 },
          middle: { id: "middle", entityId: "other", x: 350, y: 0, width: 100, height: 80 },
          east: { id: "east", entityId: "shared", x: 700, y: 0, width: 100, height: 80 },
        },
        edges: {
          west: {
            id: "west",
            relationshipId: "forward",
            sourceOccurrenceId: "west",
            targetOccurrenceId: "middle",
          },
          east: {
            id: "east",
            relationshipId: "forward",
            sourceOccurrenceId: "east",
            targetOccurrenceId: "middle",
          },
        },
      },
    },
  };
  return { document, profile };
}

test("GLSP and per-view presentation resolve occurrences independently while semantic port definitions stay unchanged", () => {
  const { document, profile } = fixture(),
    before = JSON.stringify(document);
  const placed = portsForView(document, profile, document.views.main, {
    mode: "structree-with-slots",
  });
  assert.equal(placed.get("west")?.[0].side, "right");
  assert.equal(placed.get("east")?.[0].side, "left");
  const graph = projectDiagram(
    { document, checksum: "test" },
    document.views.main,
    profile,
    undefined,
    { mode: "structree-with-slots" },
  );
  const east = graph.children.find(
    (node) => node instanceof GNode && node.args?.occurrenceId === "east",
  );
  assert(east instanceof GNode);
  const ports = east.children.filter((child): child is GPort => child instanceof GPort);
  assert.deepEqual(
    ports.map((child) => child.args?.portId),
    ["first", "second", "third"],
  );
  assert.deepEqual(
    ports.map((child) => child.args?.side),
    ["left", "right", "right"],
  );
  assert.equal(ports[1].position.y, PORT_TAB_INSET);
  assert.equal(ports[2].position.y, PORT_TAB_INSET + PORT_TAB_HEIGHT + PORT_TAB_GAP);
  assert.equal(JSON.stringify(document), before);
});

test("static layout leaves space for either displayed side without changing port definitions", () => {
  const { document, profile } = fixture(),
    before = JSON.stringify(document);
  const plan = planViewLayout(document, profile, "main", {
    display: { mode: "structree-with-slots" },
    algorithm: "grid",
    direction: "right",
    spacing: 20,
  });
  assert(plan.operations.length);
  const positions = new Map<string, Bounds>(
    Object.values(document.views.main.nodes).map((node) => [node.id, node]),
  );
  for (const operation of plan.operations) {
    if (operation.kind === "updateViewLayout")
      for (const [id, value] of Object.entries(operation.nodes ?? {})) positions.set(id, value);
    if (operation.kind === "updateNodeOccurrence")
      positions.set(operation.occurrenceId, operation.bounds);
  }
  const envelopes = [...positions].map(([id, value]) =>
    nodePortLayoutBounds(value, document.entities[document.views.main.nodes[id].entityId].ports),
  );
  for (let a = 0; a < envelopes.length; a++)
    for (let b = a + 1; b < envelopes.length; b++) {
      const left = envelopes[a],
        right = envelopes[b];
      assert(
        left.x + left.width <= right.x ||
          right.x + right.width <= left.x ||
          left.y + left.height <= right.y ||
          right.y + right.height <= left.y,
      );
    }
  assert.equal(JSON.stringify(document), before);
});

test("schematic routes use the resolved side of named slots", async () => {
  const { document, profile } = fixture();
  delete document.views.main.nodes.west;
  delete document.views.main.edges.west;
  const before = JSON.stringify(document);
  const plan = await planSchematicLayout(document, profile, "main", {
    display: { mode: "structree-with-slots" },
    operation: "route-only",
    arrangement: "staggered",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    preserveManualRoutes: false,
  });
  assert.equal(plan.stats.failedEdges, 0);
  assert.equal(plan.stats.routedEdges, 1);
  const update = plan.operations.find((operation) => operation.kind === "updateViewLayout");
  assert(update?.kind === "updateViewLayout");
  const first = update.edges?.east.routingPoints?.[0];
  if (first) assert(first.x < document.views.main.nodes.east.x + 50);
  assert.equal(JSON.stringify(document), before);
});
