import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import type { ModelDocument, Profile } from "../contracts.js";
import { parseChangeSet, parseDocument } from "../domain.js";
import { defaultLayoutOptions, layoutActionOptions } from "../layout-actions.js";
import {
  enhancedLayeredLayoutOptionsSchema,
  layeredLayoutOptionsSchema,
  layoutActionOptionsSchema,
  layoutPlanInputSchema,
  positionLayoutOptionsSchema,
  schematicOptionsSchema,
  typedLayoutOptionsSchema,
} from "../layout-planning.js";

const profile: Profile = {
  id: "group-options",
  version: "1.0.0",
  label: "Group options",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#446" }],
  edgeTypes: [],
};
const fixture = (): ModelDocument => ({
  id: "group-options",
  name: "Group options",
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

test("all finite API schemas advertise an optional boolean group-preservation request", () => {
  for (const schema of [
    layoutActionOptionsSchema,
    schematicOptionsSchema,
    layeredLayoutOptionsSchema,
    enhancedLayeredLayoutOptionsSchema,
    positionLayoutOptionsSchema,
    typedLayoutOptionsSchema,
  ]) {
    const published = z.toJSONSchema(schema, { io: "input", target: "draft-2020-12" });
    const property = published.properties?.preserveGroups;
    assert(property && typeof property === "object");
    assert.equal(property.type, "boolean");
    assert.equal(published.required?.includes("preserveGroups") ?? false, false);
  }
  for (const selector of selectors) {
    const parse = (options: object) =>
      layoutPlanInputSchema.parse({ viewId: "main", options }).options;
    assert.equal(
      parse(selector).preserveGroups,
      undefined,
      "Omission keeps legacy defaults unchanged.",
    );
    for (const preserveGroups of [false, true]) {
      assert.equal(parse({ ...selector, preserveGroups }).preserveGroups, preserveGroups);
      assert.equal(
        parse({ ...selector, preserveGroups, routingStrategy: "balanced" }).preserveGroups,
        preserveGroups,
      );
    }
    assert.equal(
      layoutPlanInputSchema.safeParse({
        viewId: "main",
        options: { ...selector, preserveGroups: "true" },
      }).success,
      false,
    );
  }
});

test("layout presets carry an explicit group choice and keep the original default when omitted", () => {
  const document = fixture(),
    before = structuredClone(document);
  for (const preset of ["hierarchy", "flow", "route"] as const) {
    assert.equal(
      layoutActionOptions(document, profile, "main", { preset }).preserveGroups,
      undefined,
    );
    for (const preserveGroups of [false, true]) {
      const options = layoutActionOptions(document, profile, "main", {
        preset,
        preserveGroups,
        nodeIds: ["a", "b"],
      });
      assert.equal(options.preserveGroups, preserveGroups);
      assert.deepEqual(options.nodeIds, ["a", "b"]);
      assert.equal(
        layoutActionOptions(document, profile, "main", {
          preset,
          preserveGroups,
          routingStrategy: "balanced",
        }).preserveGroups,
        preserveGroups,
      );
    }
  }
  assert.equal(defaultLayoutOptions(document, profile, "main").preserveGroups, undefined);
  assert.deepEqual(document, before, "Resolving a request cannot persist its protection choice.");
});

test("group preservation is request-only and cannot enter saved view settings", () => {
  const document = fixture();
  assert.throws(
    () =>
      parseDocument({
        ...document,
        views: { main: { ...document.views.main, layout: { preserveGroups: true } } },
      }),
    { code: "invalid_document" },
  );
  assert.throws(
    () =>
      parseChangeSet({
        expectedRevision: 3,
        expectedChecksum: "a".repeat(64),
        operations: [
          { kind: "updateViewLayout", viewId: "main", settings: { preserveGroups: true } },
        ],
      }),
    { code: "invalid_change_set" },
  );
});
