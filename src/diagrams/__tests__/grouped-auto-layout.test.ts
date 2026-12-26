import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { previewLayoutDocument } from "../client/layout-preview.js";
import { viewGroupFrames } from "../container-presentation.js";
import type { Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { type FiniteLayoutOptions, planFiniteLayout } from "../finite-layout.js";
import { layoutActionOptions } from "../layout-actions.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { withinBounds } from "../schematic-groups.js";
import { planSchematicLayout, type SchematicLayoutPlan } from "../schematic-layout.js";

function fixture() {
  const profile = new ProfileRegistry().get("archimate4");
  const operations: Operation[] = [{ kind: "setViewType", viewId: "main", viewTypeId: "process" }];
  for (const [id, x, y, width, height] of [
    ["owner", 0, 0, 1400, 950],
    ["first", 680, 600, 120, 70],
    ["second", 240, 260, 120, 70],
  ] as const)
    operations.push(
      { kind: "createEntity", entity: { id, type: "process", label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width, height },
      },
    );
  for (const [id, type, sourceId, targetId] of [
    ["contains-first", "composition", "owner", "first"],
    ["contains-second", "aggregation", "owner", "second"],
    ["flow", "flow", "first", "second"],
  ] as const)
    operations.push({
      kind: "createRelationship",
      relationship: { id, type, sourceId, targetId, properties: {} },
    });
  operations.push(
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "flow",
        relationshipId: "flow",
        sourceOccurrenceId: "first",
        targetOccurrenceId: "second",
        routeMode: "auto",
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { caption: "hidden", connectionRouting: "perpendicular", edgeOverlap: "none" },
    },
    { kind: "cloneView", sourceViewId: "main", viewId: "reference", name: "Reference" },
  );
  return {
    profile,
    document: applyOperations(
      createDocument({ id: "group-layout", name: "Grouped process" }, profile),
      profile,
      operations,
    ),
  };
}

for (const routingStrategy of ["separate", "balanced"] as const)
  for (const algorithm of ["grid", "schematic", "typed"] as const) {
    test(`${algorithm} with ${routingStrategy} routes keeps composition/aggregation groups in the exact saved proposal`, async () => {
      const { document, profile } = fixture(),
        before = structuredClone(document),
        checkpoints: unknown[] = [];
      const options: FiniteLayoutOptions =
        algorithm === "schematic"
          ? layoutActionOptions(document, profile, "main", {
              preset: "flow",
              preserveGroups: true,
              routingStrategy,
              spacing: 72,
            })
          : ({
              algorithm,
              ...(algorithm === "typed" ? { layoutId: "archimate.process-spine" } : {}),
              direction: "right",
              spacing: 72,
              preserveGroups: true,
              routingStrategy,
            } as FiniteLayoutOptions);
      const plan = (await planFiniteLayout(document, profile, "main", options, undefined, {
        checkpoint: (value) => checkpoints.push(value),
      })) as SchematicLayoutPlan;
      assert(plan.nodeCount > 0, plan.warnings.join("\n"));
      assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
      assert.deepEqual(
        checkpoints,
        [],
        "Only a complete group-constrained plan may cross the worker boundary.",
      );
      const preview = previewLayoutDocument(
        document,
        profile,
        projectView(document, profile, "main"),
        plan.operations,
      );
      const saved = applyOperations(document, profile, plan.operations);
      assert.deepEqual(saved.views.main.nodes.owner, before.views.main.nodes.owner);
      const savedView = projectView(saved, profile, "main"),
        previewView = projectView(preview, profile, "main");
      assert.deepEqual(
        { ...savedView, nodeHints: savedView.nodeHints ?? {} },
        { ...previewView, nodeHints: previewView.nodeHints ?? {} },
        "Apply must reproduce the reviewed group geometry.",
      );
      assert.deepEqual(saved.entities, before.entities);
      assert.deepEqual(saved.relationships, before.relationships);
      assert.deepEqual(saved.views.reference, before.views.reference);
      const group = viewGroupFrames(saved, profile, saved.views.main).get("owner")!;
      for (const id of ["first", "second"]) {
        assert(withinBounds(saved.views.main.nodes[id], group.content), id);
        assert.equal(saved.views.main.nodes[id].width, before.views.main.nodes[id].width);
        assert.equal(saved.views.main.nodes[id].height, before.views.main.nodes[id].height);
      }
      assert.equal((saved.views.main.layout as Record<string, unknown>).preserveGroups, undefined);
      if (routingStrategy === "balanced") {
        const audit = (await planFiniteLayout(
          saved,
          profile,
          "main",
          layoutActionOptions(saved, profile, "main", {
            preset: "route",
            routingStrategy: "balanced",
            nodeIds: [],
          }),
        )) as SchematicLayoutPlan;
        assert.deepEqual(audit.operations, []);
        assert.deepEqual(audit.stats.balancedRouting?.before, {
          ...plan.stats.balancedRouting!.after,
          unresolvedRoutes: 0,
        });
        assert.equal(plan.stats.balancedRouting!.after.nodeCollisions, 0);
        assert.equal(plan.stats.balancedRouting!.after.invalidRoutes, 0);
      }
      assert.deepEqual(document, before);
    });
  }

test("position-only typed grouped layout retains its explicit no-routing choice", async () => {
  const { document, profile } = fixture();
  const plan = (await planFiniteLayout(document, profile, "main", {
    algorithm: "typed",
    layoutId: "archimate.process-spine",
    direction: "right",
    spacing: 72,
    preserveGroups: true,
    routeEdges: false,
  })) as SchematicLayoutPlan;
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  assert.equal(plan.stats.routedEdges, 0);
  const saved = applyOperations(document, profile, plan.operations);
  assert.deepEqual(saved.views.main.nodes.owner, document.views.main.nodes.owner);
  assert.deepEqual(
    saved.views.main.edges.flow.routingPoints,
    document.views.main.edges.flow.routingPoints,
    "A position-only request must retain every authored bend.",
  );
});

test("position-only typed placement rejects a new collision with an unchanged saved route", async () => {
  const { document: original, profile } = fixture();
  const document = applyOperations(original, profile, [
    {
      kind: "createEntity",
      entity: { id: "external", type: "process", label: "Outside", properties: {} },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "external", entityId: "external", x: 1500, y: 900, width: 120, height: 70 },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "retained",
        type: "flow",
        sourceId: "second",
        targetId: "external",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "retained",
        relationshipId: "retained",
        sourceOccurrenceId: "second",
        targetOccurrenceId: "external",
        routing: "polyline",
        routeMode: "manual",
        routingPoints: [
          { x: 300, y: 350 },
          { x: 100, y: 350 },
          { x: 100, y: 480 },
          { x: 900, y: 480 },
          { x: 900, y: 935 },
        ],
      },
    },
  ]);
  const before = structuredClone(document);
  const audit = await planSchematicLayout(document, profile, "main", {
    operation: "route-only",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    connectionRouting: "perpendicular",
    edgeOverlap: "none",
    crossingPolicy: "balanced",
    nodeIds: [],
  });
  assert.equal(
    audit.stats.balancedRouting!.before.nodeCollisions,
    0,
    "The original route clears every card.",
  );
  const plan = await planFiniteLayout(document, profile, "main", {
    algorithm: "typed",
    layoutId: "archimate.process-spine",
    direction: "right",
    spacing: 72,
    preserveGroups: true,
    routeEdges: false,
    nodeIds: ["first", "second"],
    preserveManualRoutes: false,
  });
  assert.deepEqual(plan.operations, []);
  assert.equal(plan.nodeCount, 0);
  assert(plan.warnings.some((warning) => warning.includes("retained geometry conflicts")));
  assert.deepEqual(document, before);
});

test("standard grouped layout validates unchanged Direct edges against the newly arranged complete view", async () => {
  const profile = new ProfileRegistry().get("archimate4");
  const operations: Operation[] = [];
  for (const [id, x, y, width, height] of [
    ["g", 0, 0, 1000, 700],
    ["a", 100, 200, 120, 80],
    ["b", 300, 400, 120, 80],
    ["c", 600, 200, 120, 80],
    ["d", 450, 500, 120, 80],
    ["e", 700, 500, 120, 80],
  ] as const) {
    operations.push(
      { kind: "createEntity", entity: { id, type: "process", label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width, height },
      },
    );
    if (id !== "g")
      operations.push({
        kind: "createRelationship",
        relationship: {
          id: `g-${id}`,
          type: "composition",
          sourceId: "g",
          targetId: id,
          properties: {},
        },
      });
  }
  operations.push(
    {
      kind: "createRelationship",
      relationship: { id: "ac", type: "flow", sourceId: "a", targetId: "c", properties: {} },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "ac",
        relationshipId: "ac",
        sourceOccurrenceId: "a",
        targetOccurrenceId: "c",
        routing: "polyline",
        routeMode: "auto",
        routingPoints: [],
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { caption: "hidden", connectionRouting: "direct" },
    },
  );
  const document = applyOperations(
    createDocument({ id: "direct-group", name: "Direct group" }, profile),
    profile,
    operations,
  );
  document.views.main.edges = { ac: document.views.main.edges.ac };
  const plan = await planFiniteLayout(document, profile, "main", {
    algorithm: "grid",
    direction: "right",
    spacing: 24,
    preserveGroups: true,
    preserveManualRoutes: false,
    routingStrategy: "separate",
    connectionRouting: "direct",
  });
  assert.equal(
    plan.nodeCount,
    0,
    "An unchanged implicit line must not pass through a newly moved middle card.",
  );
  assert(plan.warnings.some((warning) => warning.includes("retained geometry conflicts")));
  const saved = plan.operations.length
    ? applyOperations(document, profile, plan.operations)
    : document;
  assert.deepEqual(saved.views.main.nodes, document.views.main.nodes);
});

test("standard grouped manual-route omission matches its explicit false default before placement", async () => {
  const { document, profile } = fixture();
  Object.assign(document.views.main.edges.flow, {
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [],
  });
  const options = {
    algorithm: "grid" as const,
    direction: "right" as const,
    spacing: 72,
    preserveGroups: true,
    routingStrategy: "separate" as const,
  };
  const omitted = await planFiniteLayout(document, profile, "main", options);
  const released = await planFiniteLayout(document, profile, "main", {
    ...options,
    preserveManualRoutes: false,
  });
  assert(omitted.nodeCount > 0, omitted.warnings.join("\n"));
  assert.deepEqual(omitted.operations, released.operations);
  const protectedPlan = await planFiniteLayout(document, profile, "main", {
    ...options,
    preserveManualRoutes: true,
  });
  assert.equal(protectedPlan.nodeCount, 0);
  const saved = protectedPlan.operations.length
    ? applyOperations(document, profile, protectedPlan.operations)
    : document;
  assert.deepEqual(saved.views.main.nodes, document.views.main.nodes);
  assert.deepEqual(saved.views.main.edges.flow, document.views.main.edges.flow);
});

test("group-preserving composition does not route or save generated table, board, matrix or swimlane views", async () => {
  for (const renderer of ["table", "matrix", "kanban", "swimlanes"] as const)
    for (const routingStrategy of ["separate", "balanced"] as const) {
      const { document, profile } = fixture(),
        before = structuredClone(document);
      const generated = {
        ...profile,
        viewTypes: [
          ...(profile.viewTypes ?? []),
          { id: "generated", label: "Generated", renderer },
        ],
      };
      document.views.main.viewTypeId = "generated";
      before.views.main.viewTypeId = "generated";
      const plan = await planFiniteLayout(document, generated, "main", {
        algorithm: "grid",
        direction: "right",
        spacing: 72,
        routingStrategy,
        preserveGroups: true,
      });
      assert.deepEqual(plan.operations, []);
      assert.equal(plan.nodeCount, 0);
      assert.equal(plan.edgeCount, 0);
      assert(plan.warnings.some((warning) => warning.includes("generated from source data")));
      assert.deepEqual(document, before);
    }
});

test("standard group routing reserves BPMN event captions outside their node bodies", async () => {
  const profile = new ProfileRegistry().get("bpmn");
  const operations: Operation[] = [];
  for (const [id, type, x, y, width, height] of [
    ["g", "process", 0, 0, 1000, 600],
    ["a", "task", 100, 259, 80, 48],
    ["b", "task", 800, 259, 80, 48],
    ["event", "intermediate-catch-event", 430, 220, 48, 48],
  ] as const)
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type,
          label: id === "event" ? "Waiting for approval" : id,
          properties: id === "g" ? {} : { processId: "g" },
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width, height },
      },
    );
  operations.push(
    {
      kind: "createRelationship",
      relationship: {
        id: "ab",
        type: "sequence-flow",
        sourceId: "a",
        targetId: "b",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "ab",
        relationshipId: "ab",
        sourceOccurrenceId: "a",
        targetOccurrenceId: "b",
        routing: "orthogonal-rounded",
        routeMode: "auto",
        routingPoints: [],
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: {
        caption: "hidden",
        connectionRouting: "perpendicular",
        minimumNodeEdgeDistance: 4,
      },
    },
  );
  const document = applyOperations(
    createDocument({ id: "bpmn-caption-group", name: "Caption group" }, profile),
    profile,
    operations,
  );
  const plan = await planSchematicLayout(document, profile, "main", {
    operation: "route-only",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    connectionRouting: "perpendicular",
    edgeOverlap: "none",
    minimumNodeEdgeDistance: 4,
  });
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  const saved = plan.operations.length
    ? applyOperations(document, profile, plan.operations)
    : document;
  const audit = await planSchematicLayout(saved, profile, "main", {
    operation: "route-only",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
    connectionRouting: "perpendicular",
    edgeOverlap: "none",
    minimumNodeEdgeDistance: 4,
    crossingPolicy: "balanced",
    nodeIds: [],
  });
  assert.deepEqual(audit.operations, []);
  assert.equal(
    audit.stats.balancedRouting!.before.nodeCollisions,
    0,
    "Standard routing must clear the rendered outside title.",
  );
});
