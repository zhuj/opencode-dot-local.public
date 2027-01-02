import type { SchematicRoutedEdge } from "../../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../../schematic-types.js";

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

/** Valid geometry on both sides: finite crossing cost can replace a long perimeter detour. */
export function crossingDetourFixture() {
  const nodes = [
    node("source", 0, 400),
    node("target", 1000, 400),
    node("barrier-top", 500, -100),
    node("barrier-bottom", 500, 900),
  ];
  const moving = edge("moving", "source", "target");
  moving.occurrence.routingPoints = [
    { x: 50, y: -160 },
    { x: 1050, y: -160 },
  ];
  const protectedEdge = edge("protected", "barrier-top", "barrier-bottom");
  protectedEdge.occurrence.routeMode = "manual";
  const fixed: SchematicRoutedEdge = {
    edge: protectedEdge,
    points: [
      { x: 550, y: 0 },
      { x: 550, y: 900 },
    ],
  };
  return { nodes, moving, fixed };
}

/** A similar-length route without a crossing should win instead. */
export function comparableCrossingFixture() {
  const nodes = [
    node("source", 0, 0),
    node("target", 400, 400),
    node("barrier-top", 225, 20, 50, 80),
    node("barrier-bottom", 225, 300, 50, 80),
  ];
  const moving = edge("moving", "source", "target");
  moving.occurrence.routingPoints = [
    { x: 120, y: 50 },
    { x: 120, y: 180 },
    { x: 380, y: 180 },
    { x: 380, y: 450 },
  ];
  const fixed: SchematicRoutedEdge = {
    edge: edge("protected", "barrier-top", "barrier-bottom"),
    points: [
      { x: 250, y: 100 },
      { x: 250, y: 300 },
    ],
  };
  return { nodes, moving, fixed };
}
