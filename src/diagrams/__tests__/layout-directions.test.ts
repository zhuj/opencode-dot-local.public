import assert from "node:assert/strict";
import test from "node:test";
import { createLayoutRunner } from "../client/schematic-layout-runner.js";
import { effectiveEdgeRouting, resolveConnectionPreferences } from "../connection-preferences.js";
import {
  type Bounds,
  LAYOUT_DIRECTIONS,
  type LayoutDirection,
  type ModelDocument,
  type Profile,
} from "../contracts.js";
import { applyOperations } from "../domain.js";
import { planViewLayout } from "../layout.js";
import { horizontalLayout, layoutPrimary } from "../layout-direction.js";
import { planSnapshotLayout } from "../layout-planning.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { inflate, overlaps, SchematicSpatialIndex } from "../schematic-geometry.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { reusableSchematicPath } from "../schematic-route-validation.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

const display = { mode: "structree-with-slots" } as const;
// These geometry regressions deliberately exercise the existing forward mode.
const forward = { relationDirection: "forward" } as const;
const orthogonal = { ...forward, connectionRouting: "perpendicular" } as const;

const profile: Profile = {
  id: "directions",
  version: "1.0.0",
  label: "Directions",
  description: "",
  constraints: [{ kind: "forest", edgeTypes: ["parent"] }],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#444" }],
  edgeTypes: [{ id: "parent", label: "Parent", sources: ["box"], targets: ["box"] }],
};

function fixture(): ModelDocument {
  return {
    id: "directions",
    name: "Directions",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ["a", "b", "c"].map((id, index) => [
        id,
        {
          id,
          type: "box",
          label: id,
          properties: {},
          ports: [
            {
              id: "links",
              label: index === 1 ? "Long reference label" : "Links",
              side: "right" as const,
              direction: "both" as const,
            },
          ],
        },
      ]),
    ),
    relationships: Object.fromEntries(
      ["ab", "bc"].map((id) => [
        id,
        {
          id,
          type: "parent",
          sourceId: id[0],
          targetId: id[1],
          sourcePortId: "links",
          targetPortId: "links",
          properties: {},
        },
      ]),
    ),
    allLayout: {
      nodes: {},
      edges: {},
      layout: { representation: "structree", slotDisplay: "expanded" },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        layout: { representation: "structree", slotDisplay: "expanded" },
        nodes: {
          a: { id: "a", entityId: "a", x: 80, y: 120, width: 160, height: 80 },
          b: { id: "b", entityId: "b", x: 800, y: 500, width: 320, height: 160 },
          c: { id: "c", entityId: "c", x: 400, y: 900, width: 100, height: 120 },
        },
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

test("Route only preserves the saved direction and node bounds even when a different direction is supplied", async () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    for (const saved of ["left", "up", undefined] as const) {
      const document = fixture(),
        all = viewId === ALL_VIEW_ID;
      const layout = {
        representation: "structree" as const,
        slotDisplay: "expanded" as const,
        preset: "schematic" as const,
        ...(saved === undefined ? {} : { direction: saved }),
      };
      if (all) document.allLayout = { nodes: {}, edges: {}, layout };
      else document.views.main.layout = layout;
      for (const direction of [undefined, "right"] as const) {
        const preview = await planSnapshotLayout({ document, checksum: "test" }, profile, {
          viewId,
          options: {
            ...orthogonal,
            display,
            operation: "route-only",
            caption: "hidden",
            ...(direction === undefined ? {} : { direction }),
          },
        });
        const routed = applyOperations(document, profile, preview.changeSet.operations);
        assert.deepEqual(
          projectView(routed, profile, viewId).nodes,
          projectView(document, profile, viewId).nodes,
        );
        const settings = all ? routed.allLayout?.layout : routed.views.main.layout;
        assert.equal(
          settings?.direction,
          saved,
          `${viewId}: stored ${saved}, requested ${direction}`,
        );
        assert.equal(settings?.caption, "hidden");
      }
    }
  }
});

function assertFlow(
  document: ModelDocument,
  direction: LayoutDirection,
  reverse = false,
  viewId = "main",
): void {
  const nodes = projectView(document, profile, viewId).nodes;
  for (const id of ["ab", "bc"]) {
    const from = nodes[id[reverse ? 1 : 0]],
      to = nodes[id[reverse ? 0 : 1]];
    const a = nodePortLayoutBounds(from, document.entities[from.entityId].ports),
      b = nodePortLayoutBounds(to, document.entities[to.entityId].ports);
    const size = horizontalLayout(direction) ? a.width : a.height;
    assert(
      layoutPrimary(a, direction) + size < layoutPrimary(b, direction),
      `${id} must flow ${direction}${reverse ? " with reversed hierarchy" : ""}`,
    );
  }
}

function assertRoutes(document: ModelDocument): void {
  const view = document.views.main,
    placed = portsForView(document, profile, view, display);
  const nodes: SchematicNode[] = Object.values(view.nodes).map((occurrence) => ({
    occurrence,
    ports: placed.get(occurrence.id),
    type: profile.nodeTypes[0],
    envelope: nodePortLayoutBounds(occurrence, placed.get(occurrence.id)),
    band: { id: "main", order: 0 },
  }));
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const obstacles = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const node of nodes)
    obstacles.add({ ...inflate(node.envelope, 10), id: node.occurrence.id });
  for (const occurrence of Object.values(view.edges)) {
    assert.equal(occurrence.routing, undefined, "Layout must retain the inherited edge shape.");
    const edge: SchematicEdge = {
      occurrence: { ...occurrence, routing: effectiveEdgeRouting(occurrence, view.layout) },
      relationship: document.relationships[occurrence.relationshipId],
      type: profile.edgeTypes[0],
      role: { role: "hierarchy", direction: "forward" },
      caption: "",
    };
    assert(
      reusableSchematicPath(
        edge,
        byId,
        obstacles,
        resolveConnectionPreferences(view.layout).minimumEdgeDistance,
      ),
      `${occurrence.id} must connect the physical ports with a clear orthogonal route`,
    );
  }
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++)
      assert(!overlaps(nodes[a].envelope, nodes[b].envelope));
}

for (const direction of LAYOUT_DIRECTIONS) {
  test(`Layered ${direction} separates heterogeneous envelopes and preserves graph meaning and repeat geometry`, () => {
    const document = fixture(),
      before = structuredClone(document);
    const options = { ...forward, display, algorithm: "layered" as const, direction, spacing: 72 };
    const plan = planViewLayout(document, profile, "main", options);
    const after = applyOperations(document, profile, plan.operations);
    assertFlow(after, direction);
    assert.equal(after.views.main.layout?.direction, direction);
    assert.deepEqual(after.entities, document.entities);
    assert.deepEqual(after.relationships, document.relationships);
    assert.deepEqual(after.views.main.edges, document.views.main.edges);
    assert.deepEqual(planViewLayout(after, profile, "main", options).operations, []);
    assert.deepEqual(document, before);
  });

  test(`Layered ${direction} keeps relationship reversal separate from visual direction and supports selected roots`, () => {
    const document = fixture();
    const options = {
      ...forward,
      display,
      algorithm: "layered" as const,
      direction,
      spacing: 72,
      relationDirection: "reverse" as const,
    };
    assertFlow(
      applyOperations(
        document,
        profile,
        planViewLayout(document, profile, "main", options).operations,
      ),
      direction,
      true,
    );
    const rooted = planViewLayout(document, profile, "main", {
      ...options,
      relationDirection: "forward",
      rootIds: ["c"],
    });
    assertFlow(applyOperations(document, profile, rooted.operations), direction, true);
  });

  test(`Layered ${direction} persists settings-only plans and All-view settings without changing other preferences`, () => {
    const document = fixture();
    document.views.main.layout = {
      representation: "structree",
      slotDisplay: "expanded",
      preset: "schematic",
      arrangement: "banded",
      caption: "hidden",
      spacing: 96,
      routingSpace: "compact",
    };
    const settings = structuredClone(document.views.main.layout),
      options = { ...forward, display, algorithm: "layered" as const, direction, spacing: 72 };
    const first = applyOperations(
      document,
      profile,
      planViewLayout(document, profile, "main", options).operations,
    );
    first.views.main.layout = { ...settings };
    const preferenceOnly = planViewLayout(first, profile, "main", options);
    assert.equal(preferenceOnly.nodeCount, 0);
    assert.equal(preferenceOnly.edgeCount, 0);
    const appliedSettings = {
      ...settings,
      ...resolveConnectionPreferences(settings, options),
      direction,
      spacing: options.spacing,
    };
    delete appliedSettings.preset;
    assert.deepEqual(preferenceOnly.operations, [
      { kind: "updateViewLayout", viewId: "main", settings: appliedSettings },
    ]);
    const all = applyOperations(
      document,
      profile,
      planViewLayout(document, profile, ALL_VIEW_ID, options).operations,
    );
    assertFlow(all, direction, false, ALL_VIEW_ID);
    assert.equal(all.allLayout?.layout?.direction, direction);
    assert.deepEqual(all.views, document.views);
    assert.deepEqual(planViewLayout(all, profile, ALL_VIEW_ID, options).operations, []);
  });

  for (const arrangement of ["banded", "staggered"] as const)
    test(`Schematic ${arrangement} ${direction} arranges and routes physical ports without semantic reversal`, async () => {
      const document = fixture(),
        before = structuredClone(document);
      const options = {
        ...orthogonal,
        display,
        operation: "arrange-route" as const,
        arrangement,
        direction,
        spacing: 96,
        caption: "hidden" as const,
        preserveManualRoutes: false,
      };
      const plan = await planSchematicLayout(document, profile, "main", options);
      assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
      const after = applyOperations(document, profile, plan.operations);
      assertFlow(after, direction);
      assertRoutes(after);
      assert.equal(after.views.main.layout?.direction, direction);
      assert.deepEqual(after.entities, document.entities);
      assert.deepEqual(after.relationships, document.relationships);
      assert.deepEqual((await planSchematicLayout(after, profile, "main", options)).operations, []);
      assert.deepEqual(document, before);
    });

  test(`Schematic ${direction} preserves pinned and unselected nodes and protected manual routes`, async () => {
    const document = fixture(),
      before = structuredClone(document);
    document.views.main.nodeHints = { a: { pinned: true } };
    const options = {
      ...orthogonal,
      display,
      operation: "arrange-route" as const,
      arrangement: "banded" as const,
      direction,
      spacing: 96,
      caption: "hidden" as const,
      nodeIds: ["a", "b"],
      respectPins: true,
      preserveManualRoutes: true,
    };
    const plan = await planSchematicLayout(document, profile, "main", options);
    const after = applyOperations(document, profile, plan.operations);
    assert.deepEqual(after.views.main.nodes.a, before.views.main.nodes.a);
    assert.deepEqual(after.views.main.nodes.c, before.views.main.nodes.c);
    assert.deepEqual(after.views.main.nodeHints, document.views.main.nodeHints);
    const manual = fixture();
    manual.views.main.edges.ab = {
      ...manual.views.main.edges.ab,
      routeMode: "manual",
      routing: "orthogonal-rounded",
      routingPoints: [
        { x: 600, y: 140 },
        { x: 600, y: 520 },
      ],
    };
    const manualPlan = await planSchematicLayout(manual, profile, "main", {
      ...options,
      nodeIds: undefined,
    });
    const preserved = applyOperations(manual, profile, manualPlan.operations);
    assert.deepEqual(preserved.views.main.nodes.a, manual.views.main.nodes.a);
    assert.deepEqual(preserved.views.main.nodes.b, manual.views.main.nodes.b);
    assert.deepEqual(preserved.views.main.edges.ab, manual.views.main.edges.ab);
    assert.equal(manualPlan.stats.preservedManualEdges, 1);
  });

  test(`the disposable layout worker accepts and returns the exact ${direction} Layered plan`, async () => {
    const document = fixture(),
      options = { ...forward, display, algorithm: "layered" as const, direction, spacing: 72 };
    const runner = createLayoutRunner({
      workerFactory: () =>
        new Worker(new URL("../client/schematic-layout-worker.ts", import.meta.url).href, {
          type: "module",
        }),
      timeoutMs: 10_000,
    });
    try {
      assert.deepEqual(
        await runner.plan(document, profile, "main", options),
        planViewLayout(document, profile, "main", options),
      );
    } finally {
      runner.dispose();
    }
  });
}

test("Layered partial reverse layout leaves unselected placements and saved manual bends intact", () => {
  const document = fixture();
  document.views.main.edges.ab.routingPoints = [
    { x: 600, y: 180 },
    { x: 600, y: 580 },
  ];
  const options = {
    ...forward,
    display,
    algorithm: "layered" as const,
    direction: "left" as const,
    spacing: 72,
    nodeIds: ["a", "b"],
    preserveManualRoutes: true,
  };
  const plan = planViewLayout(document, profile, "main", options),
    after = applyOperations(document, profile, plan.operations);
  assert.deepEqual(after.views.main.nodes.c, document.views.main.nodes.c);
  assert.deepEqual(after.views.main.edges.ab, document.views.main.edges.ab);
  assert(plan.warnings.some((warning) => warning.includes("saved bends")));
  const reset = applyOperations(
    document,
    profile,
    planViewLayout(document, profile, "main", { ...options, resetRoutes: true }).operations,
  );
  assert.deepEqual(reset.views.main.edges.ab.routingPoints, []);
});

test("reverse Schematic layout roles reverse only hierarchy placement, retaining directed source and target IDs", async () => {
  for (const direction of ["left", "up"] as const) {
    const document = fixture();
    const options = {
      ...orthogonal,
      display,
      operation: "arrange-route" as const,
      arrangement: "banded" as const,
      direction,
      spacing: 96,
      caption: "hidden" as const,
      edgeRoles: { parent: { role: "hierarchy" as const, direction: "reverse" as const } },
    };
    const plan = await planSchematicLayout(document, profile, "main", options),
      after = applyOperations(document, profile, plan.operations);
    assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
    assertFlow(after, direction, true);
    assertRoutes(after);
    assert.deepEqual(after.relationships, document.relationships);
  }
});

test("Schematic arranges a converging association chain without reversing its stored endpoints or routes", async () => {
  const document = fixture();
  const associationProfile: Profile = {
    ...profile,
    edgeTypes: [
      ...profile.edgeTypes,
      {
        id: "association",
        label: "Association",
        sources: ["box"],
        targets: ["box"],
        properties: { directed: { type: "boolean", label: "Directed", default: false } },
      },
    ],
  };
  for (const relationship of Object.values(document.relationships))
    relationship.type = "association";
  Object.assign(document.relationships.bc, { sourceId: "c", targetId: "b" });
  Object.assign(document.views.main.edges.bc, { sourceOccurrenceId: "c", targetOccurrenceId: "b" });

  const plan = await planSchematicLayout(document, associationProfile, "main", {
    ...orthogonal,
    display,
    operation: "arrange-route",
    arrangement: "banded",
    direction: "down",
    spacing: 72,
    caption: "hidden",
  });
  const arranged = applyOperations(document, associationProfile, plan.operations);

  assertFlow(arranged, "down");
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  assert.deepEqual(arranged.relationships, document.relationships);
  assert.equal(arranged.views.main.edges.bc.sourceOccurrenceId, "c");
  assert.equal(arranged.views.main.edges.bc.targetOccurrenceId, "b");
  assertRoutes(arranged);
});

for (const type of ["composition", "aggregation"] as const) {
  test(`Schematic keeps the ArchiMate 4 ${type} owner ahead of its part despite an undirected association`, async () => {
    const archimate = new ProfileRegistry().get("archimate4");
    const document: ModelDocument = {
      id: "archimate-association",
      name: "ArchiMate association",
      schemaVersion: 1,
      revision: 0,
      profile: { id: archimate.id, version: archimate.version },
      entities: {
        "z-owner": { id: "z-owner", type: "businessActor", label: "Owner", properties: {} },
        "a-part": { id: "a-part", type: "businessActor", label: "Part", properties: {} },
      },
      relationships: {
        ownership: {
          id: "ownership",
          type,
          sourceId: "z-owner",
          targetId: "a-part",
          properties: {},
        },
        related: {
          id: "related",
          type: "association",
          sourceId: "a-part",
          targetId: "z-owner",
          properties: {},
        },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            "z-owner": {
              id: "z-owner",
              entityId: "z-owner",
              x: 120,
              y: 480,
              width: 160,
              height: 80,
            },
            "a-part": { id: "a-part", entityId: "a-part", x: 120, y: 120, width: 160, height: 80 },
          },
          edges: {
            ownership: {
              id: "ownership",
              relationshipId: "ownership",
              sourceOccurrenceId: "z-owner",
              targetOccurrenceId: "a-part",
            },
            related: {
              id: "related",
              relationshipId: "related",
              sourceOccurrenceId: "a-part",
              targetOccurrenceId: "z-owner",
            },
          },
        },
      },
    };
    const plan = await planSchematicLayout(document, archimate, "main", {
      ...orthogonal,
      operation: "arrange-route",
      arrangement: "banded",
      direction: "down",
      spacing: 72,
      caption: "hidden",
    });
    const arranged = applyOperations(document, archimate, plan.operations);
    const owner = arranged.views.main.nodes["z-owner"],
      part = arranged.views.main.nodes["a-part"];

    assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
    assert.ok(
      owner.y + owner.height < part.y,
      "Ownership must take precedence over the flexible association",
    );
    assert.deepEqual(arranged.relationships, document.relationships);
  });
}
