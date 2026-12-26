import { expect, test } from "bun:test";
import { Schema } from "effect";
import {
  PlanningMilestoneSchema,
  PlanningPhaseSchema,
  PlanningScopeSchema,
  PlanningSyncPointSchema,
} from "../schemas.ts";

function milestoneObject(id: string) {
  return { ...planningObject(id), relations: { dependencies: [] } };
}
function syncPointObject(id: string) {
  return {
    ...planningObject(id),
    relations: { dependencies: [] },
    readinessInputs: [],
  };
}

function planningObject(id: string) {
  return {
    id,
    name: id,
    title: `Title ${id}`,
    description: `Description ${id}`,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    retiredAt: null,
    tags: {},
    metadata: {},
    outcome: "Outcome",
    acceptance: ["Criterion"],
    status: "planned",
    nextAction: "Next",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
  };
}

test("each native planning kind accepts a minimal valid object", () => {
  expect(Schema.is(PlanningScopeSchema)(planningObject("scope-1"))).toBe(true);
  expect(
    Schema.is(PlanningScopeSchema)({
      ...planningObject("scope-1"),
      horizonStart: "2026-01-01",
      horizonFinish: "2026-12-31",
      statusDate: "2026-06-01",
    }),
  ).toBe(true);
  expect(Schema.is(PlanningPhaseSchema)(planningObject("phase-1"))).toBe(true);
  expect(Schema.is(PlanningMilestoneSchema)(milestoneObject("milestone-1"))).toBe(true);
  expect(
    Schema.is(PlanningMilestoneSchema)({
      ...milestoneObject("milestone-1"),
      status: "completed",
      evidence: "Accepted at review",
    }),
  ).toBe(true);
  expect(Schema.is(PlanningSyncPointSchema)({ ...syncPointObject("point-1"), policy: "all" })).toBe(
    true,
  );
  expect(
    Schema.is(PlanningSyncPointSchema)({
      ...syncPointObject("point-1"),
      policy: "quorum",
      quorum: 2,
      date: "2024-02-29",
    }),
  ).toBe(true);
});

test("planning cross-filters reject horizon inversion, unevidenced completion and quorum without quorum", () => {
  expect(
    Schema.is(PlanningScopeSchema)({
      ...planningObject("scope-1"),
      horizonStart: "2026-12-31",
      horizonFinish: "2026-01-01",
    }),
  ).toBe(false);
  expect(
    Schema.is(PlanningMilestoneSchema)({ ...milestoneObject("milestone-1"), status: "completed" }),
  ).toBe(false);
  expect(
    Schema.is(PlanningSyncPointSchema)({ ...syncPointObject("point-1"), policy: "quorum" }),
  ).toBe(false);
  expect(
    Schema.is(PlanningSyncPointSchema)({
      ...syncPointObject("point-1"),
      policy: "quorum",
      quorum: 0,
    }),
  ).toBe(false);
});

test("planning dates must be real calendar dates and shared work filters still apply", () => {
  for (const date of [
    "2026-02-29",
    "2026-02-30",
    "0000-01-01",
    "2026-1-01",
    "2026-01-01T00:00:00Z",
  ]) {
    expect(
      Schema.is(PlanningMilestoneSchema)({ ...milestoneObject("milestone-1"), date }),
      date,
    ).toBe(false);
    expect(
      Schema.is(PlanningScopeSchema)({ ...planningObject("scope-1"), horizonStart: date }),
      date,
    ).toBe(false);
  }
  expect(
    Schema.is(PlanningMilestoneSchema)({ ...milestoneObject("milestone-1"), date: "2024-02-29" }),
  ).toBe(true);
  expect(Schema.is(PlanningPhaseSchema)({ ...planningObject("phase-1"), status: "blocked" })).toBe(
    false,
  );
  expect(
    Schema.is(PlanningPhaseSchema)({
      ...planningObject("phase-1"),
      status: "blocked",
      blockers: ["Waiting on owner"],
    }),
  ).toBe(true);
});
