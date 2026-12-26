import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { previewLayoutDocument } from "../client/layout-preview.js";
import type { DiagramDisplayOptions, ModelDocument, Operation, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { type FiniteLayoutOptions, planFiniteLayout } from "../finite-layout.js";
import { type LayoutPlan, planViewLayout } from "../layout.js";
import { layoutActionOptions } from "../layout-actions.js";
import { portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import { guardedRoutingFixture } from "./fixtures/balanced-routing.js";

/** A deliberately untidy subset of the shared fixture with room to arrange every card. */
function movableFixture(): { document: ModelDocument; profile: Profile } {
  const fixture = guardedRoutingFixture(),
    view = fixture.document.views.main;
  view.nodes = Object.fromEntries(
    ["memory-00", "memory-01", "source-00"].map((id) => [id, view.nodes[id]]),
  );
  view.edges = Object.fromEntries(
    ["recall-01", "source-link-00"].map((id) => [id, view.edges[id]]),
  );
  Object.assign(view.nodes["memory-00"], { x: 0, y: 0 });
  Object.assign(view.nodes["memory-01"], { x: 70, y: 60 });
  Object.assign(view.nodes["source-00"], { x: 700, y: 260 });
  return fixture;
}

function assertSemantics(before: ModelDocument, saved: ModelDocument): void {
  assert.deepEqual(saved.entities, before.entities);
  assert.deepEqual(saved.relationships, before.relationships);
  assert.deepEqual(
    saved.views.reference,
    before.views.reference,
    "Other views keep their exact geometry and settings.",
  );
  assert.deepEqual(
    Object.keys(saved.views.main.nodes).sort(),
    Object.keys(before.views.main.nodes).sort(),
  );
  assert.deepEqual(
    Object.keys(saved.views.main.edges).sort(),
    Object.keys(before.views.main.edges).sort(),
  );
  assert.deepEqual(saved.views.main.nodeHints, before.views.main.nodeHints);
  for (const [id, node] of Object.entries(before.views.main.nodes)) {
    const actual = saved.views.main.nodes[id];
    assert.equal(actual.entityId, node.entityId);
    assert.equal(actual.width, node.width);
    assert.equal(actual.height, node.height);
  }
  for (const [id, edge] of Object.entries(before.views.main.edges)) {
    const actual = saved.views.main.edges[id];
    assert.equal(actual.relationshipId, edge.relationshipId);
    assert.equal(actual.sourceOccurrenceId, edge.sourceOccurrenceId);
    assert.equal(actual.targetOccurrenceId, edge.targetOccurrenceId);
  }
}

async function assertSavedAudit(
  document: ModelDocument,
  profile: Profile,
  plan: SchematicLayoutPlan,
  viewId = "main",
  display?: DiagramDisplayOptions,
): Promise<ModelDocument> {
  const preview = previewLayoutDocument(
    document,
    profile,
    projectView(document, profile, viewId),
    plan.operations,
  );
  const saved = plan.operations.length
    ? applyOperations(document, profile, plan.operations)
    : document;
  const savedView = projectView(saved, profile, viewId),
    previewView = projectView(preview, profile, viewId);
  assert.deepEqual(savedView.nodes, previewView.nodes);
  assert.deepEqual(
    savedView.edges,
    previewView.edges,
    "Bounds-edit normalization must not create route geometry absent from the reviewed proposal.",
  );
  assert.deepEqual(savedView.layout, previewView.layout);
  const metrics = plan.stats.balancedRouting;
  assert(metrics, "The complete finite plan must contain the balanced postpass report.");
  const audit = (await planFiniteLayout(
    saved,
    profile,
    viewId,
    layoutActionOptions(saved, profile, viewId, {
      preset: "route",
      routingStrategy: "balanced",
      nodeIds: [],
      ...(display ? { display } : {}),
    }),
  )) as SchematicLayoutPlan;
  assert.deepEqual(
    audit.operations,
    [],
    "A measurement with an empty route scope must not repair the saved result.",
  );
  assert.deepEqual(
    audit.stats.balancedRouting?.before,
    { ...metrics.after, unresolvedRoutes: 0 },
    "Reconstructing the saved geometry must reproduce the final routing audit.",
  );
  return saved;
}

function assertClear(plan: SchematicLayoutPlan): void {
  const after = plan.stats.balancedRouting?.after;
  assert(after);
  for (const key of [
    "invalidRoutes",
    "overlaps",
    "nodeCollisions",
    "captionCollisions",
    "invalidCrossings",
    "selfIntersections",
    "spacingViolations",
    "unresolvedRoutes",
  ] as const)
    assert.equal(after[key], 0, `${key}: ${plan.warnings.join("\n")}`);
}

for (const algorithm of ["grid", "layered-enhanced"] as const) {
  test(`${algorithm} combines placement and balanced routing into one audited change`, {
    timeout: 30_000,
  }, async () => {
    const { document, profile } = movableFixture(),
      before = structuredClone(document);
    const options: FiniteLayoutOptions = {
      algorithm,
      direction: "right",
      spacing: 96,
      routingStrategy: "balanced",
    };
    const plan = (await planFiniteLayout(
      document,
      profile,
      "main",
      options,
    )) as SchematicLayoutPlan;
    assert(
      plan.nodeCount > 0,
      `The fixture must exercise actual placement: ${plan.warnings.join("\n")}`,
    );
    assert(plan.edgeCount > 0, "Moved connections must have explicit saved geometry.");
    assert.equal(plan.operations.length, 1, "Placement and routing are saved atomically.");
    assert.equal(plan.operations[0].kind, "updateViewLayout");
    assert.equal(plan.stats.balancedRouting?.beforeStage, "after-layout");
    assertClear(plan);
    const saved = await assertSavedAudit(document, profile, plan);
    assert.notDeepEqual(saved.views.main.nodes, before.views.main.nodes);
    assert.deepEqual(
      document,
      before,
      "Planning and preview must not mutate their source document.",
    );
    assertSemantics(before, saved);
    assert.equal(
      (saved.views.main.layout as Record<string, unknown> | undefined)?.routingStrategy,
      undefined,
    );
    assert.equal(
      (saved.views.main.layout as Record<string, unknown> | undefined)?.crossingPolicy,
      undefined,
    );
  });
}

test("balanced hierarchy and flow presets keep their arrangement operation and manual protection", async () => {
  for (const preset of ["hierarchy", "flow"] as const) {
    const { document, profile } = movableFixture();
    const options = layoutActionOptions(document, profile, "main", {
      preset,
      routingStrategy: "balanced",
      spacing: 96,
    });
    assert.equal(options.algorithm, "schematic");
    assert("operation" in options);
    assert.equal(
      options.operation,
      "arrange-route",
      "Choosing balanced routing must not silently switch to route-only.",
    );
    assert.equal(options.preserveManualRoutes, true);
    const plan = (await planFiniteLayout(
      document,
      profile,
      "main",
      options,
    )) as SchematicLayoutPlan;
    assert(plan.nodeCount > 0, plan.warnings.join("\n"));
    assert.equal(plan.stats.balancedRouting?.beforeStage, "after-layout");
    assertClear(plan);
    await assertSavedAudit(document, profile, plan);
  }
});

test("omitted manual protection is enabled before balanced placement and explicit release remains available", {
  timeout: 30_000,
}, async () => {
  const { document, profile } = guardedRoutingFixture(),
    before = structuredClone(document);
  const protectedId = "source-link-02",
    protectedEdge = before.views.main.edges[protectedId];
  const common = {
    algorithm: "grid" as const,
    direction: "right" as const,
    spacing: 96,
    routingStrategy: "balanced" as const,
  };
  const plan = (await planFiniteLayout(document, profile, "main", common)) as SchematicLayoutPlan;
  const saved = await assertSavedAudit(document, profile, plan);
  for (const id of [protectedEdge.sourceOccurrenceId, protectedEdge.targetOccurrenceId])
    assert.deepEqual(
      saved.views.main.nodes[id],
      before.views.main.nodes[id],
      "A protected route must pin both endpoints before placement.",
    );
  assert.deepEqual(saved.views.main.edges[protectedId], protectedEdge);
  assert.equal(plan.stats.preservedManualEdges, 1);
  assertSemantics(before, saved);
  const released = (await planFiniteLayout(document, profile, "main", {
    ...common,
    preserveManualRoutes: false,
  })) as SchematicLayoutPlan;
  assert.equal(released.stats.preservedManualEdges, 0);
  assert.equal(
    layoutActionOptions(document, profile, "main", {
      preset: "hierarchy",
      routingStrategy: "balanced",
      preserveManualRoutes: false,
    }).preserveManualRoutes,
    false,
    "An explicit opt-out must survive default normalization.",
  );
  assert.deepEqual(document, before);
});

test("the unified balanced strategy keeps route-only geometry and saved view preferences separate", async () => {
  const { document, profile } = guardedRoutingFixture();
  document.views.main.layout!.connectionRouting = "smooth";
  document.views.main.layout!.edgeOverlap = "by-type";
  const before = structuredClone(document);
  const options = layoutActionOptions(document, profile, "main", {
    preset: "route",
    routingStrategy: "balanced",
    nodeIds: ["memory-00"],
  });
  const plan = (await planFiniteLayout(document, profile, "main", options)) as SchematicLayoutPlan;
  assert.equal(plan.nodeCount, 0);
  assert(plan.edgeCount > 0);
  for (const operation of plan.operations) {
    assert.equal(operation.kind, "updateViewLayout");
    if (operation.kind === "updateViewLayout") {
      assert.equal(operation.nodes, undefined);
      assert.equal(operation.settings, undefined);
    }
  }
  const saved = await assertSavedAudit(document, profile, plan);
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(saved.views.main.layout, before.views.main.layout);
  for (const id of ["source-link-01", "source-link-02"])
    assert.deepEqual(saved.views.main.edges[id], before.views.main.edges[id]);
  assert.equal(saved.views.main.edges["recall-02"].routing, "orthogonal-rounded");
  assert.deepEqual(document, before);
  assertSemantics(before, saved);
});

test("an unsafe arrangement falls back instead of letting bounds normalization reroute an unscoped connection", async () => {
  const { document, profile } = guardedRoutingFixture(),
    view = document.views.main;
  view.nodes = Object.fromEntries(
    ["memory-00", "source-00", "memory-01", "memory-02"].map((id) => [id, view.nodes[id]]),
  );
  view.edges = { "source-link-00": view.edges["source-link-00"] };
  Object.assign(view.nodes["memory-01"], { x: 400, y: 500, width: 100 });
  Object.assign(view.nodes["memory-02"], { x: 1500, y: 80, width: 100 });
  // Grid would place these two cards across the fixed horizontal connection,
  // without intersecting either fixed endpoint. The legacy save normalizer
  // would then reroute that unrelated connection unless it is protected.
  const before = structuredClone(document);
  const plan = (await planFiniteLayout(document, profile, "main", {
    algorithm: "grid",
    direction: "right",
    spacing: 72,
    routingStrategy: "balanced",
    nodeIds: ["memory-01", "memory-02"],
  })) as SchematicLayoutPlan;
  assert.equal(
    plan.nodeCount,
    0,
    "An unsafe placement must not be offered as a valid partial arrangement.",
  );
  assert(
    plan.warnings.some(
      (warning) =>
        /arrang|placement/i.test(warning) &&
        /kept|unchanged|original|fallback|route.only/i.test(warning),
    ),
    plan.warnings.join("\n"),
  );
  const saved = await assertSavedAudit(document, profile, plan);
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(
    saved.views.main.edges["source-link-00"],
    before.views.main.edges["source-link-00"],
  );
  assert.deepEqual(
    saved.views.main.layout,
    before.views.main.layout,
    "Rejected placement settings must be discarded with its bounds.",
  );
  assert.deepEqual(document, before);
  assertSemantics(before, saved);
});

test("typed placement publishes no intermediate checkpoint and retains its specialization after balanced routing", {
  timeout: 30_000,
}, async () => {
  const profile = new ProfileRegistry().get("archimate4");
  const operations: Operation[] = [{ kind: "setViewType", viewId: "main", viewTypeId: "process" }];
  for (const [index, id] of ["start", "work", "finish"].entries())
    operations.push(
      {
        kind: "createEntity",
        entity: { id, type: id === "work" ? "process" : "event", label: id, properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          entityId: id,
          x: 100 + index * 60,
          y: 100 + index * 20,
          width: 180,
          height: 100,
        },
      },
    );
  for (const [sourceId, targetId] of [
    ["start", "work"],
    ["work", "finish"],
  ]) {
    const id = `${sourceId}-${targetId}`;
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type: "triggering", sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
        },
      },
    );
  }
  operations.push(
    { kind: "updateViewLayout", viewId: "main", settings: { caption: "hidden" } },
    { kind: "cloneView", sourceViewId: "main", viewId: "reference", name: "Other view" },
  );
  const document = applyOperations(
    createDocument(
      { id: "balanced-typed", name: "Balanced typed layout", profileId: profile.id },
      profile,
    ),
    profile,
    operations,
  );
  const before = structuredClone(document),
    checkpoints: LayoutPlan[] = [];
  const plan = (await planFiniteLayout(
    document,
    profile,
    "main",
    {
      algorithm: "typed",
      layoutId: "archimate.process-spine",
      direction: "right",
      spacing: 96,
      routingStrategy: "balanced",
    },
    undefined,
    {
      checkpoint: (value) => {
        checkpoints.push(value);
      },
    },
  )) as SchematicLayoutPlan;
  assert.equal(
    checkpoints.length,
    0,
    "A placement-only checkpoint must never be offered as a completed balanced layout.",
  );
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  assert.equal(plan.stats.balancedRouting?.beforeStage, "after-layout");
  assertClear(plan);
  const saved = await assertSavedAudit(document, profile, plan);
  assert.equal(saved.views.main.layout?.preset, "typed");
  assert.equal(saved.views.main.layout?.typedLayout?.id, "archimate.process-spine");
  assertSemantics(before, saved);
  assert.deepEqual(document, before);
});

test("balanced Auto layout in All model saves only that projection and reproduces its audited geometry", async () => {
  const { document, profile } = movableFixture(),
    view = document.views.main;
  document.entities = Object.fromEntries(
    Object.keys(view.nodes).map((id) => [id, document.entities[id]]),
  );
  document.relationships = Object.fromEntries(
    Object.keys(view.edges).map((id) => [id, document.relationships[id]]),
  );
  document.views.reference = { ...structuredClone(view), id: "reference", name: "Other view" };
  document.allLayout = {
    nodes: Object.fromEntries(
      Object.entries(view.nodes).map(([id, { x, y, width, height }]) => [
        id,
        { x, y, width, height },
      ]),
    ),
    edges: Object.fromEntries(
      Object.keys(view.edges).map((id) => [id, { routeMode: "auto" as const }]),
    ),
    layout: { ...view.layout },
  };
  const before = structuredClone(document);
  const plan = (await planFiniteLayout(document, profile, ALL_VIEW_ID, {
    algorithm: "grid",
    direction: "right",
    spacing: 96,
    routingStrategy: "balanced",
  })) as SchematicLayoutPlan;
  assert(plan.nodeCount > 0, plan.warnings.join("\n"));
  assert.equal(plan.stats.balancedRouting?.beforeStage, "after-layout");
  assertClear(plan);
  const saved = await assertSavedAudit(document, profile, plan, ALL_VIEW_ID);
  assert.deepEqual(
    saved.views,
    before.views,
    "All model layout must not rewrite any saved named view.",
  );
  assert.deepEqual(saved.entities, before.entities);
  assert.deepEqual(saved.relationships, before.relationships);
  assert.deepEqual(document, before);
});

test("moving a different named port cannot reposition a protected manual attachment on a fixed node", async () => {
  const { document, profile } = guardedRoutingFixture(),
    view = document.views.main;
  view.nodes = Object.fromEntries(
    ["memory-00", "source-00", "memory-01", "memory-02"].map((id) => [id, view.nodes[id]]),
  );
  view.edges = Object.fromEntries(
    ["source-link-00", "recall-01"].map((id) => [id, view.edges[id]]),
  );
  Object.assign(view.nodes["memory-00"], { x: 1000, y: 80 });
  Object.assign(view.nodes["source-00"], { x: 1800, y: 80 });
  Object.assign(view.nodes["memory-01"], { x: 2400, y: 500 });
  Object.assign(view.nodes["memory-02"], { x: 100, y: 500 });
  document.entities["memory-00"].ports = [
    { id: "moving", label: "Moving", direction: "both", side: "right" },
    { id: "protected", label: "Protected", direction: "both", side: "right" },
  ];
  document.relationships["recall-01"].sourcePortId = "moving";
  document.relationships["source-link-00"].sourcePortId = "protected";
  Object.assign(view.edges["source-link-00"], {
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [{ x: 1550, y: 118 }],
  });
  const before = structuredClone(document),
    nodeId = "memory-00",
    display = { mode: "structree-with-slots" as const };
  const tabs = (model: ModelDocument) => {
    const projected = projectView(model, profile, "main");
    return portTabs(
      portsForView(model, profile, projected, display).get(nodeId),
      projected.nodes[nodeId],
    );
  };
  const options = {
    algorithm: "grid" as const,
    direction: "right" as const,
    spacing: 96,
    preserveManualRoutes: true,
    display,
  };
  const placement = planViewLayout(document, profile, "main", options);
  const staged = previewLayoutDocument(
    document,
    profile,
    projectView(document, profile, "main"),
    placement.operations,
  );
  assert.deepEqual(staged.views.main.nodes[nodeId], before.views.main.nodes[nodeId]);
  assert.notDeepEqual(
    tabs(staged).find((port) => port.id === "protected")?.anchor,
    tabs(before).find((port) => port.id === "protected")?.anchor,
    "The other port changes side, shifting the protected port in its compact stack even though its node stays fixed.",
  );
  const plan = (await planFiniteLayout(document, profile, "main", {
    ...options,
    routingStrategy: "balanced",
  })) as SchematicLayoutPlan;
  assert.equal(plan.nodeCount, 0);
  assert(
    plan.warnings.some((warning) => /attachment of a protected/i.test(warning)),
    plan.warnings.join("\n"),
  );
  const saved = await assertSavedAudit(document, profile, plan, "main", display);
  assert.deepEqual(tabs(saved), tabs(before));
  assert.deepEqual(
    saved.views.main.edges["source-link-00"],
    before.views.main.edges["source-link-00"],
  );
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(document, before);
});
