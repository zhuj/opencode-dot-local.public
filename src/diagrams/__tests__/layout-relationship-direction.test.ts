import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CONNECTION_PREFERENCES,
  resolveConnectionPreferences,
} from "../connection-preferences.js";
import {
  LAYOUT_DIRECTIONS,
  type LayoutDirection,
  type ModelDocument,
  type Profile,
  type RelationDirection,
} from "../contracts.js";
import { applyOperations } from "../domain.js";
import { restoreOperations } from "../editing.js";
import {
  type ForceLayoutGraph,
  ForceLayoutSimulation,
  forceLayoutOptions,
} from "../force-layout.js";
import { planViewLayout } from "../layout.js";
import { defaultLayoutOptions, layoutActionOptions } from "../layout-actions.js";
import { layoutPrimary } from "../layout-direction.js";
import { layoutPlanInputSchema, planSnapshotLayout } from "../layout-planning.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";

const profile: Profile = {
  id: "relationship-direction",
  version: "1.0.0",
  label: "Relationship direction",
  description: "",
  constraints: [{ kind: "forest", edgeTypes: ["parent"] }],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#446" }],
  edgeTypes: [{ id: "parent", label: "Parent", sources: ["box"], targets: ["box"] }],
};

function fixture(): ModelDocument {
  const ids = ["a", "b", "c"];
  return {
    id: "relationship-direction",
    name: "Relationship direction",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: "box", label: id, properties: {} }]),
    ),
    relationships: Object.fromEntries(
      ["ab", "bc"].map((id) => [
        id,
        { id, type: "parent", sourceId: id[0], targetId: id[1], properties: {} },
      ]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: Object.fromEntries(
          ids.map((id, index) => [
            id,
            { id, entityId: id, x: index * 300, y: index * 90, width: 120, height: 70 },
          ]),
        ),
        edges: Object.fromEntries(
          ["ab", "bc"].map((id) => [
            id,
            { id, relationshipId: id, sourceOccurrenceId: id[0], targetOccurrenceId: id[1] },
          ]),
        ),
      },
    },
  };
}

function ordered(
  document: ModelDocument,
  direction: LayoutDirection,
  relationDirection: RelationDirection,
  viewId = "main",
): void {
  const view = projectView(document, profile, viewId);
  for (const edge of Object.values(view.edges)) {
    const from =
      view.nodes[
        relationDirection === "forward" ? edge.sourceOccurrenceId : edge.targetOccurrenceId
      ];
    const to =
      view.nodes[
        relationDirection === "forward" ? edge.targetOccurrenceId : edge.sourceOccurrenceId
      ];
    const span = direction === "left" || direction === "right" ? from.width : from.height;
    assert(
      layoutPrimary(from, direction) + span < layoutPrimary(to, direction),
      `${edge.id}: ${relationDirection} order in ${direction}`,
    );
  }
}

for (const algorithm of ["layered", "layered-enhanced"] as const)
  for (const direction of LAYOUT_DIRECTIONS)
    test(`${algorithm} defaults to target-to-source in ${direction}, saves that choice, and remains a no-op on repeat`, () => {
      const document = fixture(),
        original = structuredClone(document),
        options = { algorithm, direction, spacing: 80 };
      const plan = planViewLayout(document, profile, "main", options);
      const saved = applyOperations(document, profile, plan.operations);
      ordered(saved, direction, "reverse");
      assert.deepEqual(
        resolveConnectionPreferences(saved.views.main.layout),
        DEFAULT_CONNECTION_PREFERENCES,
      );
      assert.equal(saved.views.main.layout?.relationDirection, "reverse");
      assert.deepEqual(planViewLayout(saved, profile, "main", options).operations, []);
      assert.deepEqual(document, original);
      assert.deepEqual(saved.entities, original.entities);
      assert.deepEqual(saved.relationships, original.relationships);
    });

test("explicit and saved order take precedence, and chosen roots dominate both orders in saved and All views", () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const document = fixture(),
      preferences = {
        ...DEFAULT_CONNECTION_PREFERENCES,
        relationDirection: "forward" as const,
        connectionRouting: "perpendicular" as const,
        minimumEdgeDistance: 33,
      };
    if (viewId === ALL_VIEW_ID) document.allLayout = { nodes: {}, edges: {}, layout: preferences };
    else document.views.main.layout = preferences;
    const base = {
      algorithm: "layered-enhanced" as const,
      direction: "right" as const,
      spacing: 80,
    };
    const forward = applyOperations(
      document,
      profile,
      planViewLayout(document, profile, viewId, base).operations,
    );
    ordered(forward, "right", "forward", viewId);
    assert.deepEqual(
      resolveConnectionPreferences(projectView(forward, profile, viewId).layout),
      preferences,
    );
    const reverse = applyOperations(
      document,
      profile,
      planViewLayout(document, profile, viewId, { ...base, relationDirection: "reverse" })
        .operations,
    );
    ordered(reverse, "right", "reverse", viewId);
    for (const relationDirection of ["forward", "reverse"] as const) {
      const view = projectView(document, profile, viewId),
        root = Object.values(view.nodes).find((node) => node.entityId === "a")!;
      const rooted = applyOperations(
        document,
        profile,
        planViewLayout(document, profile, viewId, {
          ...base,
          relationDirection,
          rootIds: [root.id],
        }).operations,
      );
      ordered(rooted, "right", "forward", viewId);
      assert.deepEqual(rooted.relationships, document.relationships);
    }
  }
});

test("shared actions inherit view preferences and explicit overrides without mutating edge style overrides", () => {
  const document = fixture(),
    saved = {
      relationDirection: "forward" as const,
      connectionRouting: "perpendicular" as const,
      minimumNodeDistance: 30,
      minimumNodeEdgeDistance: 12,
      minimumEdgeDistance: 36,
      edgeOverlap: "by-type" as const,
    };
  document.views.main.layout = saved;
  document.views.main.edges.ab.routing = "smooth";
  document.views.main.edges.ab.routeMode = "manual";
  const original = structuredClone(document);
  for (const preset of ["hierarchy", "flow", "route"] as const) {
    const inherited = layoutActionOptions(document, profile, "main", { preset });
    assert.deepEqual(resolveConnectionPreferences(undefined, inherited), saved);
    const explicit = layoutActionOptions(document, profile, "main", {
      preset,
      relationDirection: "reverse",
      minimumEdgeDistance: 24,
    });
    assert.equal(explicit.relationDirection, "reverse");
    assert.equal(explicit.minimumEdgeDistance, 24);
    assert.equal(explicit.connectionRouting, "perpendicular");
    assert.equal(explicit.edgeOverlap, "by-type");
  }
  assert.deepEqual(
    resolveConnectionPreferences(undefined, defaultLayoutOptions(document, profile, "main")),
    saved,
  );
  assert.deepEqual(document, original);
});

test("public planning keeps omitted preferences sparse until saved-view resolution", async () => {
  const document = fixture();
  document.views.main.layout = {
    relationDirection: "forward",
    connectionRouting: "direct",
    minimumEdgeDistance: 28,
  };
  for (const options of [
    { algorithm: "layered" },
    { algorithm: "layered-enhanced" },
    { algorithm: "schematic" },
    { algorithm: "typed", layoutId: "archimate.process-spine" },
    { preset: "hierarchy" },
  ]) {
    const parsed = layoutPlanInputSchema.parse({ viewId: "main", options }).options;
    assert.equal(parsed.relationDirection, undefined);
    assert.equal(parsed.connectionRouting, undefined);
    assert.equal(parsed.minimumEdgeDistance, undefined);
    assert.equal(parsed.edgeOverlap, undefined);
    for (const invalid of [
      { relationDirection: "both" },
      { connectionRouting: "curved" },
      { minimumEdgeDistance: 3 },
      { minimumEdgeDistance: 121 },
      { edgeOverlap: "sometimes" },
    ])
      assert.equal(
        layoutPlanInputSchema.safeParse({ viewId: "main", options: { ...options, ...invalid } })
          .success,
        false,
      );
  }
  const plan = await planSnapshotLayout({ document, checksum: "unchanged" }, profile, {
    viewId: "main",
    options: { algorithm: "layered", direction: "right" },
  });
  const saved = applyOperations(document, profile, plan.changeSet.operations);
  ordered(saved, "right", "forward");
  assert.equal(saved.views.main.layout?.minimumEdgeDistance, 28);
  assert.equal(plan.changeSet.expectedChecksum, "unchanged");
});

for (const algorithm of ["layered", "layered-enhanced"] as const)
  test(`${algorithm} route reset restores scoped inheritance, including shape-only overrides, and supports exact Undo/Redo`, () => {
    const document = fixture();
    document.views.main.layout = {
      ...DEFAULT_CONNECTION_PREFERENCES,
      relationDirection: "forward",
    };
    for (const [id, x] of [
      ["outside-a", 1800],
      ["outside-b", 2200],
    ] as const) {
      document.entities[id] = { id, type: "box", label: id, properties: {} };
      document.views.main.nodes[id] = { id, entityId: id, x, y: 1200, width: 120, height: 70 };
    }
    document.relationships.outside = {
      id: "outside",
      type: "parent",
      sourceId: "outside-a",
      targetId: "outside-b",
      properties: {},
    };
    document.views.main.edges.outside = {
      id: "outside",
      relationshipId: "outside",
      sourceOccurrenceId: "outside-a",
      targetOccurrenceId: "outside-b",
      routing: "polyline",
      routeMode: "manual",
      routingPoints: [{ x: 2100, y: 1100 }],
    };
    const options = {
      algorithm,
      direction: "right" as const,
      spacing: 80,
      nodeIds: ["a", "b", "c"],
      resetRoutes: true,
    };
    const positioned = applyOperations(
      document,
      profile,
      planViewLayout(document, profile, "main", options).operations,
    );
    Object.assign(positioned.views.main.edges.ab, {
      routing: "orthogonal-rounded",
      routeMode: "manual",
      routingPoints: [
        { x: 200, y: -60 },
        { x: 300, y: -60 },
      ],
      labelPlacement: { segment: 0, ratio: 0.5, offset: 12 },
    });
    Object.assign(positioned.views.main.edges.bc, {
      routing: "smooth",
      routeMode: "manual",
      routingPoints: [],
    });
    const original = structuredClone(positioned),
      plan = planViewLayout(positioned, profile, "main", options);
    assert.equal(
      plan.nodeCount,
      0,
      "An explicit reset also works when the node arrangement is unchanged.",
    );
    assert.equal(plan.edgeCount, 2);
    const saved = applyOperations(positioned, profile, plan.operations);
    for (const id of ["ab", "bc"]) {
      assert.equal(saved.views.main.edges[id].routing, undefined);
      assert.equal(saved.views.main.edges[id].routeMode, "auto");
      assert.deepEqual(saved.views.main.edges[id].routingPoints, []);
      assert.equal(saved.views.main.edges[id].labelPlacement, undefined);
    }
    assert.deepEqual(saved.views.main.nodes, original.views.main.nodes);
    assert.deepEqual(saved.views.main.edges.outside, original.views.main.edges.outside);
    assert.deepEqual(saved.relationships, original.relationships);
    assert.deepEqual(positioned, original);
    assert.deepEqual(planViewLayout(saved, profile, "main", options).operations, []);
    const undone = applyOperations(saved, profile, restoreOperations(saved, original, profile));
    assert.deepEqual(
      undone.views,
      original.views,
      "Undo restores exact explicit shapes, route protection, bends and labels.",
    );
    const redone = applyOperations(undone, profile, restoreOperations(undone, saved, profile));
    assert.deepEqual(
      redone.views,
      saved.views,
      "Redo returns exactly to inherited View default geometry.",
    );
  });

const graph: ForceLayoutGraph = {
  nodes: ["a", "b", "c"].map((id, index) => ({
    id,
    x: index * 240,
    y: index * 50,
    width: 120,
    height: 70,
  })),
  edges: [
    { sourceId: "a", targetId: "b" },
    { sourceId: "b", targetId: "c" },
  ],
};
function settle(simulation: ForceLayoutSimulation): void {
  for (let attempt = 0; attempt < 500 && !simulation.stats.settled; attempt++) simulation.tick(24);
  assert(
    simulation.stats.settled,
    "The small hierarchy must settle within its normal tick budget.",
  );
}
function liveOrdered(
  simulation: ForceLayoutSimulation,
  direction: LayoutDirection,
  order: RelationDirection,
): void {
  const positions = simulation.positions(),
    horizontal = direction === "left" || direction === "right";
  const coordinate = (id: string) =>
    positions[simulation.ids.indexOf(id) * 2 + (horizontal ? 0 : 1)];
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  for (const edge of graph.edges) {
    const separation =
      (coordinate(edge.targetId) - coordinate(edge.sourceId)) *
      sign *
      (order === "forward" ? 1 : -1);
    assert(separation > 80, `${direction}: ${order} live ranks remain separated`);
  }
}

for (const direction of LAYOUT_DIRECTIONS)
  test(`live hierarchy defaults to target-to-source in ${direction} and can change order without teleporting`, () => {
    const original = structuredClone(graph),
      simulation = new ForceLayoutSimulation(graph, { mode: "hierarchical", direction });
    assert.equal(simulation.options.relationDirection, "reverse");
    settle(simulation);
    liveOrdered(simulation, direction, "reverse");
    const previous = simulation.positions();
    simulation.configure({ relationDirection: "forward" });
    assert.deepEqual(simulation.positions(), previous);
    settle(simulation);
    liveOrdered(simulation, direction, "forward");
    simulation.configure({ relationDirection: "reverse" });
    settle(simulation);
    liveOrdered(simulation, direction, "reverse");
    assert.deepEqual(graph, original);
  });

test("free simulation ignores relationship order and invalid live values retain the previous explicit choice", () => {
  const one = new ForceLayoutSimulation(graph, { relationDirection: "forward" }),
    two = new ForceLayoutSimulation(graph, { relationDirection: "reverse" });
  settle(one);
  settle(two);
  assert.deepEqual(one.positions(), two.positions());
  const saved = forceLayoutOptions({ relationDirection: "forward" });
  assert.equal(forceLayoutOptions({}, saved).relationDirection, "forward");
  assert.equal(
    forceLayoutOptions({ relationDirection: "invalid" as RelationDirection }, saved)
      .relationDirection,
    "forward",
  );
});
