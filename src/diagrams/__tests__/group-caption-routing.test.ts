import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { type FiniteLayoutOptions, planFiniteLayout } from "../finite-layout.js";
import { layoutActionOptions } from "../layout-actions.js";
import { ProfileRegistry } from "../profiles.js";
import { viewRelationshipCaption } from "../projections.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";

/** Exact browser case: short owner-to-member paths still need readable type captions. */
function fixture() {
  const profile = new ProfileRegistry().get("archimate4");
  const operations: Operation[] = [];
  for (const [id, label, x, y, width, height] of [
    ["first", "Prepare", 70, 135, 110, 65],
    ["second", "Review", 250, 210, 110, 65],
    ["owner", "Owner process", 20, 20, 410, 320],
    ["external", "External process", 570, 135, 110, 65],
  ] as const)
    operations.push(
      { kind: "createEntity", entity: { id, type: "process", label, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width, height },
      },
    );
  for (const [id, type, sourceId, targetId] of [
    ["owns-first", "composition", "owner", "first"],
    ["owns-second", "aggregation", "owner", "second"],
    ["between", "flow", "first", "second"],
    ["outside", "flow", "owner", "external"],
  ] as const)
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type, sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          routeMode: "auto",
        },
      },
    );
  return {
    profile,
    document: applyOperations(
      createDocument({ id: "process-group-ui", name: "Process group preservation" }, profile),
      profile,
      operations,
    ),
  };
}

for (const routingStrategy of ["separate", "balanced"] as const)
  test(`${routingStrategy} Grid preserves a compact process group and its ownership captions after Apply`, async () => {
    const { document, profile } = fixture(),
      before = structuredClone(document);
    const options: FiniteLayoutOptions = {
      algorithm: "grid",
      direction: "down",
      spacing: 72,
      relationDirection: "reverse",
      connectionRouting: "perpendicular",
      minimumNodeDistance: 24,
      minimumNodeEdgeDistance: 10,
      minimumEdgeDistance: 18,
      edgeOverlap: "none",
      respectPins: false,
      preserveManualRoutes: false,
      preserveGroups: true,
      routingStrategy,
      resetRoutes: false,
      display: { mode: "subsystem" },
    };
    const plan = (await planFiniteLayout(
      document,
      profile,
      "main",
      options,
    )) as SchematicLayoutPlan;
    assert(plan.nodeCount > 0, plan.warnings.join("\n"));
    assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
    assert(
      !plan.warnings.some((warning) => warning.includes("no clear segment fits its caption")),
      plan.warnings.join("\n"),
    );
    const saved = applyOperations(document, profile, plan.operations),
      view = saved.views.main;
    assert.notDeepEqual(
      view.nodes.second,
      before.views.main.nodes.second,
      "The public plan must arrange a child, not fall back to an in-place no-op.",
    );
    assert.deepEqual(view.nodes.owner, before.views.main.nodes.owner);
    assert.deepEqual(view.nodes.external, before.views.main.nodes.external);
    assert.deepEqual(Object.keys(view.nodes).sort(), ["external", "first", "owner", "second"]);
    assert.deepEqual(Object.keys(view.edges).sort(), [
      "between",
      "outside",
      "owns-first",
      "owns-second",
    ]);
    assert.deepEqual(saved.entities, before.entities);
    assert.deepEqual(saved.relationships, before.relationships);
    for (const [id, old] of Object.entries(before.views.main.nodes)) {
      assert.equal(view.nodes[id].width, old.width);
      assert.equal(view.nodes[id].height, old.height);
    }
    for (const [id, old] of Object.entries(before.views.main.edges)) {
      assert.equal(view.edges[id].relationshipId, old.relationshipId);
      assert.equal(view.edges[id].sourceOccurrenceId, old.sourceOccurrenceId);
      assert.equal(view.edges[id].targetOccurrenceId, old.targetOccurrenceId);
    }
    assert.equal(view.layout?.connectionRouting, "perpendicular");
    const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
    assert.deepEqual(
      Object.fromEntries(
        Object.values(saved.relationships).map((edge) => [
          edge.id,
          viewRelationshipCaption(edge, edgeTypes.get(edge.type), profile.id, view.layout?.caption),
        ]),
      ),
      {
        "owns-first": "Composition",
        "owns-second": "Aggregation",
        between: "Flow",
        outside: "Flow",
      },
    );

    // Empty scope reconstructs every saved path/caption without repairing it.
    const audit = (await planFiniteLayout(
      saved,
      profile,
      "main",
      layoutActionOptions(saved, profile, "main", {
        preset: "route",
        routingStrategy: "balanced",
        nodeIds: [],
        display: options.display,
      }),
    )) as SchematicLayoutPlan;
    assert.deepEqual(audit.operations, []);
    const metrics = audit.stats.balancedRouting?.before;
    assert(metrics);
    for (const key of [
      "nodeCollisions",
      "captionCollisions",
      "invalidRoutes",
      "selfIntersections",
    ] as const)
      assert.equal(metrics[key], 0, `${key}: ${JSON.stringify(metrics)}`);
    if (routingStrategy === "balanced") {
      for (const key of [
        "overlaps",
        "invalidCrossings",
        "spacingViolations",
        "unresolvedRoutes",
      ] as const)
        assert.equal(metrics[key], 0, `${key}: ${JSON.stringify(metrics)}`);
      assert.equal(plan.stats.balancedRouting?.beforeStage, "after-layout");
    }
    assert.deepEqual(document, before, "Planning and the independent audit are read-only.");
  });
