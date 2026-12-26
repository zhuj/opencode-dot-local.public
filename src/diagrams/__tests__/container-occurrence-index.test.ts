import assert from "node:assert/strict";
import test from "node:test";
import {
  ContainerOccurrenceIndex,
  containerMemberOccurrences,
  containerMovementOccurrences,
  viewGroupFrames,
} from "../container-presentation.js";
import type { ModelDocument, NodeOccurrence, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { projectDiagram } from "../glsp/diagram-projection.js";

const profile: Profile = {
  id: "mindmap",
  version: "1.0.0",
  label: "Hierarchy",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "topic", label: "Topic", shape: "rounded", color: "#555" }],
  edgeTypes: [{ id: "parent", label: "Parent", sources: ["topic"], targets: ["topic"] }],
};
const node = (
  id: string,
  entityId: string,
  x: number,
  y: number,
  width = 100,
  height = 60,
): NodeOccurrence => ({ id, entityId, x, y, width, height });
function addEntity(document: ModelDocument, id: string) {
  document.entities[id] = { id, type: "topic", label: id, properties: {} };
}
function owns(document: ModelDocument, owner: string, member: string) {
  const id = `${owner}-${member}`;
  document.relationships[id] = {
    id,
    type: "parent",
    sourceId: owner,
    targetId: member,
    properties: {},
  };
}
function chain(count: number) {
  const document = createDocument({ id: "chain", name: "Chain" }, profile),
    view = document.views.main;
  for (let i = 0; i < count; i++) {
    const id = `n${i}`;
    addEntity(document, id);
    view.nodes[id] = node(id, id, i * 200, 0, 120, 80);
    if (i) owns(document, `n${i - 1}`, id);
  }
  return { document, view };
}

test("indexed assignment retains duplicate appearance, hint, visibility and sole-owner rules", () => {
  const document = createDocument({ id: "assignments", name: "Assignments" }, profile),
    view = document.views.main;
  for (const id of ["owner", "nested", "leaf", "outside", "unrelated"]) addEntity(document, id);
  owns(document, "owner", "nested");
  owns(document, "nested", "leaf");
  owns(document, "nested", "outside");
  view.nodes = Object.fromEntries(
    [
      node("outer-large", "owner", 0, 0, 800, 600),
      node("outer-small", "owner", 10, 10, 500, 350),
      node("outer-away", "owner", 1000, 0, 800, 600),
      node("inner", "nested", 100, 100, 250, 150),
      node("leaf", "leaf", 150, 125),
      node("outside", "outside", 2200, 0),
      node("unrelated", "unrelated", 150, 200),
    ].map((row) => [row.id, row]),
  );
  view.nodeHints = {
    unrelated: { containerOccurrenceId: "outer-small" },
    leaf: { containerOccurrenceId: "outer-away" },
  };
  const index = new ContainerOccurrenceIndex(document, profile, view);
  assert.deepEqual(index.members("outer-large"), []);
  assert.deepEqual(index.members("outer-small"), ["inner"], "The smallest enclosing peer wins.");
  assert.deepEqual(
    index.members("inner"),
    ["leaf", "outside"],
    "A sole owner appearance keeps an outside canonical member.",
  );
  assert.deepEqual(
    index.members("outer-away"),
    [],
    "A hint cannot invent membership or target the wrong owner entity.",
  );
  assert.deepEqual(index.movement("outer-small"), ["inner", "leaf", "outside"]);
  assert.deepEqual(
    index.movement("outer-small", new Set(["outer-small", "leaf"])),
    [],
    "Hidden intermediate owners stop visible movement traversal.",
  );
  assert.deepEqual(index.movement("outer-small", new Set(["outer-small", "inner", "leaf"])), [
    "inner",
    "leaf",
  ]);
  assert.deepEqual(
    index.members("outer-large", new Set(["outer-large", "inner"])),
    [],
    "Filtering does not reassign a hidden owner peer.",
  );

  view.nodes["inner-away"] = node("inner-away", "nested", 1200, 100, 250, 150);
  view.nodeHints.leaf = { containerOccurrenceId: "inner-away" };
  const refreshed = new ContainerOccurrenceIndex(document, profile, view);
  assert.deepEqual(refreshed.members("inner"), []);
  assert.deepEqual(
    refreshed.members("inner-away"),
    ["leaf"],
    "An explicit valid appearance hint overrides geometry.",
  );
  assert.deepEqual(containerMemberOccurrences(document, profile, view, "inner-away"), ["leaf"]);
  assert.deepEqual(containerMovementOccurrences(document, profile, view, "outer-away"), [
    "inner-away",
    "leaf",
  ]);
  delete view.nodeHints.leaf;
  assert.deepEqual(
    containerMemberOccurrences(document, profile, view, "inner"),
    ["leaf"],
    "New calls observe mutated hints without an identity cache.",
  );
});

test("indexed descendant traversal handles cycles once and keeps cached results private", () => {
  const document = createDocument({ id: "cycles", name: "Cycles" }, profile),
    view = document.views.main;
  for (const id of ["a", "b", "leaf"]) {
    addEntity(document, id);
    view.nodes[id] = node(id, id, 0, 0, 300, 200);
  }
  owns(document, "a", "b");
  owns(document, "b", "a");
  owns(document, "a", "leaf");
  owns(document, "b", "leaf");
  const index = new ContainerOccurrenceIndex(document, profile, view);
  assert.deepEqual(index.movement("a"), ["b", "leaf"]);
  assert.deepEqual(index.movement("b"), ["a", "leaf"]);
  assert.deepEqual(index.movement("a", new Set(["a", "leaf"])), ["leaf"]);
  index.movement("a").splice(0);
  index.members("a").push("unrelated");
  assert.deepEqual(index.movement("a"), ["b", "leaf"]);
  assert.deepEqual(index.members("a"), ["b", "leaf"]);
});

test("an 800-node disjoint hierarchy derives no frames within a deterministic work budget", () => {
  const { document, view } = chain(800),
    before = structuredClone(document);
  let work = 0;
  const frames = viewGroupFrames(document, profile, view, {}, undefined, {
    check: (units) => {
      assert.ok(Number.isSafeInteger(units) && units > 0);
      work += units;
      assert.ok(
        work < 2_000_000,
        "Occurrence derivation must not repeatedly rescan the entire view for each descendant.",
      );
    },
  });
  assert.equal(frames.size, 0);
  const projection = projectDiagram({ document, checksum: "a".repeat(64) }, view, profile);
  assert.equal(projection.children.length, 800);
  const root = projection.children.find((child) => child.id === "node:n0")!;
  assert.equal(root.args?.groupFrame, false);
  assert.deepEqual(
    JSON.parse(String(root.args?.containerMoveMembers)),
    Array.from({ length: 799 }, (_, i) => `n${i + 1}`),
  );
  assert.deepEqual(document, before);
});

test("frame derivation propagates incremental-budget and cancellation exceptions during traversal", () => {
  const { document, view } = chain(800),
    before = structuredClone(document),
    stopped = new Error("stop frame derivation");
  let work = 0;
  assert.throws(
    () =>
      viewGroupFrames(document, profile, view, {}, undefined, {
        check: (units) => {
          work += units;
          if (work > 20_000) throw stopped;
        },
      }),
    (error) => error === stopped,
  );
  assert.ok(
    work > 20_000 && work < 21_000,
    "Budget checks run inside descendant traversal, before an entire hierarchy is expanded.",
  );
  assert.deepEqual(document, before);
});
