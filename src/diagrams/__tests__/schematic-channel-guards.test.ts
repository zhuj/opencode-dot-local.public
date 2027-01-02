import assert from "node:assert/strict";
import test from "node:test";
import type { Point } from "../contracts.js";
import { SchematicChannelClearance } from "../schematic-channel-clearance.js";
import type { SchematicEndpoint, SchematicEndpointWork } from "../schematic-endpoints.js";
import { schematicSharingKey } from "../schematic-sharing.js";
import { SchematicTerminalReservations } from "../schematic-terminals.js";
import type { SchematicNode } from "../schematic-types.js";

const vertical = (x: number, start = 0, end = 1000): Point[] => [
  { x, y: start },
  { x, y: end },
];

test("channel clearance rejects long positive gaps below three units in either traversal direction", () => {
  const clearance = new SchematicChannelClearance();
  clearance.add("existing", vertical(0));
  for (const gap of [0.25, 1, 2, 2.999]) {
    assert(clearance.blocks(vertical(gap)), `gap ${gap}`);
    assert(clearance.blocks(vertical(-gap).reverse()), `reversed gap ${gap}`);
  }
  assert(!clearance.blocks(vertical(3)));
  assert(!clearance.blocks(vertical(6)));
});

test("channel clearance leaves exact shared lines, perpendicular crossings, and point contacts to existing validators", () => {
  const clearance = new SchematicChannelClearance();
  clearance.add("existing", vertical(0));
  assert(!clearance.blocks(vertical(0)));
  assert(!clearance.blocks(vertical(0).reverse()));
  assert(
    !clearance.blocks([
      { x: -1000, y: 500 },
      { x: 1000, y: 500 },
    ]),
  );
  assert(
    !clearance.blocks(vertical(1, 904, 1904)),
    "Trimmed middle intervals touch at one point only.",
  );
});

test("channel clearance trims 48 units from both ends of both paths and uses a strict 24-unit overlap threshold", () => {
  const clearance = new SchematicChannelClearance();
  clearance.add("existing", vertical(0));
  assert(!clearance.blocks(vertical(1, 0, 96)));
  assert(!clearance.blocks(vertical(1, 0, 120)), "Exactly 24 middle units remain.");
  assert(clearance.blocks(vertical(1, 0, 121)), "25 middle units remain.");
  assert(!clearance.blocks(vertical(1, -1000, 120)), "Only 24 units overlap the accepted middle.");
  assert(clearance.blocks(vertical(1, -1000, 121)), "25 units overlap the accepted middle.");
});

test("diagonal terminal fans consume arclength before middle clearance is measured", () => {
  const clearance = new SchematicChannelClearance();
  clearance.add("existing", vertical(1, -100, 1100));
  // Each diagonal fan is 50 units long: the entire 30-unit vertical segment is middle geometry.
  assert(
    clearance.blocks([
      { x: -30, y: -40 },
      { x: 0, y: 0 },
      { x: 0, y: 30 },
      { x: 30, y: 70 },
    ]),
  );
});

test("split collinear segments cannot hide a long near-parallel run", () => {
  const clearance = new SchematicChannelClearance();
  clearance.add(
    "existing",
    Array.from({ length: 51 }, (_, index) => ({ x: 0, y: index * 20 })),
  );
  const candidate = Array.from({ length: 51 }, (_, index) => ({ x: 1, y: index * 20 }));
  assert(clearance.blocks(candidate));
  assert(clearance.blocks(candidate.reverse()));
});

test("channel clearance indexes copied coordinates rather than mutable input paths", () => {
  const clearance = new SchematicChannelClearance(),
    stored = vertical(0);
  clearance.add("existing", stored);
  stored.forEach((point) => {
    point.x = 500;
  });
  assert(clearance.blocks(vertical(1)));
  assert(!clearance.blocks(vertical(501)));
});

function endpoint(x: number, y: number, nodeId: string): SchematicEndpoint {
  return {
    anchor: { x, y },
    stub: { x: x + 10, y },
    side: "right",
    nodeId,
    lead: [
      { x, y },
      { x: x + 10, y },
    ],
  };
}
function work(id: string): SchematicEndpointWork {
  return {
    edge: {
      occurrence: { id, relationshipId: id, sourceOccurrenceId: "common", targetOccurrenceId: id },
      relationship: {
        id,
        type: "flow",
        label: "same",
        sourceId: "common",
        targetId: id,
        sourcePortId: "p",
        properties: {},
      },
      type: { id: "flow", label: "Flow", sources: ["box"], targets: ["box"] },
      role: { role: "association", direction: "forward" },
      caption: "",
      groupingTitle: "same",
    },
    source: endpoint(0, 0, "common"),
    target: endpoint(200, 50, id),
  };
}
const common: SchematicNode = {
  occurrence: { id: "common", entityId: "common", x: 0, y: 0, width: 100, height: 60 },
  type: { id: "box", label: "Box", shape: "rect", color: "#444" },
  envelope: { x: 0, y: 0, width: 100, height: 60 },
  band: { id: "test", order: 0 },
  ports: [
    { id: "p", label: "Field", side: "right", direction: "both" },
    { id: "q", label: "Other field", side: "right", direction: "both" },
  ],
};
const nodeById = new Map([[common.occurrence.id, common]]);
const sharedKey = (item: SchematicEndpointWork, end: "source" | "target"): string =>
  schematicSharingKey(item.edge, end, nodeById) + JSON.stringify(item[end].lead);
const departure: Point[] = [
  { x: 10, y: 0 },
  { x: 16, y: 0 },
];

test("only optional exact semantic and physical sharing opens another source departure", () => {
  const current = work("a"),
    matching = work("b");
  const reservations = new SchematicTerminalReservations([current, matching], sharedKey);
  assert(!reservations.overlaps(departure, current));
  assert(new SchematicTerminalReservations([current, matching]).overlaps(departure, current));
  // Search occupancy intentionally remains conservative even when overlaps() can authorize a shared trunk.
  assert.deepEqual(reservations.pathsFor(current)[0], current.source.lead);
  assert.deepEqual(reservations.pathsFor(current)[2], [...matching.source.lead, { x: 16, y: 0 }]);
  assert(
    reservations.overlaps(
      [
        { x: 210, y: 50 },
        { x: 216, y: 50 },
      ],
      current,
    ),
    "Unmatched target stays reserved.",
  );
});

test("different title, type, node, named port, physical lead, or endpoint role keeps reservations", () => {
  for (const difference of ["title", "type", "node", "port", "lead", "opposite-end"] as const) {
    const current = work("a"),
      other = work("b");
    if (difference === "title")
      other.edge.groupingTitle = other.edge.relationship.label = "different";
    if (difference === "type") other.edge.type.id = other.edge.relationship.type = "different";
    if (difference === "node") {
      other.edge.occurrence.sourceOccurrenceId =
        other.edge.relationship.sourceId =
        other.source.nodeId =
          "another";
    }
    if (difference === "port") other.edge.relationship.sourcePortId = "q";
    if (difference === "lead") other.source.lead[0] = other.source.anchor = { x: 0, y: -1 };
    if (difference === "opposite-end") {
      other.edge.occurrence.sourceOccurrenceId = other.edge.relationship.sourceId = "another";
      other.edge.occurrence.targetOccurrenceId = other.edge.relationship.targetId = "common";
      other.source = endpoint(50, 50, "another");
      other.target = endpoint(0, 0, "common");
    }
    assert(
      new SchematicTerminalReservations([current, other], sharedKey).overlaps(departure, current),
      difference,
    );
  }
});

test("target departures can share only with another matching target", () => {
  const current = work("a"),
    matching = work("b");
  for (const item of [current, matching]) {
    item.edge.occurrence.sourceOccurrenceId = item.edge.relationship.sourceId =
      item.edge.occurrence.id;
    item.edge.occurrence.targetOccurrenceId = item.edge.relationship.targetId = "common";
    item.source = endpoint(200, 50, item.edge.occurrence.id);
    item.target = endpoint(0, 0, "common");
  }
  assert(
    !new SchematicTerminalReservations([current, matching], sharedKey).overlaps(departure, current),
  );
  assert(new SchematicTerminalReservations([current, matching]).overlaps(departure, current));
});

test("unknown current owners cannot acquire sharing permission from missing keys", () => {
  const current = work("a"),
    other = work("b"),
    unknown = structuredClone(current);
  assert(
    new SchematicTerminalReservations([current, other], sharedKey).overlaps(departure, unknown),
  );
  assert(new SchematicTerminalReservations([current, other]).overlaps(departure, unknown));
});
