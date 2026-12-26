import assert from "node:assert/strict";
import { test } from "node:test";
import { EditHistory } from "../client/edit-history.js";
import { historyTransitionTarget } from "../client/history-transition.js";
import type { IdleWorkScope } from "../client/idle-work.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import type { ModelDocument, ModelSnapshot, Operation, Point, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { restoreOperations } from "../editing.js";
import { ALL_VIEW_ID } from "../projections.js";

const profile: Profile = {
  id: "route-history",
  version: "1.0.0",
  label: "Route history",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
const work: IdleWorkScope = { schedule() {}, cancel() {}, dispose() {} };
const observed = (document: ModelDocument): ModelSnapshot => ({
  document,
  checksum: `revision-${document.revision}`,
});

function fixture(): ModelDocument {
  const document = createDocument({ id: "route-history", name: "Route history" }, profile);
  const positions = [
    ["root", 0, 220],
    ["a", 320, 40],
    ["b", 320, 400],
    ["c", 660, 40],
    ["d", 660, 400],
    ["sink", 980, 220],
  ] as const;
  for (const [id, x, y] of positions) {
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    document.views.main.nodes[id] = { id, entityId: id, x, y, width: 140, height: 76 };
  }
  for (const [sourceId, targetId] of [
    ["root", "a"],
    ["root", "b"],
    ["a", "d"],
    ["b", "c"],
    ["c", "sink"],
    ["d", "sink"],
  ]) {
    const id = `${sourceId}-${targetId}`;
    document.relationships[id] = { id, type: "flow", sourceId, targetId, properties: {} };
    document.views.main.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
      routing: "orthogonal-rounded",
      routeMode: "auto",
    };
  }
  return document;
}

test("Undo and Redo alignment restore exact automatic routes, including absent saved bends", async () => {
  const before = observed(fixture()),
    original = structuredClone(before.document);
  const operations: Operation[] = [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "c",
      bounds: { x: 320, y: 40, width: 140, height: 76 },
    },
  ];
  const local = {
    ...before,
    document: projectOptimisticOperations(before.document, operations, profile).document,
  };
  const aligned = observed(applyOperations(before.document, profile, operations));
  assert.deepEqual(
    local.document.views,
    aligned.document.views,
    "the aligned preview matches durable geometry",
  );
  assert(
    aligned.document.views.main.edges["c-sink"].routingPoints?.length,
    "alignment must exercise automatic center-route repair",
  );
  const history = new EditHistory(
    () => {},
    () => {},
    work,
  );
  history.observe(before);
  history.local("align-left", before, local, operations);
  history.accept("align-left", before.checksum, aligned, before);
  history.observe(aligned);
  let current = aligned;
  const submit = async (replay: Operation[], base: ModelSnapshot) => {
    const optimistic = projectOptimisticOperations(base.document, replay, profile).document;
    current = observed(applyOperations(base.document, profile, replay));
    assert.deepEqual(
      optimistic.views,
      current.document.views,
      "the inverse preview matches durable geometry",
    );
    return current;
  };
  await history.replay("undo", current, profile, submit);
  assert.deepEqual(
    current.document.views.main,
    before.document.views.main,
    "Undo restores both positions and the original implicit automatic connections",
  );
  for (const edge of Object.values(current.document.views.main.edges))
    assert(!Object.hasOwn(edge, "routingPoints"));
  await history.replay("redo", current, profile, submit);
  assert.deepEqual(
    current.document.views.main,
    aligned.document.views.main,
    "Redo restores the exact normalized alignment",
  );
  assert.deepEqual(current.document.relationships, before.document.relationships);
  assert.deepEqual(
    before.document,
    original,
    "neither normalization nor history mutates its source snapshot",
  );
});

test("explicit replacement edge geometry wins over simultaneous endpoint movement", () => {
  for (const routingPoints of [
    undefined,
    [],
    [
      { x: 810, y: 78 },
      { x: 810, y: 258 },
    ],
  ] as (Point[] | undefined)[]) {
    const before = fixture();
    const replacement = {
      ...before.views.main.edges["c-sink"],
      ...(routingPoints === undefined ? {} : { routingPoints }),
    };
    const operations: Operation[] = [
      { kind: "removeOccurrence", viewId: "main", occurrenceId: replacement.id },
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "c",
        bounds: { x: 320, y: 40, width: 140, height: 76 },
      },
      { kind: "addEdgeOccurrence", viewId: "main", occurrence: replacement },
    ];
    const after = applyOperations(before, profile, operations);
    assert.deepEqual(
      after.views.main.edges[replacement.id],
      replacement,
      "explicit edge replacement owns its route even when bends are absent or empty",
    );
    assert.deepEqual(
      projectOptimisticOperations(before, operations, profile).document.views,
      after.views,
    );
    assert.deepEqual(after.relationships, before.relationships);
  }
});

test("exact implicit-route restoration keeps unrelated current edits and named ports", () => {
  const before = fixture();
  before.entities.d.ports = [{ id: "out", label: "Output", direction: "both", side: "right" }];
  before.relationships["d-sink"].sourcePortId = "out";
  const aligned = applyOperations(before, profile, [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "c",
      bounds: { x: 320, y: 40, width: 140, height: 76 },
    },
  ]);
  const current = applyOperations(aligned, profile, [
    { kind: "renameView", viewId: "main", name: "A newer view title" },
    { kind: "updateEntity", entityId: "d", label: "Edited elsewhere" },
    {
      kind: "updateEdgeOccurrence",
      viewId: "main",
      occurrenceId: "d-sink",
      routeMode: "manual",
      routingPoints: [
        { x: 900, y: 438 },
        { x: 900, y: 258 },
      ],
    },
  ]);
  const target = historyTransitionTarget(current, aligned, before);
  const operations = restoreOperations(current, target, profile);
  const restored = applyOperations(current, profile, operations);
  assert.deepEqual(restored.views, target.views);
  assert.equal(restored.views.main.name, "A newer view title");
  assert.equal(restored.entities.d.label, "Edited elsewhere");
  assert.deepEqual(restored.views.main.edges["d-sink"], current.views.main.edges["d-sink"]);
  assert.deepEqual(restored.entities.d.ports, before.entities.d.ports);
  assert.equal(restored.relationships["d-sink"].sourcePortId, "out");
});

test("All view Undo and Redo preserve absent automatic bends without inventing empty polylines", () => {
  const before = fixture();
  before.allLayout = {
    nodes: Object.fromEntries(
      Object.values(before.views.main.nodes).map(({ id, x, y, width, height }) => [
        id,
        { x, y, width, height },
      ]),
    ),
    edges: Object.fromEntries(
      Object.values(before.views.main.edges).map(({ id, routing, routeMode }) => [
        id,
        { routing, routeMode },
      ]),
    ),
  };
  const aligned = applyOperations(before, profile, [
    {
      kind: "updateNodeOccurrence",
      viewId: ALL_VIEW_ID,
      occurrenceId: "c",
      bounds: { x: 320, y: 40, width: 140, height: 76 },
    },
  ]);
  const undo = restoreOperations(aligned, before, profile);
  const undone = applyOperations(aligned, profile, undo);
  assert.deepEqual(undone.allLayout, before.allLayout);
  assert.deepEqual(undone.views, before.views, "All view history does not change saved views");
  assert.deepEqual(
    projectOptimisticOperations(aligned, undo, profile).document.allLayout,
    undone.allLayout,
  );
  const redone = applyOperations(undone, profile, restoreOperations(undone, aligned, profile));
  assert.deepEqual(redone.allLayout, aligned.allLayout);
});

test("Undo of a highly connected node stays within the edit budget and restores every implicit route", () => {
  const before = fixture();
  for (let index = 0; index < 140; index++) {
    const id = `extra-${index}`,
      edgeId = `c-${id}`;
    before.entities[id] = { id, type: "box", label: id, properties: {} };
    before.views.main.nodes[id] = {
      id,
      entityId: id,
      x: 1100 + index * 2,
      y: index * 90,
      width: 140,
      height: 76,
    };
    before.relationships[edgeId] = {
      id: edgeId,
      type: "flow",
      sourceId: "c",
      targetId: id,
      properties: {},
    };
    before.views.main.edges[edgeId] = {
      id: edgeId,
      relationshipId: edgeId,
      sourceOccurrenceId: "c",
      targetOccurrenceId: id,
      routing: "orthogonal-rounded",
      routeMode: "auto",
    };
  }
  const moved = applyOperations(before, profile, [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "c",
      bounds: { x: 320, y: 40, width: 140, height: 76 },
    },
  ]);
  const undo = restoreOperations(moved, before, profile);
  assert(
    undo.length <= 256,
    "route restoration must not require two commands per incident connection",
  );
  const restored = applyOperations(moved, profile, undo);
  assert.deepEqual(restored.views, before.views);
});
