import assert from "node:assert/strict";
import test from "node:test";
import { ChangeBoundsOperation, ChangeRoutingPointsOperation } from "@eclipse-glsp/protocol";
import { updateNamedPortGeometry } from "../client/named-ports.js";
import { type GeometryElement, OptimisticGeometry } from "../client/optimistic-geometry.js";
import { PORT_TAB_GAP, PORT_TAB_HEIGHT, PORT_TAB_INSET } from "../port-geometry.js";

function fixture() {
  const slot = (id: string, schemaOrder: number): GeometryElement => ({
    id: `port:a:${id}`,
    type: "port",
    position: { x: 0, y: 0 },
    size: { width: 20, height: 20 },
    args: { namedTab: true, portId: id, schemaOrder, label: id, side: "top", direction: "both" },
  });
  const first = slot("first", 0),
    second = slot("second", 1),
    third = slot("third", 2);
  const node: GeometryElement = {
    id: "node:a",
    type: "node:box",
    position: { x: 200, y: 0 },
    size: { width: 100, height: 80 },
    children: [third, first, second],
    args: { entityId: "a", representation: "structree", slotDisplay: "expanded" },
  };
  const neighbor: GeometryElement = {
    id: "node:b",
    type: "node:box",
    position: { x: -200, y: 0 },
    size: { width: 100, height: 80 },
    args: { entityId: "b" },
  };
  const edge: GeometryElement = {
    id: "edge:first",
    type: "edge:flow",
    sourceId: first.id,
    targetId: neighbor.id,
    routingPoints: [],
    args: { relationshipId: "first" },
  };
  const thirdEdge: GeometryElement = {
    ...edge,
    id: "edge:third",
    sourceId: third.id,
    args: { relationshipId: "third" },
  };
  const root: GeometryElement = {
    id: "graph",
    type: "graph",
    children: [node, neighbor, edge, thirdEdge],
    args: { modelId: "model", viewId: "main", domainRevision: 1, checksum: "base" },
  };
  return { root, node, neighbor, edge, thirdEdge, first, second, third };
}

test("live geometry repacks by schema order and recomputes stationary slots on neighbor moves, bends and edge removal", () => {
  const { root, neighbor, edge, first, second, third } = fixture();
  assert.equal(updateNamedPortGeometry(root), true);
  assert.equal(first.args?.side, "left");
  assert.equal(third.args?.side, "left");
  assert.equal(second.args?.side, "right");
  assert.equal(first.position?.y, PORT_TAB_INSET);
  assert.equal(third.position?.y, PORT_TAB_INSET + PORT_TAB_HEIGHT + PORT_TAB_GAP);
  assert.equal(second.position?.y, PORT_TAB_INSET);
  assert.equal(updateNamedPortGeometry(root), false);
  neighbor.position = { x: 600, y: 0 };
  updateNamedPortGeometry(root);
  assert.equal(first.args?.side, "right");
  assert.equal(third.args?.side, "right");
  edge.routingPoints = [{ x: 100, y: 20 }];
  updateNamedPortGeometry(root);
  assert.equal(first.args?.side, "left");
  assert.equal(third.args?.side, "right");
  root.children = root.children?.filter((child) => child !== edge);
  updateNamedPortGeometry(root);
  assert.equal(first.args?.side, "right");
  root.children = [...(root.children ?? []), edge];
  updateNamedPortGeometry(root);
  assert.equal(first.args?.side, "left");
});

test("optimistic final overlays update remote endpoint slots and preserve the authoritative model version", () => {
  const { root, node, first, neighbor, edge } = fixture();
  const geometry = new OptimisticGeometry("model", "main");
  geometry.receiveModel(root, {});
  assert.equal(first.args?.side, "left");
  geometry.enqueue(
    "move-neighbor",
    ChangeBoundsOperation.create([
      {
        elementId: neighbor.id,
        newPosition: { x: 600, y: 0 },
        newSize: { width: 100, height: 80 },
      },
    ]),
    root,
  );
  geometry.render(root);
  assert.equal(first.args?.side, "right");
  geometry.enqueue(
    "bend",
    ChangeRoutingPointsOperation.create([
      { elementId: edge.id, newRoutingPoints: [{ x: 100, y: 20 }] },
    ]),
    root,
  );
  geometry.render(root);
  assert.equal(first.args?.side, "left");
  geometry.enqueue(
    "resize",
    ChangeBoundsOperation.create([{ elementId: node.id, newSize: { width: 200, height: 30 } }]),
    root,
  );
  geometry.render(root);
  assert.equal(first.args?.side, "left");
  assert.equal(root.args?.domainRevision, 1);
  assert.equal(root.args?.checksum, "base");
  // The viewer runs the same pure placement after the live-layout transient overlay.
  edge.routingPoints = [];
  neighbor.position = { x: 900, y: 0 };
  updateNamedPortGeometry(root);
  assert.equal(first.args?.side, "right");
  assert.equal(first.position?.x, 193);
});

test("slot caching notices in-place target bends, schema order and stale derived geometry", () => {
  const { root, edge, first, third } = fixture();
  [edge.sourceId, edge.targetId] = [edge.targetId, edge.sourceId];
  edge.routingPoints = [
    { x: 0, y: 20 },
    { x: 100, y: 20 },
  ];
  updateNamedPortGeometry(root);
  assert.equal(first.args?.side, "left");
  edge.routingPoints[1].x = 600;
  assert.equal(updateNamedPortGeometry(root), true);
  assert.equal(first.args?.side, "right");
  edge.routingPoints[1].x = 100;
  first.args!.schemaOrder = 4;
  updateNamedPortGeometry(root);
  assert.equal(third.position?.y, PORT_TAB_INSET);
  assert.equal(first.position?.y, PORT_TAB_INSET + PORT_TAB_HEIGHT + PORT_TAB_GAP);
  first.args!.side = "right";
  first.position!.x = 900;
  assert.equal(updateNamedPortGeometry(root), true);
  assert.equal(first.args?.side, "left");
  assert.notEqual(first.position?.x, 900);
  assert.equal(updateNamedPortGeometry(root), false);
});

test("Presentation and collapsed modes never repack stale named tabs during live geometry", () => {
  const { root, node, neighbor, first } = fixture();
  for (const representation of [undefined, "presentation"] as const) {
    if (representation) node.args!.representation = representation;
    else delete node.args!.representation;
    node.args!.slotDisplay = "expanded";
    const before = structuredClone(first);
    neighbor.position = { x: neighbor.position!.x + 50, y: 20 };
    assert.equal(updateNamedPortGeometry(root), false);
    assert.deepEqual(first, before);
  }
  node.args!.representation = "structree";
  node.args!.slotDisplay = "collapsed";
  assert.equal(updateNamedPortGeometry(root), false);
  delete node.args!.slotDisplay;
  assert.equal(
    updateNamedPortGeometry(root),
    false,
    "unspecified Structree slot display is collapsed",
  );
  node.args!.slotDisplay = "expanded";
  assert.equal(
    updateNamedPortGeometry(root),
    true,
    "restoring Structree expansion invalidates the placement cache",
  );
  assert.equal(first.args!.side, "left");
});
