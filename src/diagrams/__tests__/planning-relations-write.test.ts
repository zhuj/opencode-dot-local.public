import assert from "node:assert/strict";
import test from "node:test";
import {
  planningDependencyWrite,
  planningGateDecisionWrite,
  planningGateInputRemovalWrite,
  planningLinkOperations,
} from "../planning-operations.js";
import { planningFixture } from "./planning-fixtures.js";

test("dependency writes add, retime and remove entries on the dependent source", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("a");
  f.task("b", undefined, {
    planningDependencies: [
      { targetType: "work_item", targetId: "source-a", type: "FS", lagDays: 0 },
    ],
  });
  const created = planningDependencyWrite(f.document, f.profile, {
    dependentEntityId: "b",
    predecessorEntityId: "a",
    dependency: "SS",
    lagDays: 2,
    action: "add",
  });
  assert.deepEqual(created, {
    sourceType: "work_item",
    sourceId: "source-b",
    expectedChecksum: "a".repeat(64),
    dependencies: [
      { targetType: "work_item", targetId: "source-a", type: "FS", lagDays: 0 },
      { targetType: "work_item", targetId: "source-a", type: "SS", lagDays: 2 },
    ],
  });
  const retimed = planningDependencyWrite(f.document, f.profile, {
    dependentEntityId: "b",
    predecessorEntityId: "a",
    dependency: "FS",
    lagDays: 5,
    action: "add",
  });
  assert.deepEqual(retimed.dependencies, [
    { targetType: "work_item", targetId: "source-a", type: "FS", lagDays: 5 },
  ]);
  const removed = planningDependencyWrite(f.document, f.profile, {
    dependentEntityId: "b",
    predecessorEntityId: "a",
    dependency: "FS",
    action: "remove",
  });
  assert.deepEqual(removed.dependencies, []);
});

test("dependency writes reject summaries, self-deps and legacy entities without sources", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("a");
  f.native("scope", "inner-scope");
  assert.throws(() =>
    planningDependencyWrite(f.document, f.profile, {
      dependentEntityId: "inner-scope",
      predecessorEntityId: "a",
      action: "add",
    }),
  );
  assert.throws(() =>
    planningDependencyWrite(f.document, f.profile, {
      dependentEntityId: "a",
      predecessorEntityId: "a",
      action: "add",
    }),
  );
  f.add("legacy", "milestone", "s");
  assert.throws(
    () =>
      planningDependencyWrite(f.document, f.profile, {
        dependentEntityId: "a",
        predecessorEntityId: "legacy",
        action: "add",
      }),
    /filesystem-backed/u,
  );
});

test("diagram link operations no longer create precedes edges", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("a");
  f.task("b");
  assert.throws(() =>
    planningLinkOperations(f.document, f.profile, {
      id: "legacy-precedes",
      kind: "precedes" as never,
      sourceId: "a",
      targetId: "b",
    }),
  );
  const relates = planningLinkOperations(f.document, f.profile, {
    id: "relates-1",
    kind: "relates",
    sourceId: "a",
    targetId: "b",
  });
  assert.equal(relates[0]!.kind, "createRelationship");
});

test("gate decision writes add pending inputs, require evidence and fabricate no pin", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("task");
  f.native("syncpoint", "gate");
  const pending = planningGateDecisionWrite(f.document, f.profile, {
    syncpointEntityId: "gate",
    targetEntityId: "task",
    decision: "pending",
    required: false,
  });
  assert.deepEqual(pending, {
    sourceType: "planning_sync_point",
    sourceId: "source-gate",
    expectedChecksum: "b".repeat(64),
    readinessInputs: [
      { targetType: "work_item", targetId: "source-task", required: false, decision: "pending" },
    ],
  });
  assert.throws(() =>
    planningGateDecisionWrite(f.document, f.profile, {
      syncpointEntityId: "gate",
      targetEntityId: "task",
      decision: "accepted",
      evidence: " ",
    }),
  );
  const accepted = planningGateDecisionWrite(f.document, f.profile, {
    syncpointEntityId: "gate",
    targetEntityId: "task",
    decision: "accepted",
    evidence: "Reviewed",
  });
  assert.equal(accepted.readinessInputs?.[0]?.decision, "accepted");
  assert.equal(accepted.readinessInputs?.[0]?.pinnedTarget, undefined);
  const removed = planningGateInputRemovalWrite(f.document, f.profile, {
    syncpointEntityId: "gate",
    targetEntityId: "task",
  });
  assert.deepEqual(removed.readinessInputs, []);
  assert.equal(removed.expectedChecksum, "b".repeat(64));
});

test("relations writes carry the checksum of the supplied displayed document", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("a");
  f.task("b", { sourceChecksum: "displayed-checksum" });
  const write = planningDependencyWrite(f.document, f.profile, {
    dependentEntityId: "b",
    predecessorEntityId: "a",
    action: "add",
  });
  assert.equal(write.expectedChecksum, "displayed-checksum");
});

test("relations writes reject a source without a displayed checksum", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("a");
  f.task("b", { sourceChecksum: "" });
  assert.throws(
    () =>
      planningDependencyWrite(f.document, f.profile, {
        dependentEntityId: "b",
        predecessorEntityId: "a",
        action: "add",
      }),
    /source checksum/u,
  );
});
