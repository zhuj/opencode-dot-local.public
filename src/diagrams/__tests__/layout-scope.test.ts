import assert from "node:assert/strict";
import test from "node:test";
import { initialLayoutScope, resolveLayoutScope } from "../client/layout-scope.js";
import type { ModelDocument, Profile } from "../contracts.js";
import { applyOperations } from "../domain.js";
import { planFiniteLayout } from "../finite-layout.js";
import { layoutActionOptions } from "../layout-actions.js";

test("temporary filtering defaults to an explicit visible scope without widening menu all or missing visibility", () => {
  assert.equal(initialLayoutScope(true), "visible");
  assert.equal(initialLayoutScope(true, "all"), "visible");
  assert.equal(initialLayoutScope(true, "selection"), "selection");
  assert.equal(initialLayoutScope(false, "all"), "all");
  const base = {
    scope: "visible" as const,
    viewNodeIds: ["a", "b", "hidden"],
    selectedNodeIds: ["b"],
    minimumNodes: 2 as const,
  };
  assert.deepEqual(resolveLayoutScope({ ...base, visibleNodeIds: ["a", "b", "a", "missing"] }), {
    nodeIds: ["a", "b"],
  });
  assert(
    resolveLayoutScope(base).error,
    "Unknown visible membership cannot silently become a whole-view layout.",
  );
  assert.deepEqual(resolveLayoutScope({ ...base, visibleNodeIds: [] }).nodeIds, []);
  assert(resolveLayoutScope({ ...base, visibleNodeIds: ["a"] }).error);
  assert.deepEqual(resolveLayoutScope({ ...base, minimumNodes: 1, visibleNodeIds: ["a"] }), {
    nodeIds: ["a"],
  });
  assert.deepEqual(
    resolveLayoutScope({ ...base, scope: "all" }),
    {},
    "Only an explicit entire-view choice omits nodeIds.",
  );
});

test("selection and roots retain their scope and insufficient selections never widen to the view", () => {
  const base = {
    viewNodeIds: ["a", "b", "hidden"],
    visibleNodeIds: ["a", "b"],
    selectedNodeIds: ["b"],
    minimumNodes: 2 as const,
  };
  const invalid = resolveLayoutScope({ ...base, scope: "selection" });
  assert(invalid.error);
  assert.deepEqual(invalid.nodeIds, ["b"]);
  assert.deepEqual(resolveLayoutScope({ ...base, scope: "selection", minimumNodes: 1 }), {
    nodeIds: ["b"],
  });
  assert.deepEqual(resolveLayoutScope({ ...base, scope: "visible", rootIds: ["b"] }), {
    nodeIds: ["a", "b"],
  });
  assert(resolveLayoutScope({ ...base, scope: "visible", rootIds: ["hidden"] }).error);
  assert.deepEqual(resolveLayoutScope({ ...base, scope: "all", rootIds: ["hidden"] }), {});
});

test("the real finite planner keeps a filtered-out node fixed while arranging visible roots and routing incident edges", async () => {
  const profile: Profile = {
    id: "scope",
    version: "1.0.0",
    label: "Scope",
    description: "",
    constraints: [{ kind: "forest", edgeTypes: ["parent"] }],
    nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#446" }],
    edgeTypes: [{ id: "parent", label: "Parent", sources: ["box"], targets: ["box"] }],
  };
  const ids = ["a", "b", "hidden"];
  const model: ModelDocument = {
    id: "scope",
    name: "Scope",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: "box", label: id, properties: {} }]),
    ),
    relationships: {
      ab: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
      bh: { id: "bh", type: "parent", sourceId: "b", targetId: "hidden", properties: {} },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          a: { id: "a", entityId: "a", x: 400, y: 200, width: 120, height: 70 },
          b: { id: "b", entityId: "b", x: 0, y: 0, width: 120, height: 70 },
          hidden: { id: "hidden", entityId: "hidden", x: 800, y: 500, width: 120, height: 70 },
        },
        edges: {
          ab: { id: "ab", relationshipId: "ab", sourceOccurrenceId: "a", targetOccurrenceId: "b" },
          bh: {
            id: "bh",
            relationshipId: "bh",
            sourceOccurrenceId: "b",
            targetOccurrenceId: "hidden",
          },
        },
      },
    },
  };
  const before = structuredClone(model);
  const scope = resolveLayoutScope({
    scope: initialLayoutScope(true, "all"),
    viewNodeIds: ids,
    visibleNodeIds: ["a", "b"],
    selectedNodeIds: ["b"],
    rootIds: ["b"],
    minimumNodes: 2,
  });
  assert.equal(scope.error, undefined);
  assert.deepEqual(scope.nodeIds, ["a", "b"]);
  const options = layoutActionOptions(model, profile, "main", {
    preset: "hierarchy",
    direction: "down",
    rootIds: ["b"],
    nodeIds: scope.nodeIds,
  });
  const plan = await planFiniteLayout(model, profile, "main", options),
    result = applyOperations(model, profile, plan.operations);
  assert(plan.nodeCount > 0);
  assert(plan.edgeCount > 0);
  assert.deepEqual(result.views.main.nodes.hidden, before.views.main.nodes.hidden);
  assert(result.views.main.nodes.b.y + 70 < result.views.main.nodes.a.y);
  assert.deepEqual(result.entities, before.entities);
  assert.deepEqual(result.relationships, before.relationships);
  assert.deepEqual(model, before, "Filtered preview stays read-only.");
});
