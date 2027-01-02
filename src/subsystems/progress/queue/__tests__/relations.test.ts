import { expect, test } from "bun:test";
import type { Dependency } from "../../schemas.ts";
import type { TaskWorkItem } from "../checklists.ts";
import { withOutgoingTaskTargets } from "../relations.ts";

const stamp = new Date("2026-11-17T12:00:00.000Z");

function item(dependencies: readonly Dependency[]): TaskWorkItem {
  return {
    id: "owner",
    name: "owner",
    title: "Owner",
    description: "Owner task",
    createdAt: stamp,
    updatedAt: stamp,
    retiredAt: null,
    tags: {},
    metadata: {},
    outcome: "Deliver the requested outcome",
    acceptance: [],
    status: "planned",
    nextAction: "Inspect the next requirement",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: { parent: null, dependencies: [...dependencies] },
    task: {
      version: 1,
      queueId: "queue",
      kind: "task",
      deadline: null,
      scheduledAt: null,
      startedAt: null,
      completedAt: null,
      stages: [],
      requiresToFinish: [],
      relatesTo: [],
    },
  };
}

const laggedPlus: Dependency = {
  targetType: "work_item",
  targetId: "blocker-a",
  type: "FS",
  lagDays: 5,
};
const laggedMinus: Dependency = {
  targetType: "work_item",
  targetId: "blocker-b",
  type: "FS",
  lagDays: -2,
};
const startToStart: Dependency = {
  targetType: "work_item",
  targetId: "blocker-a",
  type: "SS",
  lagDays: 9,
};
const milestoneBlocker: Dependency = {
  targetType: "planning_milestone",
  targetId: "milestone-a",
  type: "FS",
  lagDays: 3,
};

test("adding a blocker preserves existing FS lags and non-work-item/non-FS entries", () => {
  const updated = withOutgoingTaskTargets(
    item([laggedPlus, startToStart, laggedMinus, milestoneBlocker]),
    "is-blocked-by",
    ["blocker-a", "blocker-b", "blocker-c"],
  );

  expect(updated.relations.dependencies).toEqual([
    startToStart,
    milestoneBlocker,
    laggedPlus,
    laggedMinus,
    { targetType: "work_item", targetId: "blocker-c", type: "FS", lagDays: 0 },
  ]);
});

test("removing a blocker drops only that FS entry and keeps retained lags", () => {
  const updated = withOutgoingTaskTargets(
    item([laggedPlus, startToStart, laggedMinus, milestoneBlocker]),
    "is-blocked-by",
    ["blocker-b"],
  );

  expect(updated.relations.dependencies).toEqual([startToStart, milestoneBlocker, laggedMinus]);
});
