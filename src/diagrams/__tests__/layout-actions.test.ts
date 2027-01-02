import assert from "node:assert/strict";
import test from "node:test";
import { effectiveEdgeRouting, resolveConnectionPreferences } from "../connection-preferences.js";
import { type Bounds, LAYOUT_DIRECTIONS, type ModelDocument, type Profile } from "../contracts.js";
import { applyOperations } from "../domain.js";
import { planFiniteLayout } from "../finite-layout.js";
import { defaultLayoutOptions, layoutActionOptions } from "../layout-actions.js";
import { horizontalLayout, layoutPrimary } from "../layout-direction.js";
import {
  layoutActionOptionsSchema,
  layoutPlanInputSchema,
  planSnapshotLayout,
  schematicOptionsSchema,
} from "../layout-planning.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { inflate, overlaps, SchematicSpatialIndex } from "../schematic-geometry.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import { schematicEdgeRole } from "../schematic-policy.js";
import { reusableSchematicPath } from "../schematic-route-validation.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

const profile: Profile = {
  id: "layout-actions",
  version: "1.0.0",
  label: "Layout actions",
  description: "",
  constraints: [{ kind: "forest", edgeTypes: ["parent"] }],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#446" }],
  edgeTypes: [
    { id: "parent", label: "Parent", sources: ["box"], targets: ["box"] },
    { id: "flow", label: "Flow", sources: ["box"], targets: ["box"] },
  ],
};

function fixture(): ModelDocument {
  const locations = {
    a: [0, 0],
    b: [30, 20],
    c: [180, 35],
    fixed: [1300, 400],
    u: [1600, 0],
    v: [1900, 0],
  };
  const nodes = Object.fromEntries(
    Object.entries(locations).map(([id, [x, y]]) => [
      id,
      { id, entityId: id, x, y, width: 120, height: 70 },
    ]),
  );
  const links = { ab: ["a", "b"], bc: ["b", "c"], uv: ["u", "v"] };
  return {
    id: "layout-actions",
    name: "Layout actions",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      Object.keys(nodes).map((id) => [id, { id, type: "box", label: id, properties: {} }]),
    ),
    relationships: Object.fromEntries(
      Object.entries(links).map(([id, [sourceId, targetId]]) => [
        id,
        { id, type: "parent", sourceId, targetId, properties: {} },
      ]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes,
        edges: Object.fromEntries(
          Object.entries(links).map(([id, [sourceOccurrenceId, targetOccurrenceId]]) => [
            id,
            {
              id,
              relationshipId: id,
              sourceOccurrenceId,
              targetOccurrenceId,
              ...(id === "uv"
                ? {
                    routing: "polyline" as const,
                    routeMode: "manual" as const,
                    routingPoints: [{ x: 1800, y: -120 }],
                  }
                : {}),
            },
          ]),
        ),
        nodeHints: { fixed: { pinned: true } },
      },
    },
  };
}

function assertClearAutomaticRoutes(document: ModelDocument): void {
  const view = projectView(document, profile, "main"),
    ports = portsForView(document, profile, view);
  const nodes: SchematicNode[] = Object.values(view.nodes).map((occurrence) => ({
    occurrence,
    type: profile.nodeTypes[0],
    ports: ports.get(occurrence.id),
    envelope: nodePortLayoutBounds(occurrence, ports.get(occurrence.id)),
    band: { id: "main", order: 0 },
  }));
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const obstacles = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const node of nodes)
    obstacles.add({ ...inflate(node.envelope, 10), id: node.occurrence.id });
  for (const id of ["ab", "bc"]) {
    const occurrence = view.edges[id],
      relationship = document.relationships[id],
      type = profile.edgeTypes.find((item) => item.id === relationship.type)!;
    assert.equal(occurrence.routing, undefined, "Layout must retain the inherited edge shape.");
    const edge: SchematicEdge = {
      occurrence: { ...occurrence, routing: effectiveEdgeRouting(occurrence, view.layout) },
      relationship,
      type,
      role: schematicEdgeRole(profile, type, view.layout?.edgeRoles),
      caption: "",
    };
    assert.equal(occurrence.routeMode, "auto");
    assert(
      reusableSchematicPath(
        edge,
        byId,
        obstacles,
        resolveConnectionPreferences(view.layout).minimumEdgeDistance,
      ),
      `${id} should have an obstacle-free orthogonal route`,
    );
  }
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++)
      assert(
        !overlaps(nodes[a].envelope, nodes[b].envelope),
        `${nodes[a].occurrence.id} overlaps ${nodes[b].occurrence.id}`,
      );
}

test("a new editor view and the default API request use the same arrange-and-route settings", () => {
  const document = fixture(),
    ui = defaultLayoutOptions(document, profile, "main");
  assert.equal(ui.algorithm, "schematic");
  const { algorithm: _algorithm, ...options } = ui;
  assert.deepEqual(options, {
    ...schematicOptionsSchema.parse({}),
    preserveManualRoutes: false,
    ...resolveConnectionPreferences(),
  });
  for (const preset of ["hierarchy", "flow", "route"] as const) {
    const action = {
      preset,
      direction: "left" as const,
      spacing: 84,
      nodeIds: ["a", "b"],
      rootIds: ["a"],
    };
    assert.deepEqual(layoutActionOptionsSchema.parse(action), action);
    assert.deepEqual(
      layoutPlanInputSchema.parse({ viewId: "main", options: action }).options,
      action,
    );
  }
  assert(!layoutActionOptionsSchema.safeParse({ preset: "hierarchy", spacing: 0 }).success);
  assert(!layoutActionOptionsSchema.safeParse({ preset: "hierarchy", algorithm: "grid" }).success);
});

for (const direction of LAYOUT_DIRECTIONS)
  test(`selected roots arrange and route ${direction} without moving protected geometry`, async () => {
    const document = fixture(),
      before = structuredClone(document);
    assert(
      overlaps(document.views.main.nodes.a, document.views.main.nodes.b),
      "Fixture starts with a real readability problem.",
    );
    const options = layoutActionOptions(document, profile, "main", {
      preset: "hierarchy",
      direction,
      rootIds: ["b"],
      respectPins: true,
      preserveManualRoutes: true,
      connectionRouting: "perpendicular",
    });
    assert("rootIds" in options);
    assert.equal(
      options.nodeIds,
      undefined,
      "A selected root does not imply selection-only scope.",
    );
    const plan = (await planFiniteLayout(
      document,
      profile,
      "main",
      options,
    )) as SchematicLayoutPlan;
    assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
    assert(plan.nodeCount > 0, plan.warnings.join("\n"));
    assert(plan.edgeCount > 0);
    const result = applyOperations(document, profile, plan.operations),
      nodes = result.views.main.nodes;
    assert.deepEqual(document, before, "Preview must remain read-only.");
    assert.deepEqual(result.entities, document.entities);
    assert.deepEqual(result.relationships, document.relationships);
    for (const id of ["fixed", "u", "v"])
      assert.deepEqual(nodes[id], document.views.main.nodes[id]);
    assert.deepEqual(result.views.main.edges.uv, document.views.main.edges.uv);
    for (const id of ["a", "c"])
      assert(
        layoutPrimary(nodes.b, direction) +
          (horizontalLayout(direction) ? nodes.b.width : nodes.b.height) <
          layoutPrimary(nodes[id], direction),
        `${id} follows the chosen presentation root`,
      );
    assertClearAutomaticRoutes(result);
    const repeated = await planFiniteLayout(document, profile, "main", options);
    assert.deepEqual(
      repeated.operations,
      plan.operations,
      "Repeated previews should be deterministic.",
    );
  });

test("Flow defaults to target-to-source presentation and preserves relationship meaning", async () => {
  const document = fixture();
  for (const id of ["ab", "bc"]) document.relationships[id].type = "flow";
  const options = layoutActionOptions(document, profile, "main", {
    preset: "flow",
    direction: "right",
    connectionRouting: "perpendicular",
  });
  const plan = await planFiniteLayout(document, profile, "main", options),
    result = applyOperations(document, profile, plan.operations);
  for (const [a, b] of [
    ["a", "b"],
    ["b", "c"],
  ])
    assert(result.views.main.nodes[b].x + 120 < result.views.main.nodes[a].x);
  assert.deepEqual(result.relationships, document.relationships);
  assertClearAutomaticRoutes(result);
});

test("single-node route scope keeps every position and unrelated manual connection unchanged", async () => {
  const document = fixture();
  Object.assign(document.views.main.nodes.b, { x: 350, y: 240 });
  Object.assign(document.views.main.nodes.c, { x: 700, y: 0 });
  const plan = await planFiniteLayout(
    document,
    profile,
    "main",
    layoutActionOptions(document, profile, "main", {
      preset: "route",
      nodeIds: ["b"],
      connectionRouting: "perpendicular",
    }),
  );
  const result = applyOperations(document, profile, plan.operations);
  assert.equal(plan.nodeCount, 0);
  assert.equal(plan.edgeCount, 2);
  assert.deepEqual(result.views.main.nodes, document.views.main.nodes);
  assert.deepEqual(result.views.main.edges.uv, document.views.main.edges.uv);
  assertClearAutomaticRoutes(result);
});

test("shared server planning resolves presets identically and rejects roots outside explicit scope", async () => {
  const document = fixture(),
    before = structuredClone(document),
    action = { preset: "hierarchy" as const, rootIds: ["b"], direction: "down" as const };
  const direct = await planFiniteLayout(
    document,
    profile,
    "main",
    layoutActionOptions(document, profile, "main", action),
  );
  const served = await planSnapshotLayout({ document, checksum: "unchanged" }, profile, {
    viewId: "main",
    options: action,
  });
  assert.equal(served.readOnly, true);
  assert.equal(served.changeSet.expectedChecksum, "unchanged");
  assert.deepEqual(served.changeSet.operations, direct.operations);
  assert.deepEqual(document, before);
  await assert.rejects(
    planFiniteLayout(
      document,
      profile,
      "main",
      layoutActionOptions(document, profile, "main", {
        preset: "hierarchy",
        rootIds: ["b"],
        nodeIds: ["a", "c"],
      }),
    ),
    /roots within the layout scope/,
  );
});

test("explicit classic Layered choices survive reopening without changing the new-view or hierarchy goal defaults", async () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const document = fixture();
    const plan = await planFiniteLayout(document, profile, viewId, {
      algorithm: "layered",
      direction: "left",
      spacing: 88,
      nodeIds: ["a", "b", "c"],
    });
    const saved = applyOperations(document, profile, plan.operations);
    assert.equal(projectView(saved, profile, viewId).layout?.preset, undefined);
    assert.deepEqual(defaultLayoutOptions(saved, profile, viewId), {
      ...resolveConnectionPreferences(),
      algorithm: "layered",
      direction: "left",
      spacing: 88,
      respectPins: false,
      preserveManualRoutes: false,
    });
    assert.equal(
      layoutActionOptions(saved, profile, viewId, { preset: "hierarchy" }).algorithm,
      "schematic",
    );
  }
  const displayOnly = fixture();
  displayOnly.views.main.layout = { representation: "structree" };
  assert.equal(defaultLayoutOptions(displayOnly, profile, "main").algorithm, "schematic");
});
