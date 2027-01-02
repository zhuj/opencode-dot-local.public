import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { routePath, routeSegments } from "../client/routing.js";
import { applyOperations } from "../domain.js";
import { layoutActionOptions } from "../layout-actions.js";
import { planSnapshotLayout } from "../layout-planning.js";
import { portsForView } from "../port-placement.js";
import { projectView } from "../projections.js";
import { planSchematicLayout, type SchematicLayoutOptions } from "../schematic-layout.js";
import type { SchematicRoutedEdge } from "../schematic-sharing.js";
import { renderViewSvg } from "../svg-preview.js";
import { alignedCardsFixture, guardedRoutingFixture } from "./fixtures/balanced-routing.js";

const options: SchematicLayoutOptions = {
  operation: "route-only",
  arrangement: "staggered",
  direction: "down",
  spacing: 72,
  caption: "hidden",
  crossingPolicy: "balanced",
  connectionRouting: "perpendicular",
  edgeOverlap: "none",
};

test("balanced routing repairs aligned fan-out without changing nodes, semantics, settings, or other views", {
  timeout: 60_000,
}, async () => {
  const { document, profile } = alignedCardsFixture(),
    before = structuredClone(document);
  const plan = await planSchematicLayout(document, profile, "main", options);
  assert.equal(Object.keys(document.views.main.nodes).length, 22);
  assert.equal(Object.keys(document.views.main.edges).length, 21);
  assert.equal(plan.nodeCount, 0);
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  assert(plan.edgeCount > 0);
  const stats = plan.stats.balancedRouting;
  assert(stats);
  assert(
    stats.before.overlaps > 0 || stats.before.nodeCollisions > 0,
    "Fixture must begin with a real routing problem.",
  );
  assert.equal(stats.after.overlaps, 0);
  assert.equal(stats.after.nodeCollisions, 0);
  assert.equal(stats.after.captionCollisions, 0);
  assert.equal(stats.after.invalidCrossings, 0);
  assert.equal(stats.after.selfIntersections, 0);
  assert.equal(stats.after.spacingViolations, 0);
  assert.equal(stats.after.unresolvedRoutes, 0);
  assert.equal(stats.after.invalidRoutes, 0);
  for (const operation of plan.operations) {
    assert.equal(operation.kind, "updateViewLayout");
    if (operation.kind !== "updateViewLayout") continue;
    assert.equal(operation.viewId, "main");
    assert.equal(operation.nodes, undefined);
    assert.equal(operation.settings, undefined);
  }
  const saved = applyOperations(document, profile, plan.operations);
  assert.deepEqual(document, before, "Planning is read-only.");
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(saved.views.main.layout, before.views.main.layout);
  assert.deepEqual(saved.views.reference, before.views.reference);
  assert.deepEqual(saved.entities, before.entities);
  assert.deepEqual(saved.relationships, before.relationships);
  const repeated = await planSchematicLayout(document, profile, "main", options);
  assert.deepEqual(repeated.operations, plan.operations, "Same input must produce the same plan.");
  assert.deepEqual(repeated.stats.balancedRouting?.after, stats.after);
});

test("unchanged protected conflicts are reported without claiming a complete repair", async () => {
  const { document, profile } = guardedRoutingFixture();
  let complete = true;
  const plan = await planSchematicLayout(
    document,
    profile,
    "main",
    { ...options, nodeIds: [] },
    undefined,
    {
      routes: (value) => {
        complete = value.complete;
      },
    },
  );
  assert.deepEqual(plan.operations, []);
  assert.equal(
    plan.stats.failedEdges,
    0,
    "No protected or unselected route was submitted to the search.",
  );
  const after = plan.stats.balancedRouting?.after;
  assert(after);
  assert(after.nodeCollisions + after.captionCollisions + after.overlaps > 0);
  assert(
    plan.warnings.some((warning) =>
      warning.includes("Retained visible routes still contain routing conflicts"),
    ),
  );
  assert.equal(complete, false);
});

test("balanced scope protects manual geometry by default and preserves actual captions despite calculation defaults", async () => {
  const { document, profile } = guardedRoutingFixture(),
    before = structuredClone(document);
  const plan = await planSchematicLayout(document, profile, "main", {
    ...options,
    nodeIds: ["memory-00", "memory-02"],
  });
  assert.equal(plan.stats.preservedManualEdges, 1);
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  const saved = applyOperations(document, profile, plan.operations);
  assert.deepEqual(
    saved.views.main.edges["source-link-02"],
    before.views.main.edges["source-link-02"],
  );
  assert.deepEqual(
    saved.views.main.edges["source-link-01"],
    before.views.main.edges["source-link-01"],
  );
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(saved.views.reference, before.views.reference);
  assert.equal(saved.views.main.layout?.caption, "label");
  const svg = renderViewSvg(
    { document: saved, checksum: "test" },
    profile,
    projectView(saved, profile, "main"),
  );
  assert(svg.svg.includes("recalls"));
  assert(svg.svg.includes("source"));
  assert.equal(plan.stats.balancedRouting?.after.captionCollisions, 0);
});

test("balanced preview uses revision/checksum guards and explicit geometry when saved connections are smooth", async () => {
  const { document, profile } = guardedRoutingFixture();
  document.views.main.layout!.connectionRouting = "smooth";
  document.revision = 7;
  const preview = await planSnapshotLayout({ document, checksum: "revision-seven" }, profile, {
    viewId: "main",
    options: {
      preset: "route",
      crossingPolicy: "balanced",
      connectionRouting: "perpendicular",
      edgeOverlap: "none",
      nodeIds: ["memory-00"],
    },
  });
  assert.equal(preview.readOnly, true);
  assert.equal(preview.changeSet.expectedRevision, 7);
  assert.equal(preview.changeSet.expectedChecksum, "revision-seven");
  const saved = applyOperations(document, profile, preview.changeSet.operations);
  assert.equal(saved.views.main.layout?.connectionRouting, "smooth");
  assert.equal(saved.views.main.edges["recall-02"].routing, "orthogonal-rounded");
  assert.deepEqual(
    saved.views.main.edges["source-link-01"],
    document.views.main.edges["source-link-01"],
  );
  assert.deepEqual(
    saved.views.main.edges["source-link-02"],
    document.views.main.edges["source-link-02"],
  );
  assert.deepEqual(saved.views.reference, document.views.reference);
  assert.deepEqual(saved.entities, document.entities);
  assert.deepEqual(saved.relationships, document.relationships);
  assert.deepEqual(
    preview.plan.operations,
    (
      await planSchematicLayout(
        document,
        profile,
        "main",
        layoutActionOptions(document, profile, "main", {
          preset: "route",
          crossingPolicy: "balanced",
          connectionRouting: "perpendicular",
          edgeOverlap: "none",
          nodeIds: ["memory-00"],
        }) as SchematicLayoutOptions,
      )
    ).operations,
  );
});

test("named-port proposals agree with saved SVG paths, including protected smooth geometry", async () => {
  const { document, profile } = guardedRoutingFixture();
  document.entities["memory-00"].ports = [
    { id: "links", label: "Links", direction: "both", side: "right" },
  ];
  for (const relationship of Object.values(document.relationships))
    if (relationship.sourceId === "memory-00") relationship.sourcePortId = "links";
  document.views.main.edges["source-link-02"].routing = "smooth";
  let observed: readonly SchematicRoutedEdge[] = [];
  const plan = await planSchematicLayout(document, profile, "main", options, undefined, {
    routes: (value) => {
      observed = value.routes;
    },
  });
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  const saved = applyOperations(document, profile, plan.operations);
  const svg = renderViewSvg(
    { document: saved, checksum: "saved-ports" },
    profile,
    projectView(saved, profile, "main"),
  );
  assert.equal(observed.length, Object.keys(document.views.main.edges).length);
  for (const route of observed) {
    const path = routePath(routeSegments(route.points, route.edge.occurrence.routing ?? "smooth"));
    assert(
      svg.svg.includes(`d="${path}"`),
      `Saved SVG must render the audited anchors/curves of ${route.edge.occurrence.id}.`,
    );
  }
  assert.deepEqual(
    saved.views.main.edges["source-link-02"],
    document.views.main.edges["source-link-02"],
  );
  assert.deepEqual(
    saved.entities,
    document.entities,
    "Port IDs, definitions, and bindings remain semantic data.",
  );
  assert.deepEqual(
    portsForView(saved, profile, projectView(saved, profile, "main")),
    portsForView(document, profile, projectView(document, profile, "main")),
    "Named port positions and sides, including automatic placement, must stay fixed after saving bends.",
  );
});

test("balanced routing reserves rendered BPMN captions outside node bodies", async () => {
  const fixture = guardedRoutingFixture(),
    document = fixture.document;
  const profile = {
    ...fixture.profile,
    nodeTypes: [
      ...fixture.profile.nodeTypes,
      {
        id: "event",
        localTypeId: "start-event",
        systemId: "bpmn",
        label: "Event",
        shape: "ellipse" as const,
        color: "#596c9e",
      },
    ],
    edgeTypes: fixture.profile.edgeTypes.map((type) => ({
      ...type,
      sources: [...type.sources, "event"],
      targets: [...type.targets, "event"],
    })),
  };
  document.entities["memory-01"] = {
    ...document.entities["memory-01"],
    type: "event",
    label: "External event caption",
  };
  const view = document.views.main;
  view.nodes = Object.fromEntries(
    ["memory-00", "source-00", "memory-01"].map((id) => [id, view.nodes[id]]),
  );
  view.nodes["memory-01"] = { ...view.nodes["memory-01"], x: 550, y: 70, width: 48, height: 48 };
  view.edges = { "source-link-00": view.edges["source-link-00"] };
  const before = structuredClone(document);
  const plan = await planSchematicLayout(document, profile, "main", options);
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  assert(
    (plan.stats.balancedRouting?.before.nodeCollisions ?? 0) > 0,
    "The straight line clears the body but crosses its outside caption.",
  );
  assert.equal(plan.stats.balancedRouting?.after.nodeCollisions, 0);
  assert.equal(plan.stats.balancedRouting?.after.captionCollisions, 0);
  const saved = applyOperations(document, profile, plan.operations);
  assert.deepEqual(saved.views.main.nodes, before.views.main.nodes);
  assert.deepEqual(saved.entities, before.entities);
});
