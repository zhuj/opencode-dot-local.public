import assert from "node:assert/strict";
import test from "node:test";
import type { EdgeOccurrence, ModelDocument } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { planFiniteLayout } from "../finite-layout.js";
import { ProfileRegistry } from "../profiles.js";

const options = {
  algorithm: "grid" as const,
  direction: "right" as const,
  spacing: 72,
  nodeIds: ["a", "b"],
  preserveGroups: true,
  routingStrategy: "separate" as const,
};
const authored = {
  routing: "smooth" as const,
  routeMode: "manual" as const,
  routingPoints: [
    { x: 1000, y: 235 },
    { x: 1000, y: 635 },
  ],
  labelPlacement: { segment: 1, ratio: 0.3, offset: 40 },
};

function fixture() {
  const profile = new ProfileRegistry().get("archimate4");
  const document = createDocument({ id: "group-reset", name: "Grouped route reset" }, profile),
    view = document.views.main;
  for (const [id, x, y, width, height] of [
    ["owner", 0, 0, 1600, 1000],
    ["a", 100, 200, 120, 70],
    ["b", 600, 600, 120, 70],
    ["c", 1900, 200, 120, 70],
    ["d", 2100, 500, 120, 70],
  ] as const) {
    document.entities[id] = { id, type: "process", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y, width, height };
  }
  for (const child of ["a", "b"])
    document.relationships[`owns-${child}`] = {
      id: `owns-${child}`,
      type: "composition",
      sourceId: "owner",
      targetId: child,
      properties: {},
    };
  for (const [id, sourceId, targetId] of [
    ["flow", "a", "b"],
    ["outside", "c", "d"],
  ] as const) {
    document.relationships[id] = { id, type: "flow", sourceId, targetId, properties: {} };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
      ...(id === "flow"
        ? structuredClone(authored)
        : {
            routing: "polyline",
            routeMode: "manual",
            routingPoints: [
              { x: 2300, y: 235 },
              { x: 2300, y: 535 },
            ],
          }),
    };
  }
  view.layout = { caption: "hidden", connectionRouting: "direct", edgeOverlap: "none" };
  document.views.reference = { ...structuredClone(view), id: "reference", name: "Reference" };
  return { document, profile };
}

function assertReset(edge: EdgeOccurrence) {
  assert.equal(
    edge.routing,
    undefined,
    "Reset must remove an explicit style override and inherit the View default.",
  );
  assert.equal(edge.routeMode, "auto");
  assert.deepEqual(edge.routingPoints, []);
  assert.equal(edge.labelPlacement, undefined);
}
function assertPreserved(document: ModelDocument, before: ModelDocument) {
  assert.deepEqual(document.views.main.nodes.owner, before.views.main.nodes.owner);
  for (const id of ["c", "d"])
    assert.deepEqual(document.views.main.nodes[id], before.views.main.nodes[id]);
  assert.deepEqual(document.views.main.edges.outside, before.views.main.edges.outside);
  assert.deepEqual(document.views.reference, before.views.reference);
  assert.deepEqual(document.entities, before.entities);
  assert.deepEqual(document.relationships, before.relationships);
}

for (const preserveManualRoutes of [true, false])
  test(`grouped reset releases scoped manual geometry when preserveManualRoutes is ${preserveManualRoutes}`, async () => {
    const { document, profile } = fixture(),
      before = structuredClone(document);
    const plan = await planFiniteLayout(document, profile, "main", {
      ...options,
      resetRoutes: true,
      preserveManualRoutes,
    });
    assert(plan.nodeCount > 0, plan.warnings.join("\n"));
    assert(plan.edgeCount > 0);
    const saved = applyOperations(document, profile, plan.operations);
    assertReset(saved.views.main.edges.flow);
    assertPreserved(saved, before);
    assert.deepEqual(document, before);
  });

test("grouped reset still clears scoped routes when pins prevent every node move", async () => {
  const { document, profile } = fixture();
  document.views.main.nodeHints = { a: { pinned: true }, b: { pinned: true } };
  const before = structuredClone(document);
  const plan = await planFiniteLayout(document, profile, "main", {
    ...options,
    resetRoutes: true,
    preserveManualRoutes: true,
    respectPins: true,
  });
  assert.equal(plan.nodeCount, 0);
  assert(
    plan.edgeCount > 0,
    "An explicit reset is a route operation even when placement cannot move nodes.",
  );
  const saved = applyOperations(document, profile, plan.operations);
  assertReset(saved.views.main.edges.flow);
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(saved.views.main.nodeHints, before.views.main.nodeHints);
  assertPreserved(saved, before);
  assert.deepEqual(document, before);
});

test("grouped reset is retained when the selected nodes are already arranged", async () => {
  const { document: input, profile } = fixture();
  const flow = input.views.main.edges.flow;
  delete flow.routing;
  delete flow.labelPlacement;
  flow.routeMode = "auto";
  flow.routingPoints = [];
  const arrangement = await planFiniteLayout(input, profile, "main", {
    ...options,
    preserveManualRoutes: false,
  });
  assert(arrangement.nodeCount > 0, arrangement.warnings.join("\n"));
  const document = applyOperations(input, profile, arrangement.operations);
  Object.assign(document.views.main.edges.flow, structuredClone(authored));
  const before = structuredClone(document);
  const plan = await planFiniteLayout(document, profile, "main", {
    ...options,
    resetRoutes: true,
    preserveManualRoutes: true,
  });
  assert.equal(plan.nodeCount, 0, "Reset alone must not disturb an already arranged group.");
  assert(plan.edgeCount > 0, "The reset must survive an empty placement plan.");
  const saved = applyOperations(document, profile, plan.operations);
  assertReset(saved.views.main.edges.flow);
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assertPreserved(saved, before);
  assert.deepEqual(document, before);
});
