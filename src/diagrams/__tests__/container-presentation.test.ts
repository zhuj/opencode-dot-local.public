import assert from "node:assert/strict";
import test from "node:test";
import {
  containerMovementSelection,
  orderSceneContainers,
  updateMembershipGeometry,
} from "../client/container-layers.js";
import {
  containerFacts,
  containerMemberOccurrences,
  containerMovementOccurrences,
  type LayerNode,
  orderContainerLayers,
  orderedViewNodes,
} from "../container-presentation.js";
import type { NodeOccurrence, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { projectDiagram } from "../glsp/diagram-projection.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

const profile: Profile = {
  id: "containers",
  version: "1.0.0",
  label: "Containers",
  description: "Container interaction fixture.",
  constraints: [],
  nodeTypes: [
    { id: "group", label: "Group", shape: "group", color: "#64748b" },
    { id: "item", label: "Item", shape: "rect", color: "#123456" },
  ],
  edgeTypes: [
    {
      id: "relates",
      label: "Relates",
      sources: ["group", "item"],
      targets: ["group", "item"],
      allowSelf: false,
    },
    {
      id: "member-of",
      label: "Member of",
      sources: ["group", "item"],
      targets: ["group"],
      allowSelf: false,
    },
  ],
};
const node = (
  id: string,
  entityId = id,
  x = 0,
  y = 0,
  width = 100,
  height = 60,
): NodeOccurrence => ({ id, entityId, x, y, width, height });
function fixture() {
  return applyOperations(createDocument({ id: "layers", name: "Layers" }, profile), profile, [
    ...["member", "unrelated", "inner", "outer"].map((id) => ({
      kind: "createEntity" as const,
      entity: {
        id,
        type: ["inner", "outer"].includes(id) ? "group" : "item",
        label: id,
        properties: {},
      },
    })),
    {
      kind: "createRelationship",
      relationship: {
        id: "outer-inner",
        type: "member-of",
        sourceId: "inner",
        targetId: "outer",
        properties: {},
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "inner-member",
        type: "member-of",
        sourceId: "member",
        targetId: "inner",
        properties: {},
      },
    },
    ...[
      node("member", "member", 90, 110),
      node("unrelated", "unrelated", 120, 90),
      node("inner", "inner", 60, 80, 240, 150),
      node("outer", "outer", 10, 10, 420, 310),
    ].map((occurrence) => ({ kind: "addNodeOccurrence" as const, viewId: "main", occurrence })),
  ]);
}
test("linked overlapping members paint above container bodies, with stable acyclic ordering for mutually linked groups", () => {
  const rows: LayerNode[] = [
    { ...node("member"), container: false, linkedIds: [] },
    { ...node("unrelated"), container: false, linkedIds: [] },
    { ...node("outer", "outer", 0, 0, 400, 300), container: true, linkedIds: ["member", "inner"] },
    {
      ...node("inner", "inner", 10, 10, 200, 100),
      container: true,
      linkedIds: ["outer", "member"],
    },
  ];
  const ordered = orderContainerLayers(rows).map((row) => row.id);
  assert.ok(ordered.indexOf("outer") < ordered.indexOf("inner"));
  assert.ok(ordered.indexOf("inner") < ordered.indexOf("member"));
  assert.ok(
    ordered.indexOf("unrelated") < ordered.indexOf("outer"),
    "Unrelated nodes do not gain a semantic layer constraint.",
  );
  const away = rows.map((row) => (row.id === "member" ? { ...row, x: 1000 } : row));
  assert.equal(
    orderContainerLayers(away)[0].id,
    "member",
    "Non-overlapping linked shapes keep their unconstrained order.",
  );
  assert.deepEqual(
    orderContainerLayers([...rows].reverse())
      .filter((row) => row.container)
      .map((row) => row.id),
    ["outer", "inner"],
  );
});
test("occurrence pairing cannot create membership, and nested move-with-members only traverses visible recorded membership", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  view.nodeHints = { unrelated: { containerOccurrenceId: "outer" } };
  assert.deepEqual(containerMemberOccurrences(document, profile, view, "outer"), ["inner"]);
  assert.deepEqual(containerMovementOccurrences(document, profile, view, "outer"), [
    "inner",
    "member",
  ]);
  assert.deepEqual(
    containerMovementOccurrences(document, profile, view, "outer", new Set(["outer", "inner"])),
    ["inner"],
  );
  assert.equal(containerFacts(document, profile).members.get("outer")?.has("unrelated"), false);
  view.nodes["inner-copy"] = node("inner-copy", "inner", 500, 0, 240, 150);
  assert.deepEqual(containerMemberOccurrences(document, profile, view, "inner"), ["member"]);
  view.nodeHints.member = { containerOccurrenceId: "inner-copy" };
  assert.deepEqual(containerMemberOccurrences(document, profile, view, "inner"), []);
  assert.deepEqual(containerMemberOccurrences(document, profile, view, "inner-copy"), ["member"]);
});
test("saved GLSP and SVG projections use the same container ordering and show readonly membership overlays", () => {
  const document = fixture();
  document.views.main.nodeHints = { inner: { showMembership: true } };
  const snapshot = { document, checksum: "a".repeat(64) },
    view = projectView(document, profile, "main"),
    before = structuredClone(document);
  const expected = orderedViewNodes(document, profile, view).map((node) => node.id);
  const graph = projectDiagram(snapshot, view, profile);
  assert.deepEqual(
    graph.children
      .filter((child) => child.id.startsWith("node:"))
      .map((child) => child.id.slice(5)),
    expected,
  );
  const inner = graph.children.find((child) => child.id === "node:inner")!;
  assert.equal(inner.args?.showMembership, true);
  assert.deepEqual(JSON.parse(String(inner.args?.containerMembers)), ["member"]);
  assert.ok(String(inner.args?.membershipGeometry).includes("member"));
  const output = renderViewSvg(snapshot, profile, view);
  assert.ok(output.svg.indexOf("translate(10 10)") < output.svg.indexOf("translate(60 80)"));
  assert.ok(output.svg.indexOf("translate(60 80)") < output.svg.indexOf("translate(90 110)"));
  assert.ok(output.svg.includes('data-membership-projection="member"'));
  assert.deepEqual(document, before);
});
test("live scene ordering uses model moves and recalculates read-only arrows as bounds move", () => {
  const member = {
      id: "node:member",
      position: { x: 50, y: 60 },
      size: { width: 100, height: 60 },
      args: { entityId: "member" },
    },
    group = {
      id: "node:group",
      position: { x: 0, y: 0 },
      size: { width: 400, height: 300 },
      args: {
        entityId: "group",
        container: true,
        containerLinks: '["member"]',
        containerMembers: '["member"]',
        showMembership: true,
        membershipGeometry: "",
      },
    },
    edge = { id: "edge:kept", args: {} };
  const children = [edge, member, group];
  const parent = {
    children,
    move(child: (typeof children)[number], index: number) {
      const old = children.indexOf(child);
      children.splice(old, 1);
      children.splice(index, 0, child);
    },
  };
  assert.equal(orderSceneContainers(parent), true);
  assert.deepEqual(
    children.map((item) => item.id),
    ["edge:kept", "node:group", "node:member"],
  );
  assert.equal(orderSceneContainers(parent), false);
  updateMembershipGeometry(children);
  const first = group.args.membershipGeometry;
  member.position.x += 80;
  updateMembershipGeometry(children);
  assert.notEqual(group.args.membershipGeometry, first);
  assert.equal(JSON.parse(group.args.membershipGeometry)[0].memberId, "member");
});
test("moving a selection expands every nested container once without selecting incidental overlaps", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  const graph = projectDiagram({ document, checksum: "a".repeat(64) }, view, profile),
    before = structuredClone(graph);
  assert.deepEqual(containerMovementSelection(["node:outer"], graph.children), [
    "node:outer",
    "node:inner",
    "node:member",
  ]);
  assert.deepEqual(
    containerMovementSelection(
      ["node:member", "node:outer", "node:inner", "node:outer"],
      graph.children,
    ),
    ["node:member", "node:outer", "node:inner"],
    "Dragging an already selected child also carries every selected group once.",
  );
  assert.deepEqual(containerMovementSelection(["node:unrelated"], graph.children), [
    "node:unrelated",
  ]);
  const filtered = graph.children.filter((item) => item.id !== "node:inner");
  assert.deepEqual(
    containerMovementSelection(["node:outer"], filtered),
    ["node:outer", "node:member"],
    "Only visible appearances move, including a visible descendant of a filtered nested container.",
  );
  assert.deepEqual(
    structuredClone(graph),
    before,
    "Movement expansion must not mutate source, geometry or selection metadata.",
  );
});
test("group movement carries members with overlapping bodies and leaves disjoint members fixed", () => {
  const group = {
    id: "node:group",
    position: { x: 100, y: 100 },
    size: { width: 200, height: 150 },
    args: { container: true, containerMembers: '["member"]' },
  };
  const member = { id: "node:member", position: { x: 0, y: 0 }, size: { width: 60, height: 40 } };
  const unrelated = {
    id: "node:unrelated",
    position: { x: 150, y: 150 },
    size: { width: 60, height: 40 },
  };
  for (const [label, x, y, overlaps] of [
    ["inside", 150, 150, true],
    ["same corner", 100, 100, true],
    ["overlaps left", 50, 150, true],
    ["overlaps right", 290, 150, true],
    ["overlaps top", 150, 70, true],
    ["overlaps bottom", 150, 240, true],
    ["outside left", 30, 150, false],
    ["outside right", 310, 150, false],
    ["outside top", 150, 50, false],
    ["outside bottom", 150, 260, false],
    ["touches left", 40, 150, false],
    ["touches right", 300, 150, false],
    ["touches top", 150, 60, false],
    ["touches bottom", 150, 250, false],
  ] as const) {
    member.position = { x, y };
    assert.deepEqual(
      containerMovementSelection(["node:group"], [group, member, unrelated]),
      overlaps ? ["node:group", "node:member"] : ["node:group"],
      label,
    );
  }
});
test("movement uses current geometry on each gesture and preserves explicitly selected outside nodes", () => {
  const group = {
    id: "node:group",
    position: { x: 0, y: 0 },
    size: { width: 200, height: 150 },
    args: { container: true, containerMoveMembers: '["member"]' },
  };
  const member = {
    id: "node:member",
    position: { x: 240, y: 30 },
    size: { width: 60, height: 40 },
  };
  const children = [group, member];
  const firstDrag = containerMovementSelection(["node:group"], children);
  assert.deepEqual(firstDrag, ["node:group"]);
  group.position.x = 100;
  assert.deepEqual(
    firstDrag,
    ["node:group"],
    "A held drag cannot pick up a newly overlapping member.",
  );
  assert.deepEqual(containerMovementSelection(["node:group"], children), [
    "node:group",
    "node:member",
  ]);
  member.position.x = 400;
  assert.deepEqual(containerMovementSelection(["node:group"], children), ["node:group"]);
  assert.deepEqual(containerMovementSelection(["node:group", "node:member"], children), [
    "node:group",
    "node:member",
  ]);
  assert.deepEqual(
    containerMovementSelection(["node:member"], children),
    ["node:member"],
    "Moving a child never moves its group.",
  );
});
test("nested group movement excludes outside descendants while carrying overlapping descendants once", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  view.nodes.member.x = 500;
  const project = () =>
    projectDiagram({ document, checksum: "a".repeat(64) }, view, profile).children;
  assert.deepEqual(containerMovementSelection(["node:outer"], project()), [
    "node:outer",
    "node:inner",
  ]);
  view.nodes.inner.x = 410;
  assert.deepEqual(
    containerMovementSelection(["node:outer"], project()),
    ["node:outer", "node:inner", "node:member"],
    "An overlapping nested group carries its own overlapping children.",
  );
  view.nodes.inner.x = 450;
  assert.deepEqual(
    containerMovementSelection(["node:outer"], project()),
    ["node:outer"],
    "A disjoint nested group and its outside descendants stay put.",
  );
});
test("movement never infers overlap from missing scene geometry", () => {
  const group = {
    id: "node:group",
    position: { x: 0, y: 0 },
    size: { width: 200, height: 150 },
    args: { container: true, containerMembers: '["member"]' },
  };
  const member = { id: "node:member", position: { x: 20, y: 30 }, size: { width: 60, height: 40 } };
  for (const children of [
    [group, { id: member.id, position: member.position }],
    [group, { id: member.id, size: member.size }],
    [{ id: group.id, args: group.args, position: group.position }, member],
    [{ id: group.id, args: group.args, size: group.size }, member],
  ])
    assert.deepEqual(containerMovementSelection(["node:group"], children), ["node:group"]);
});
test("target-owned membership is hidden only for the assigned containing owner occurrence", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  view.nodes["inner-copy"] = node("inner-copy", "inner", 50, 70, 280, 180);
  view.edges = Object.fromEntries(
    ["inner", "inner-copy"].map((targetOccurrenceId) => [
      targetOccurrenceId,
      {
        id: targetOccurrenceId,
        relationshipId: "inner-member",
        sourceOccurrenceId: "member",
        targetOccurrenceId,
      },
    ]),
  );
  const snapshot = { document, checksum: "duplicate-owner" };
  const hidden = () =>
    projectDiagram(snapshot, view, profile)
      .children.filter((element) => element.args?.membershipHidden === true)
      .map((element) => element.id);
  assert.deepEqual(
    hidden(),
    ["edge:inner"],
    "The smallest containing appearance is the assigned owner by default.",
  );
  view.nodeHints = { member: { containerOccurrenceId: "inner-copy" } };
  assert.deepEqual(hidden(), ["edge:inner-copy"]);
  assert.equal(renderViewSvg(snapshot, profile, view).edges, 1);
  view.nodes["inner-copy"].x = 600;
  assert.deepEqual(
    hidden(),
    [],
    "The explicitly assigned owner does not enclose the member when moved away.",
  );
});
test("the registered contains type is implicit only when the source is already a containing group", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  const extended = {
    ...profile,
    edgeTypes: [
      ...profile.edgeTypes,
      {
        id: "contains",
        label: "Holds",
        sources: ["group", "item"],
        targets: ["item"],
        allowSelf: false,
      },
    ],
  };
  document.relationships.contains = {
    id: "contains",
    type: "contains",
    sourceId: "inner",
    targetId: "member",
    properties: {},
  };
  delete document.relationships["inner-member"];
  view.edges = {
    contains: {
      id: "contains",
      relationshipId: "contains",
      sourceOccurrenceId: "inner",
      targetOccurrenceId: "member",
    },
  };
  const snapshot = { document, checksum: "declared-contains" };
  const projected = () =>
    projectDiagram(snapshot, view, extended).children.find(
      (element) => element.id === "edge:contains",
    );
  assert.equal(projected()?.args?.membershipHidden, true);
  assert.equal(renderViewSvg(snapshot, extended, view).edges, 0);
  view.nodes.member.x = 620;
  assert.equal(projected()?.args?.membershipHidden, false);
  assert.equal(renderViewSvg(snapshot, extended, view).edges, 1);
  document.relationships.contains.sourceId = "unrelated";
  view.edges.contains.sourceOccurrenceId = "unrelated";
  assert.equal(containerFacts(document, extended).members.has("unrelated"), false);
  assert.equal(projected()?.args?.membershipOwner, undefined);
});
test("movement expansion respects appearance assignments, missing members and cyclic fallback metadata", () => {
  const document = fixture(),
    view = projectView(document, profile, "main");
  view.nodes["inner-copy"] = node("inner-copy", "inner", 500, 0, 240, 150);
  view.nodeHints = { member: { containerOccurrenceId: "inner-copy" } };
  const graph = projectDiagram({ document, checksum: "a".repeat(64) }, view, profile);
  assert.deepEqual(containerMovementSelection(["node:inner"], graph.children), ["node:inner"]);
  assert.deepEqual(
    containerMovementSelection(["node:inner-copy"], graph.children),
    ["node:inner-copy"],
    "An explicit appearance assignment does not carry a physically disjoint member.",
  );
  const children = [
    {
      id: "node:outer",
      position: { x: 0, y: 0 },
      size: { width: 400, height: 300 },
      args: { container: true, containerMoveMembers: '["inner","missing","outer"]' },
    },
    {
      id: "node:inner",
      position: { x: 20, y: 30 },
      size: { width: 200, height: 150 },
      args: { container: true, containerMembers: '["outer","member"]' },
    },
    {
      id: "node:member",
      position: { x: 50, y: 60 },
      size: { width: 60, height: 40 },
      args: { containerMembers: '["unrelated"]' },
    },
    { id: "node:unrelated", position: { x: 50, y: 60 }, size: { width: 60, height: 40 }, args: {} },
  ];
  assert.deepEqual(containerMovementSelection(["node:outer"], children), [
    "node:outer",
    "node:inner",
    "node:member",
  ]);
  children[0].args.containerMoveMembers = "[]";
  assert.deepEqual(containerMovementSelection(["node:outer"], children), ["node:outer"]);
});
