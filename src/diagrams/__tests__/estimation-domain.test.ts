import assert from "node:assert/strict";
import test from "node:test";
import { parse as parseYaml } from "yaml";
import { serializeEstimationExport } from "../../subsystems/estimation/export.ts";
import {
  buildEstimationExport,
  buildEstimationTree,
  calculateEstimation,
  calculateEstimationTree,
  estimationEdgeType,
  estimationNodeType,
} from "../../subsystems/estimation/model.ts";
import { composeModelProfile } from "../composition.js";
import type { ModelDocument, Operation, Profile, Properties } from "../contracts.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import {
  estimationAddNodeOperations,
  estimationCreateOperations,
  estimationLinkOperations,
  estimationReorderOperations,
  estimationReparentOperations,
  estimationSetEstimateOperations,
} from "../estimation-operations.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { checksumDocument } from "../storage.js";

function fixture(primary = "estimation") {
  const registry = new ProfileRegistry();
  const pin = registry.get(primary);
  const profile = composeModelProfile(
    { profile: { id: pin.id, version: pin.version } },
    registry.list(),
  );
  let document = createDocument(
    { id: "estimate-test", name: "Estimate test", profileId: primary },
    profile,
  );
  const apply = (operations: Operation[]) => {
    if (operations.length) document = applyOperations(document, profile, operations);
    return document;
  };
  const add = (
    id: string,
    kind: Parameters<typeof estimationAddNodeOperations>[2]["kind"],
    parentId?: string,
    properties?: Record<string, string | number>,
  ) =>
    apply(
      estimationAddNodeOperations(document, profile, {
        id,
        kind,
        label: id,
        ...(parentId ? { parentId, relationshipId: `parent-${id}` } : {}),
        ...(properties ? { properties } : {}),
        viewId: "tree",
      }),
    );
  apply(
    estimationCreateOperations(document, profile, {
      rootId: "root",
      label: "Project",
      viewId: "tree",
    }),
  );
  return {
    get document() {
      return document;
    },
    profile,
    apply,
    add,
  };
}

test("SP rollups count each estimate once and cross-links, view membership, notes and zero do not alter arithmetic", () => {
  const f = fixture("mindmap");
  f.add("section", "section", "root");
  f.add("work", "task", "section");
  f.add("analysis", "role", "work");
  f.add("coding", "role", "work");
  f.add("a", "estimate", "analysis", { optimistic: 1, mostLikely: 2, pessimistic: 5 });
  f.add("b", "estimate", "coding", { optimistic: 2, mostLikely: 3, pessimistic: 8 });
  f.add("free", "estimate", "work", { optimistic: 0, mostLikely: 0, pessimistic: 0 });
  f.add("note", "note", "a", { kind: "assumption", description: "No extra scope" });
  for (const kind of ["depends-on", "requires", "relates"] as const)
    f.apply(
      estimationLinkOperations(f.document, f.profile, {
        id: kind,
        kind,
        sourceId: "a",
        targetId: "b",
        viewId: "tree",
      }),
    );
  f.apply([
    { kind: "createView", viewId: "subset", name: "Subset" },
    { kind: "includeObjects", viewId: "subset", entityIds: ["a"] },
  ]);
  const result = calculateEstimation(f.document, f.profile, { rootId: "root" });
  assert.equal(result.valid, true);
  assert.equal(result.summary.complete, true);
  assert.equal(result.summary.estimateCount, 3);
  assert.deepEqual(result.summary.total, {
    optimistic: 3,
    mostLikely: 5,
    pessimistic: 13,
    weighted: 6,
  });
  assert.equal(result.rollups.a!.estimateCount, 1, "estimate-attached notes are noncontributing");
  assert.equal(projectView(f.document, f.profile, "@all").nodes.a?.entityId, "a");
  assert.ok(
    Object.values(projectView(f.document, f.profile, "@all").edges).some(
      (edge) => edge.relationshipId === "requires",
    ),
  );
  assert.equal(
    f.document.entities.a!.type,
    "estimation:estimate",
    "composed models retain typed ordinary graph entities",
  );
  assert.equal(estimationNodeType(f.profile, "estimate"), "estimation:estimate");
});

test("blank estimates, unallocated tasks and empty roles keep coverage incomplete without converting missing to zero", () => {
  const f = fixture();
  f.add("task", "task", "root");
  f.add("analysis", "role", "task");
  f.add("coding", "role", "task");
  f.add("done-estimate", "estimate", "coding", { optimistic: 0, mostLikely: 0, pessimistic: 0 });
  f.add("unallocated", "task", "root");
  f.add("unknown", "estimate", "root");
  const calculation = calculateEstimation(f.document, f.profile);
  assert.equal(calculation.summary.complete, false);
  assert.equal(calculation.summary.status, "partial");
  assert.equal(calculation.summary.total, null);
  assert.equal(calculation.summary.unestimatedCount, 1);
  assert.equal(calculation.summary.unallocatedTaskCount, 1);
  assert.equal(calculation.summary.unallocatedRoleCount, 1);
  assert.deepEqual(calculation.unestimatedRoleIds, ["analysis"]);
  assert.deepEqual(calculation.unestimatedTaskIds, ["unallocated"]);
  assert.deepEqual(calculation.summary.knownSubtotal, {
    optimistic: 0,
    mostLikely: 0,
    pessimistic: 0,
    weighted: 0,
  });
  f.apply(estimationSetEstimateOperations(f.document, f.profile, "done-estimate", null));
  assert.equal(calculateEstimation(f.document, f.profile).summary.unestimatedCount, 2);
});

test("depth-capped forest rollups count fallback roots and independent roots only once", () => {
  for (const count of [256, 257, 258]) {
    const f = fixture();
    f.add("independent", "root");
    f.add("independent-estimate", "estimate", "independent", {
      optimistic: 3,
      mostLikely: 3,
      pessimistic: 3,
    });
    const task = estimationNodeType(f.profile, "task"),
      estimate = estimationNodeType(f.profile, "estimate");
    const parent = estimationEdgeType(f.profile, "parent-of");
    assert(task && estimate && parent);
    const operations: Operation[] = [];
    for (let index = 1; index < count; index++) {
      const id = `deep-${index}`;
      const contribution = index === count - 1;
      operations.push(
        {
          kind: "createEntity",
          entity: {
            id,
            type: contribution ? estimate : task,
            label: id,
            properties: contribution ? { optimistic: 2, mostLikely: 2, pessimistic: 2 } : {},
          },
        },
        {
          kind: "createRelationship",
          relationship: {
            id: `parent-${id}`,
            type: parent,
            sourceId: index === 1 ? "root" : `deep-${index - 1}`,
            targetId: id,
            properties: {},
          },
        },
      );
    }
    for (let offset = 0; offset < operations.length; offset += 50)
      f.apply(operations.slice(offset, offset + 50));

    const calculation = calculateEstimation(f.document, f.profile);
    assert.equal(calculation.valid, count === 256, `forest validity at ${count} nodes`);
    assert.equal(
      calculation.diagnostics.some((issue) => issue.code === "estimation_depth_limit"),
      count > 256,
    );
    assert.equal(calculation.summary.estimateCount, 2, `forest count at ${count} nodes`);
    assert.equal(calculation.summary.knownSubtotal?.weighted, 5);
    assert.equal(calculation.summary.total?.weighted ?? null, count === 256 ? 5 : null);
    const scoped = calculateEstimation(f.document, f.profile, { rootId: "root" });
    assert.equal(scoped.summary.estimateCount, count === 258 ? 0 : 1);
    assert.equal(scoped.summary.knownSubtotal?.weighted, count === 258 ? 0 : 2);
    const exported = buildEstimationExport(
      { document: f.document, checksum: checksumDocument(f.document) },
      f.profile,
    );
    assert.deepEqual(exported.calculation.summary, calculation.summary);
  }
});

test("reusing a semantic tree preserves scoped calculations and diagnostics without changing the projection", () => {
  const f = fixture("mindmap");
  f.add("task", "task", "root");
  f.add("role", "role", "task");
  f.add("estimate", "estimate", "role", { optimistic: 1, mostLikely: 2, pessimistic: 3 });
  f.add("unallocated", "task", "root");
  f.add("note", "note", "estimate");
  for (const scope of [{}, { rootId: "task" }, { rootId: "missing" }]) {
    const tree = buildEstimationTree(f.document, f.profile, scope);
    const original = structuredClone(tree);
    const reused = calculateEstimationTree(tree, scope.rootId ?? f.document.id);
    assert.deepEqual(reused, calculateEstimation(f.document, f.profile, scope));
    assert.deepEqual(tree, original, "Calculation cannot alter a cached tree projection.");
    reused.roots.push("caller-local-root");
    assert.deepEqual(
      tree.roots,
      original.roots,
      "Calculated root lists are safe to consume independently.",
    );
  }
  const tree = buildEstimationTree(f.document, f.profile, { rootId: "task" });
  const original = calculateEstimationTree(tree, "task");
  f.apply(
    estimationSetEstimateOperations(f.document, f.profile, "estimate", {
      optimistic: 3,
      mostLikely: 5,
      pessimistic: 8,
    }),
  );
  assert.deepEqual(
    calculateEstimationTree(tree, "task"),
    original,
    "A projection is tied to the snapshot that produced it.",
  );
  assert.notDeepEqual(
    calculateEstimation(f.document, f.profile, { rootId: "task" }).summary.total,
    original.summary.total,
  );
});

test("zero-estimate notes and whole-subtree moves preserve coverage; detaching the estimate exposes the abandoned work", () => {
  const f = fixture();
  f.add("source", "section", "root");
  f.add("destination", "section", "root");
  f.add("task", "task", "source");
  f.add("coding", "role", "task");
  f.add("zero", "estimate", "coding", { optimistic: 0, mostLikely: 0, pessimistic: 0 });
  const original = calculateEstimation(f.document, f.profile);
  assert.equal(original.summary.complete, true);
  assert.equal(original.summary.estimateCount, 1);
  assert.deepEqual(original.summary.total, {
    optimistic: 0,
    mostLikely: 0,
    pessimistic: 0,
    weighted: 0,
  });

  f.add("explanation", "note", "zero", { kind: "assumption", description: "Zero is intentional" });
  const withNote = calculateEstimation(f.document, f.profile);
  assert.deepEqual(
    withNote.summary,
    original.summary,
    "A note on an estimate does not create unestimated work.",
  );
  assert.deepEqual(withNote.unestimatedTaskIds, []);
  assert.deepEqual(withNote.unestimatedRoleIds, []);

  f.apply(
    estimationReparentOperations(f.document, f.profile, {
      nodeId: "task",
      parentId: "destination",
      viewId: "tree",
    }),
  );
  const moved = calculateEstimation(f.document, f.profile);
  assert.deepEqual(
    moved.summary,
    original.summary,
    "Moving the whole task keeps its estimate and note attached.",
  );
  assert.equal(f.document.relationships["parent-zero"]!.sourceId, "coding");
  assert.equal(f.document.relationships["parent-explanation"]!.sourceId, "zero");

  f.apply(
    estimationReparentOperations(f.document, f.profile, {
      nodeId: "zero",
      parentId: "root",
      viewId: "tree",
    }),
  );
  const detached = calculateEstimation(f.document, f.profile);
  assert.equal(detached.summary.estimatedCount, 1);
  assert.equal(detached.summary.estimateCount, 1);
  assert.equal(detached.summary.unestimatedCount, 0);
  assert.equal(detached.summary.unallocatedTaskCount, 1);
  assert.equal(detached.summary.unallocatedRoleCount, 1);
  assert.deepEqual(detached.unestimatedTaskIds, ["task"]);
  assert.deepEqual(detached.unestimatedRoleIds, ["coding"]);
  assert.equal(
    detached.summary.complete,
    false,
    "The estimate still exists, but its original task and role are no longer covered.",
  );
});

test("generic graph mutations reject partial, negative, unordered and nonfinite estimates atomically", () => {
  const f = fixture();
  f.add("estimate", "estimate", "root");
  const invalidTriples: Properties[] = [
    { optimistic: 1 },
    { optimistic: -1, mostLikely: 1, pessimistic: 2 },
    { optimistic: 4, mostLikely: 2, pessimistic: 3 },
    { optimistic: 1, mostLikely: Infinity, pessimistic: Infinity },
    { optimistic: "1", mostLikely: 2, pessimistic: 3 },
  ];
  for (const properties of invalidTriples) {
    const before = structuredClone(f.document);
    assert.throws(() =>
      applyOperations(f.document, f.profile, [
        { kind: "updateEntity", entityId: "root", label: "must not commit" },
        { kind: "updateEntity", entityId: "estimate", properties },
      ]),
    );
    assert.deepEqual(f.document, before);
  }
  assert.throws(() =>
    f.apply([
      { kind: "updateRelationship", relationshipId: "parent-estimate", properties: { order: 0.5 } },
    ]),
  );
});

test("parentage guards prevent duplicate ownership and cycles while reparenting preserves identities and order", () => {
  const f = fixture();
  f.add("one", "section", "root");
  f.add("two", "section", "root");
  f.add("task", "task", "one");
  f.add("estimate", "estimate", "task", { optimistic: 2, mostLikely: 3, pessimistic: 5 });
  assert.throws(() =>
    estimationReparentOperations(f.document, f.profile, { nodeId: "one", parentId: "task" }),
  );
  assert.throws(() =>
    f.apply([
      {
        kind: "createRelationship",
        relationship: {
          id: "duplicate",
          type: estimationEdgeType(f.profile, "parent-of")!,
          sourceId: "two",
          targetId: "task",
          properties: {},
        },
      },
    ]),
  );
  f.apply(
    estimationReparentOperations(f.document, f.profile, {
      nodeId: "task",
      parentId: "two",
      viewId: "tree",
    }),
  );
  assert.equal(f.document.relationships["parent-task"]!.sourceId, "two");
  assert.equal(f.document.entities.estimate!.properties.mostLikely, 3);
  f.apply(
    estimationReorderOperations(f.document, f.profile, {
      parentId: "root",
      childIds: ["two", "one"],
    }),
  );
  assert.deepEqual(
    buildEstimationTree(f.document, f.profile).nodes.find((node) => node.id === "root")!.childIds,
    ["two", "one"],
  );
  assert.throws(() =>
    estimationReorderOperations(f.document, f.profile, { parentId: "root", childIds: ["two"] }),
  );
  f.add("new", "section", "root");
  f.apply(
    estimationAddNodeOperations(f.document, f.profile, {
      id: "middle",
      kind: "section",
      label: "Middle",
      parentId: "root",
      relationshipId: "parent-middle",
      afterId: "two",
      viewId: "tree",
    }),
  );
  assert.deepEqual(
    buildEstimationTree(f.document, f.profile).nodes.find((node) => node.id === "root")!.childIds,
    ["two", "middle", "one", "new"],
  );
  f.apply([
    { kind: "updateRelationship", relationshipId: "parent-two", unsetProperties: ["order"] },
    { kind: "updateRelationship", relationshipId: "parent-one", properties: { order: 0 } },
    { kind: "updateRelationship", relationshipId: "parent-new", properties: { order: 0 } },
    { kind: "updateRelationship", relationshipId: "parent-middle", properties: { order: 0 } },
  ]);
  f.apply(
    estimationAddNodeOperations(f.document, f.profile, {
      id: "inserted",
      kind: "note",
      label: "Inserted",
      parentId: "root",
      relationshipId: "parent-inserted",
      beforeId: "one",
      viewId: "tree",
    }),
  );
  assert.deepEqual(
    buildEstimationTree(f.document, f.profile).nodes.find((node) => node.id === "root")!.childIds,
    ["middle", "new", "inserted", "one", "two"],
    "Insertion uses stable node-ID ordering for absent and tied ranks.",
  );
});

test("JSON/YAML exports preserve graph identity, numeric contribution rows and scoped boundary context", () => {
  const f = fixture();
  f.add("section", "section", "root");
  f.add("work", "task", "section");
  f.add("analysis", "role", "work");
  f.add("estimate", "estimate", "analysis", { optimistic: 1.5, mostLikely: 3, pessimistic: 5.5 });
  f.apply([
    {
      kind: "createEntity",
      entity: { id: "external", type: "mindmap:topic", label: "External task", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "external-link",
        type: "universal:relates",
        sourceId: "estimate",
        targetId: "external",
        properties: {},
      },
    },
  ]);
  const snapshot = { document: f.document, checksum: checksumDocument(f.document) };
  const exported = buildEstimationExport(snapshot, f.profile, { rootId: "work" });
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.model.checksum, snapshot.checksum);
  assert.ok(exported.boundaryEdgeIds.includes("parent-work"));
  assert.deepEqual(
    new Set(exported.externalNodes.map((node) => node.id)),
    new Set(["section", "external"]),
  );
  assert.ok(exported.edges.some((edge) => edge.id === "external-link"));
  const row = exported.rows.find((row) => row.id === "estimate")!;
  assert.equal(row.isContribution, true);
  assert.equal(row.optimistic, 1.5);
  assert.equal(row.role, "analysis");
  assert.equal(row.task, "work");
  assert.equal(exported.rows.find((row) => row.id === "work")!.optimistic, null);
  assert.deepEqual(
    JSON.parse(serializeEstimationExport(exported, "json")),
    parseYaml(serializeEstimationExport(exported, "yaml")),
  );
  assert.equal(checksumDocument(f.document), snapshot.checksum);
});

test("invalid cyclic source data and overflowing totals cannot masquerade as complete estimates", () => {
  const f = fixture();
  f.add("a", "estimate", "root", { optimistic: 1e308, mostLikely: 1e308, pessimistic: 1e308 });
  f.add("b", "estimate", "root", { optimistic: 1e308, mostLikely: 1e308, pessimistic: 1e308 });
  const overflow = calculateEstimation(f.document, f.profile);
  assert.equal(overflow.valid, false);
  assert.equal(overflow.summary.status, "invalid");
  assert.equal(overflow.summary.knownSubtotal, null);
  assert.equal(overflow.summary.total, null);
  assert.ok(overflow.diagnostics.some((issue) => issue.code === "estimation_total_overflow"));
  const exported = buildEstimationExport(
    { document: f.document, checksum: checksumDocument(f.document) },
    f.profile,
  );
  assert.deepEqual(
    JSON.parse(serializeEstimationExport(exported, "json")),
    parseYaml(serializeEstimationExport(exported, "yaml")),
  );
  const invalid: ModelDocument = structuredClone(f.document);
  invalid.entities.a!.type = "task";
  invalid.entities.a!.properties = {};
  invalid.entities.b!.type = "task";
  invalid.entities.b!.properties = {};
  invalid.relationships = {
    ab: { id: "ab", type: "parent-of", sourceId: "a", targetId: "b", properties: {} },
    ba: { id: "ba", type: "parent-of", sourceId: "b", targetId: "a", properties: {} },
  };
  assert.equal(calculateEstimation(invalid, f.profile).valid, false);
  assert.equal(calculateEstimation(invalid, f.profile).summary.total, null);
  assert.ok(validateDocument(invalid, f.profile).some((issue) => issue.code === "cycle"));
});

test("estimation rules are origin-aware and do not reinterpret another notation's estimate type", () => {
  const profile: Profile = {
    id: "other",
    version: "1.0.0",
    label: "Other",
    description: "Other",
    nodeTypes: [
      { id: "estimate", label: "Other estimate", shape: "rect", color: "#000000", properties: {} },
    ],
    edgeTypes: [],
    constraints: [],
  };
  const document = createDocument({ id: "other", name: "Other" }, profile);
  const next = applyOperations(document, profile, [
    {
      kind: "createEntity",
      entity: { id: "opaque", type: "estimate", label: "Opaque", properties: {} },
    },
  ]);
  assert.equal(buildEstimationTree(next, profile).nodes.length, 0);
  assert.equal(calculateEstimation(next, profile).summary.status, "empty");
});
