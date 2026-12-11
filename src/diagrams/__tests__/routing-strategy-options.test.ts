import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { resolveConnectionPreferences } from "../connection-preferences.js";
import type { ModelDocument, Profile } from "../contracts.js";
import { parseChangeSet, parseDocument } from "../domain.js";
import {
  enhancedLayeredLayoutOptionsSchema,
  layeredLayoutOptionsSchema,
  layoutActionOptionsSchema,
  layoutPlanInputSchema,
  planSnapshotLayout,
  positionLayoutOptionsSchema,
  schematicOptionsSchema,
  typedLayoutOptionsSchema,
} from "../layout-planning.js";
import { normalizeRoutingStrategy, ROUTING_STRATEGIES } from "../layout-routing-strategy.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";

const profile: Profile = {
  id: "strategy-options",
  version: "1.0.0",
  label: "Strategy options",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#446" }],
  edgeTypes: [],
};
const fixture = (): ModelDocument => ({
  id: "strategy-options",
  name: "Strategy options",
  schemaVersion: 1,
  revision: 3,
  profile: { id: profile.id, version: profile.version },
  entities: {
    a: { id: "a", type: "box", label: "A", properties: {} },
    b: { id: "b", type: "box", label: "B", properties: {} },
  },
  relationships: {},
  views: {
    main: {
      id: "main",
      name: "Main",
      nodes: {
        a: { id: "a", entityId: "a", x: 0, y: 0, width: 120, height: 80 },
        b: { id: "b", entityId: "b", x: 400, y: 200, width: 120, height: 80 },
      },
      edges: {},
      layout: { connectionRouting: "smooth", edgeOverlap: "all", caption: "both" },
    },
  },
});

const selectors = [
  {},
  { algorithm: "schematic", operation: "arrange-route" },
  { algorithm: "schematic", operation: "route-only" },
  ...["layered", "layered-enhanced", "radial", "grid", "circle"].map((algorithm) => ({
    algorithm,
  })),
  { algorithm: "typed", layoutId: "example" },
  ...["hierarchy", "flow", "route"].map((preset) => ({ preset })),
];

test("every published finite schema advertises one optional routing strategy with all four choices", () => {
  for (const schema of [
    layoutActionOptionsSchema,
    schematicOptionsSchema,
    layeredLayoutOptionsSchema,
    enhancedLayeredLayoutOptionsSchema,
    positionLayoutOptionsSchema,
    typedLayoutOptionsSchema,
  ]) {
    const published = z.toJSONSchema(schema, { io: "input", target: "draft-2020-12" });
    const strategy = published.properties?.routingStrategy;
    assert(strategy && typeof strategy === "object");
    assert.deepEqual(strategy.enum, [...ROUTING_STRATEGIES]);
    assert.equal(published.required?.includes("routingStrategy") ?? false, false);
  }
  for (const selector of selectors)
    for (const strategy of ROUTING_STRATEGIES) {
      const parsed = layoutPlanInputSchema.parse({
        viewId: "main",
        options: { ...selector, routingStrategy: strategy },
      });
      assert.equal(parsed.options.routingStrategy, strategy);
    }
});

test("manual protection remains omitted through parsing and balanced normalization respects an explicit false", () => {
  for (const selector of selectors) {
    const parsed = layoutPlanInputSchema.parse({
      viewId: "main",
      options: { ...selector, routingStrategy: "balanced" },
    }).options;
    assert.equal(parsed.preserveManualRoutes, undefined, JSON.stringify(selector));
    const normalized = normalizeRoutingStrategy(parsed);
    assert.equal(normalized.preserveManualRoutes, true);
    assert.equal(normalized.connectionRouting, "perpendicular");
    assert.equal(normalized.edgeOverlap, "none");
    const explicit = layoutPlanInputSchema.parse({
      viewId: "main",
      options: { ...selector, routingStrategy: "balanced", preserveManualRoutes: false },
    }).options;
    assert.equal(normalizeRoutingStrategy(explicit).preserveManualRoutes, false);
  }
});

test("every finite branch rejects conflicting strategy options before the worker is invoked", () => {
  for (const selector of selectors) {
    for (const conflicting of [
      { connectionRouting: "smooth" },
      { connectionRouting: "direct" },
      { edgeOverlap: "all" },
      { edgeOverlap: "by-type" },
    ])
      assert.equal(
        layoutPlanInputSchema.safeParse({
          viewId: "main",
          options: { ...selector, routingStrategy: "balanced", ...conflicting },
        }).success,
        false,
      );
    for (const [routingStrategy, edgeOverlap] of [
      ["separate", "all"],
      ["share-by-type", "none"],
      ["share-all", "by-type"],
    ])
      assert.equal(
        layoutPlanInputSchema.safeParse({
          viewId: "main",
          options: { ...selector, routingStrategy, edgeOverlap },
        }).success,
        false,
      );
  }
  for (const algorithm of ["layered", "layered-enhanced", "radial", "grid", "circle"])
    assert.equal(
      layoutPlanInputSchema.safeParse({
        viewId: "main",
        options: { algorithm, routingStrategy: "balanced", resetRoutes: true },
      }).success,
      false,
    );
  assert.equal(
    typedLayoutOptionsSchema.safeParse({
      algorithm: "typed",
      layoutId: "example",
      routingStrategy: "balanced",
      routeEdges: false,
    }).success,
    false,
  );
  assert.equal(
    schematicOptionsSchema.safeParse({
      operation: "route-only",
      routingStrategy: "balanced",
      crossingPolicy: "avoid",
    }).success,
    false,
  );
  assert.equal(
    schematicOptionsSchema.safeParse({
      operation: "arrange-route",
      routingStrategy: "balanced",
      crossingPolicy: "balanced",
    }).success,
    false,
    "The compatibility crossingPolicy remains route-only even when a new strategy is also supplied.",
  );
});

test("an explicit strategy resolves before saved shape and sharing preferences", async () => {
  const document = fixture(),
    before = structuredClone(document),
    saved = document.views.main.layout;
  for (const [routingStrategy, edgeOverlap] of [
    ["separate", "none"],
    ["balanced", "none"],
    ["share-by-type", "by-type"],
    ["share-all", "all"],
  ] as const) {
    const parsed = layoutPlanInputSchema.parse({
      viewId: "main",
      options: { algorithm: "grid", routingStrategy },
    }).options;
    const preferences = resolveConnectionPreferences(saved, normalizeRoutingStrategy(parsed));
    assert.equal(preferences.edgeOverlap, edgeOverlap);
    assert.equal(
      preferences.connectionRouting,
      routingStrategy === "balanced" ? "perpendicular" : "smooth",
    );
  }
  const served = await planSnapshotLayout({ document, checksum: "same-base" }, profile, {
    viewId: "main",
    options: { preset: "route", routingStrategy: "balanced" },
  });
  const balanced = (served.plan as SchematicLayoutPlan).stats?.balancedRouting;
  assert(balanced);
  assert.equal(balanced.after.invalidRoutes, 0);
  assert.equal(served.changeSet.expectedRevision, document.revision);
  assert.equal(served.changeSet.expectedChecksum, "same-base");
  assert.deepEqual(
    document,
    before,
    "Planning must not persist the normalized strategy or its defaults.",
  );
});

test("routing strategy is request-only and cannot enter saved view settings", () => {
  const document = fixture();
  assert.throws(
    () =>
      parseDocument({
        ...document,
        views: {
          main: {
            ...document.views.main,
            layout: { ...document.views.main.layout, routingStrategy: "balanced" },
          },
        },
      }),
    { code: "invalid_document" },
  );
  assert.throws(
    () =>
      parseChangeSet({
        expectedRevision: 3,
        expectedChecksum: "a".repeat(64),
        operations: [
          { kind: "updateViewLayout", viewId: "main", settings: { routingStrategy: "balanced" } },
        ],
      }),
    { code: "invalid_change_set" },
  );
});
