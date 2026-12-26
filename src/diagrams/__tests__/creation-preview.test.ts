import assert from "node:assert/strict";
import test from "node:test";
import { buildEstimationTree, calculateEstimationTree } from "../../subsystems/estimation/model.ts";
import {
  creationFailure,
  creationNodes,
  previewEstimationTree,
} from "../client/creation-preview.js";
import { ApiError } from "../client/request-errors.js";
import type { ModelSnapshot, Operation } from "../contracts.js";
import { layoutEstimationTree } from "../estimation-layout.js";
import { estimationProfile } from "../packs/estimation.js";

test("creation outcomes do not turn transport or publication failures into confirmed rollback", () => {
  const error = (status: number, code: string) =>
    new ApiError("test", [], status, code, { method: "POST", path: "/changes" });
  assert.equal(creationFailure(new TypeError("Failed to fetch"), true), "uncertain");
  assert.equal(creationFailure(error(200, "INVALID_RESPONSE"), true), "uncertain");
  assert.equal(creationFailure(error(503, "UNAVAILABLE"), true), "uncertain");
  assert.equal(creationFailure(error(409, "CONFLICT"), true), "failed");
  assert.equal(creationFailure(error(422, "VALIDATION"), true), "failed");
  assert.equal(
    creationFailure(new Error("Could not flush layout before sending"), false),
    "failed",
  );
});

const base: ModelSnapshot = {
  checksum: "canonical",
  document: {
    schemaVersion: 1,
    id: "model",
    name: "Model",
    revision: 8,
    profile: { id: "estimation", version: estimationProfile.version },
    entities: {
      root: { id: "root", type: "root", label: "Root", properties: {} },
      old: { id: "old", type: "task", label: "Existing", properties: {} },
    },
    relationships: {
      parent: {
        id: "parent",
        type: "parent-of",
        sourceId: "root",
        targetId: "old",
        properties: { order: 0 },
      },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: { root: { id: "root", entityId: "root", x: 0, y: 0, width: 200, height: 80 } },
        edges: {},
      },
    },
  },
};

test("a pending estimate can be drawn in sibling order without mutating confirmed tree, totals, revision or history input", () => {
  const original = structuredClone(base);
  const canonical = buildEstimationTree(base.document, estimationProfile),
    savedTree = structuredClone(canonical);
  const confirmedTotal = calculateEstimationTree(canonical, "model");
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: {
        id: "new",
        type: "estimate",
        label: "Pending",
        properties: { optimistic: 1, mostLikely: 2, pessimistic: 3 },
      },
    },
    { kind: "updateRelationship", relationshipId: "parent", properties: { order: 1 } },
    {
      kind: "createRelationship",
      relationship: {
        id: "new-parent",
        type: "parent-of",
        sourceId: "root",
        targetId: "new",
        properties: { order: 0 },
      },
    },
    {
      kind: "includeObjects",
      viewId: "main",
      entityIds: ["root", "new"],
      relationshipIds: ["new-parent"],
    },
  ];
  const preview = previewEstimationTree(canonical, operations, estimationProfile, false);
  assert.deepEqual(preview.nodes.find((node) => node.id === "root")?.childIds, ["new", "old"]);
  assert.equal(preview.nodes.find((node) => node.id === "new")?.parentId, "root");
  assert(layoutEstimationTree(preview).nodes.some((node) => node.id === "new"));
  assert.deepEqual(base, original);
  assert.deepEqual(canonical, savedTree);
  assert.deepEqual(calculateEstimationTree(canonical, "model"), confirmedTotal);
  assert.deepEqual(
    creationNodes(operations, base, estimationProfile, "main").map((node) => node.entity.id),
    ["new"],
  );
  const outside = previewEstimationTree(
    buildEstimationTree(base.document, estimationProfile, { rootId: "old" }),
    operations,
    estimationProfile,
    true,
  );
  assert(
    !outside.nodes.some((node) => node.id === "new"),
    "A pending node outside the selected scope must not appear under a different parent.",
  );
});

test("General creation previews retain client occurrence IDs and supplied placement, including the all-model view", () => {
  const entity = { id: "client-entity", type: "task", label: "Immediate node", properties: {} };
  const bounds = { x: 310, y: 120, width: 172, height: 62 };
  const normal: Operation[] = [
    { kind: "createEntity", entity },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "client-occurrence", entityId: entity.id, ...bounds },
    },
  ];
  assert.deepEqual(creationNodes(normal, base, estimationProfile, "main"), [
    { entity, occurrenceId: "client-occurrence", bounds },
  ]);
  assert.deepEqual(
    creationNodes(
      [
        { kind: "createEntity", entity },
        { kind: "updateNodeOccurrence", viewId: "@all", occurrenceId: entity.id, bounds },
      ],
      base,
      estimationProfile,
      "@all",
    ),
    [{ entity, occurrenceId: entity.id, bounds }],
  );
});
