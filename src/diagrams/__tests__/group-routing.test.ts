import assert from "node:assert/strict";
import test from "node:test";
import { balancedRouteProblems, prepareBalancedRoute } from "../balanced-route-geometry.js";
import { originalBalancedRoute } from "../balanced-routing.js";
import type { ViewGroupFrame } from "../container-presentation.js";
import { nodePortBounds, portTabs } from "../port-geometry.js";
import { schematicGroupPathProblem } from "../schematic-groups.js";
import { routeSchematicEdgesSync } from "../schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

const node = (id: string, x: number, y: number, width = 80, height = 48): SchematicNode => ({
  occurrence: { id, entityId: id, x, y, width, height },
  envelope: { x, y, width, height },
  band: { id: "", order: 0 },
  type: { id: "card", label: "Card", shape: "rect", color: "#555" },
});
const edge = (id: string, source: string, target: string): SchematicEdge => ({
  occurrence: {
    id,
    relationshipId: id,
    sourceOccurrenceId: source,
    targetOccurrenceId: target,
    routeMode: "auto",
    routing: "orthogonal-rounded",
  },
  relationship: { id, type: "link", sourceId: source, targetId: target, properties: {} },
  type: { id: "link", label: "Link", sources: ["card"], targets: ["card"] },
  role: { role: "association", direction: "forward" },
  caption: "",
});
function group(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  members: string[],
): SchematicNode {
  const result = node(id, x, y, width, height),
    bounds = { ...result.envelope };
  const header = { x, y, width, height: 40 };
  const frame: ViewGroupFrame = {
    occurrenceId: id,
    bounds,
    header,
    content: { x: x + 8, y: y + 48, width: width - 16, height: height - 56 },
    reserved: [header],
    nativeContainer: false,
    members,
    directMembers: members,
    effectiveMembers: members,
    enclosed: members,
    geometricMembers: [],
  };
  return { ...result, groupFrame: frame };
}
function assertClear(nodes: SchematicNode[], moving: SchematicEdge, crossingPolicy?: "balanced") {
  const before = structuredClone(nodes),
    result = routeSchematicEdgesSync(nodes, [moving], { crossingPolicy, edgeOverlap: "none" });
  assert.deepEqual(result.failed, [], result.warnings.join("\n"));
  const saved = originalBalancedRoute(
    { ...moving, occurrence: { ...moving.occurrence, ...result.edges[moving.occurrence.id] } },
    new Map(nodes.map((value) => [value.occurrence.id, value])),
  )!;
  assert.deepEqual(saved.points, result.paths[moving.occurrence.id]);
  const problems = balancedRouteProblems(prepareBalancedRoute(saved, nodes), nodes);
  assert.equal(problems.problem, undefined, JSON.stringify(problems));
  assert.equal(schematicGroupPathProblem(saved.points, nodes, moving), undefined);
  assert.deepEqual(nodes, before);
  return saved;
}

for (const policy of [undefined, "balanced"] as const) {
  test(`${policy ?? "standard"} routes between members inside a process without treating the frame as a solid node`, () => {
    const nodes = [
      group("process", 0, 0, 640, 480, ["a", "b"]),
      node("a", 80, 120),
      node("b", 450, 300),
    ];
    const moving = edge("inside", "a", "b");
    moving.caption = "internal flow";
    assertClear(nodes, moving, policy);
  });

  test(`${policy ?? "standard"} routes an explicit composition edge from the owner header to its child`, () => {
    const nodes = [group("process", 0, 0, 640, 480, ["a"]), node("a", 270, 240)];
    const moving = edge("composition", "process", "a");
    moving.type.sourceMarker = "diamond-filled";
    const saved = assertClear(nodes, moving, policy);
    assert.equal(saved.points[0].y, 40, "The source is the visible lower header boundary.");
  });

  test(`${policy ?? "standard"} internal routes respect nested unrelated frames`, () => {
    const nodes = [
      group("outer", 0, 0, 900, 650, ["a", "b", "sibling"]),
      group("sibling", 300, 170, 220, 220, []),
      node("a", 80, 260),
      node("b", 690, 260),
    ];
    const saved = assertClear(nodes, edge("around-sibling", "a", "b"), policy);
    assert(
      saved.points.some((point) => point.y < 160 || point.y > 400),
      "The route must go around the sibling frame.",
    );
  });

  test(`${policy ?? "standard"} external connections can leave a member's frame away from its header`, () => {
    const nodes = [
      group("process", 0, 0, 500, 420, ["a"]),
      node("a", 270, 240),
      node("outside", 760, 240),
    ];
    assertClear(nodes, edge("external", "a", "outside"), policy);
  });
}

test("group validation rejects an otherwise clear detour outside common content and an internal header crossing", () => {
  const nodes = [
    group("process", 0, 0, 640, 480, ["a", "b"]),
    node("a", 80, 120),
    node("b", 450, 300),
  ];
  const moving = edge("outside", "a", "b");
  moving.occurrence.routingPoints = [
    { x: 200, y: 144 },
    { x: 200, y: -100 },
    { x: 600, y: -100 },
    { x: 600, y: 324 },
  ];
  const saved = originalBalancedRoute(
    moving,
    new Map(nodes.map((value) => [value.occurrence.id, value])),
  )!;
  const problems = balancedRouteProblems(prepareBalancedRoute(saved, nodes), nodes);
  assert.equal(problems.invalidRoutes, 1);
  assert(problems.nodeCollisions > 0, "Crossing the owner header remains a node collision.");
});

test("explicit named owner ports stay on the full frame, not its title band", () => {
  const owner = group("process", 0, 0, 640, 480, ["a"]);
  owner.ports = [{ id: "out", label: "Out", side: "right", direction: "out", offset: 0.8 }];
  const moving = edge("port", "process", "a");
  moving.relationship.sourcePortId = "out";
  const nodes = [owner, node("a", 270, 240)];
  const points = originalBalancedRoute(
    moving,
    new Map(nodes.map((value) => [value.occurrence.id, value])),
  )!.points;
  const tab = portTabs(owner.ports, owner.occurrence)[0];
  assert.deepEqual(
    points[0],
    { x: owner.occurrence.x + tab.anchor.x, y: owner.occurrence.y + tab.anchor.y },
    "Named anchors retain the real full-shell port position.",
  );
});

for (const policy of [undefined, "balanced"] as const)
  test(`${policy ?? "standard"} keeps named owner ports reachable on an enclosing frame`, () => {
    const owner = group("process", 0, 0, 640, 480, ["a"]);
    owner.ports = [{ id: "out", label: "Out", side: "right", direction: "out" }];
    owner.envelope = nodePortBounds(owner.occurrence, owner.ports);
    const moving = edge("port", "process", "a");
    moving.relationship.sourcePortId = "out";
    assertClear([owner, node("a", 270, 240)], moving, policy);
  });
