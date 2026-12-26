import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import type { ModelDocument, Profile } from "../contracts.js";
import { parseChangeSet, parseDocument } from "../domain.js";
import { defaultLayoutOptions, layoutActionOptions } from "../layout-actions.js";
import {
  layoutActionOptionsSchema,
  layoutPlanInputSchema,
  schematicOptionsSchema,
} from "../layout-planning.js";

const profile: Profile = {
  id: "routing-options",
  version: "1.0.0",
  label: "Routing options",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#446" }],
  edgeTypes: [],
};
const fixture = (): ModelDocument => ({
  id: "routing-options",
  name: "Routing options",
  schemaVersion: 1,
  revision: 0,
  profile: { id: profile.id, version: profile.version },
  entities: {},
  relationships: {},
  views: {
    main: {
      id: "main",
      name: "Main",
      nodes: {},
      edges: {},
      layout: { connectionRouting: "perpendicular", edgeOverlap: "none", caption: "both" },
    },
  },
});

test("balanced routing is an optional request-only policy in both published layout schemas", () => {
  for (const [schema, selector] of [
    [layoutActionOptionsSchema, { preset: "route" }],
    [schematicOptionsSchema, { algorithm: "schematic", operation: "route-only" }],
  ] as const) {
    const metadata = { io: "input", target: "draft-2020-12" } as const;
    const published = z.toJSONSchema(schema, metadata),
      policy = published.properties?.crossingPolicy;
    assert(policy && typeof policy === "object");
    assert.deepEqual(policy.enum, ["avoid", "balanced"]);
    assert.equal(published.required?.includes("crossingPolicy") ?? false, false);
    assert.equal("crossingPolicy" in schema.parse(selector), false);
    for (const value of ["avoid", "balanced"]) {
      const request = { ...selector, crossingPolicy: value };
      assert.equal(schema.parse(request).crossingPolicy, value);
      assert.equal(
        "crossingPolicy" in
          layoutPlanInputSchema.parse({ viewId: "main", options: request }).options,
        true,
      );
    }
    assert.equal(
      schema.safeParse({ ...selector, crossingPolicy: "zero-crossings" }).success,
      false,
    );
    assert.equal(
      schema.parse({ ...selector, crossingPolicy: "balanced" }).preserveManualRoutes,
      undefined,
      "Preserve omission until the policy can choose its manual-route protection default.",
    );
    assert.equal(
      schema.parse({ ...selector, crossingPolicy: "balanced", preserveManualRoutes: false })
        .preserveManualRoutes,
      false,
    );
  }
});

test("schemas reject conflicting balanced modes before routing and keep the existing modes valid", () => {
  for (const [schema, selector] of [
    [layoutActionOptionsSchema, { preset: "route" }],
    [schematicOptionsSchema, { operation: "route-only" }],
  ] as const) {
    for (const edgeOverlap of ["all", "by-type"]) {
      assert.equal(schema.safeParse({ ...selector, edgeOverlap }).success, true);
      assert.equal(
        schema.safeParse({ ...selector, crossingPolicy: "balanced", edgeOverlap }).success,
        false,
      );
    }
    for (const connectionRouting of ["smooth", "direct"]) {
      assert.equal(schema.safeParse({ ...selector, connectionRouting }).success, true);
      assert.equal(
        schema.safeParse({ ...selector, crossingPolicy: "balanced", connectionRouting }).success,
        false,
      );
    }
  }
  for (const preset of ["flow", "hierarchy"])
    assert.equal(
      layoutActionOptionsSchema.safeParse({ preset, crossingPolicy: "balanced" }).success,
      false,
    );
  assert.equal(
    schematicOptionsSchema.safeParse({ crossingPolicy: "balanced", operation: "arrange-route" })
      .success,
    false,
  );
  for (const algorithm of ["layered", "layered-enhanced", "grid", "circle", "radial"])
    assert.equal(
      layoutPlanInputSchema.safeParse({
        viewId: "main",
        options: { algorithm, crossingPolicy: "balanced" },
      }).success,
      false,
    );
});

test("route actions propagate balanced policy, preserve selection and protect manual routes by default", () => {
  const document = fixture(),
    before = structuredClone(document);
  const resolved = layoutActionOptions(document, profile, "main", {
    preset: "route",
    crossingPolicy: "balanced",
    nodeIds: ["selected"],
  });
  assert.equal(resolved.algorithm, "schematic");
  assert("operation" in resolved);
  assert.equal(resolved.operation, "route-only");
  assert.equal(resolved.crossingPolicy, "balanced");
  assert.equal(resolved.connectionRouting, "perpendicular");
  assert.equal(resolved.edgeOverlap, "none");
  assert.deepEqual(resolved.nodeIds, ["selected"]);
  assert.equal(resolved.preserveManualRoutes, true);
  assert.equal(resolved.caption, "both");
  assert.deepEqual(document, before);
  assert.equal(
    layoutActionOptions(document, profile, "main", {
      preset: "route",
      crossingPolicy: "balanced",
      preserveManualRoutes: false,
    }).preserveManualRoutes,
    false,
  );
  for (const preset of ["route", "flow", "hierarchy"] as const) {
    const legacy = layoutActionOptions(document, profile, "main", { preset });
    assert.equal("crossingPolicy" in legacy, false);
    assert.equal(legacy.preserveManualRoutes, false);
  }
  assert.equal("crossingPolicy" in defaultLayoutOptions(document, profile, "main"), false);
});

test("action resolution checks effective saved preferences and never applies the policy to other presets", () => {
  const document = fixture();
  for (const preset of ["flow", "hierarchy"] as const)
    assert.throws(
      () => layoutActionOptions(document, profile, "main", { preset, crossingPolicy: "balanced" }),
      /only for the route preset/,
    );
  for (const edgeOverlap of ["all", "by-type"] as const) {
    document.views.main.layout!.edgeOverlap = edgeOverlap;
    assert.throws(
      () =>
        layoutActionOptions(document, profile, "main", {
          preset: "route",
          crossingPolicy: "balanced",
        }),
      /edgeOverlap: none/,
    );
  }
  document.views.main.layout = { connectionRouting: "smooth" };
  assert.throws(
    () =>
      layoutActionOptions(document, profile, "main", {
        preset: "route",
        crossingPolicy: "balanced",
      }),
    /connectionRouting: perpendicular/,
  );
  assert.doesNotThrow(() =>
    layoutActionOptions(document, profile, "main", {
      preset: "route",
      crossingPolicy: "balanced",
      connectionRouting: "perpendicular",
      edgeOverlap: "none",
    }),
  );
});

test("crossing policy is not accepted as a saved layout setting", () => {
  const document = fixture();
  assert.throws(
    () =>
      parseDocument({
        ...document,
        views: {
          main: {
            ...document.views.main,
            layout: { ...document.views.main.layout, crossingPolicy: "balanced" },
          },
        },
      }),
    { code: "invalid_document" },
  );
  assert.throws(
    () =>
      parseChangeSet({
        expectedRevision: 0,
        expectedChecksum: "a".repeat(64),
        operations: [
          { kind: "updateViewLayout", viewId: "main", settings: { crossingPolicy: "balanced" } },
        ],
      }),
    { code: "invalid_change_set" },
  );
});
