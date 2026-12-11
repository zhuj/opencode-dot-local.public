import assert from "node:assert/strict";
import test from "node:test";
import { parse as parseYaml } from "yaml";
import { serializePlanningExport } from "../../subsystems/progress/planning/export.ts";
import {
  buildPlanningExport,
  buildPlanningModel,
  type DependencyType,
  evaluatePlanningGate,
  inclusiveDateDuration,
  isPlanningDate,
  planningEdgeType,
  planningKind,
  planningTargetBinding,
  shiftPlanningDate,
  type validatePlanning,
} from "../../subsystems/progress/planning/model.ts";
import type { JsonValue, Properties } from "../contracts.js";
import { applyOperations, validateDocument } from "../domain.js";
import {
  planningAttachTaskOperations,
  planningIncludeScopeOperations,
  planningRemoveFromScopeOperations,
  planningReparentOperations,
  planningUpdateNodeOperations,
} from "../planning-operations.js";
import { projectView } from "../projections.js";
import { checksumDocument } from "../storage.js";
import { planningFixture, planningTaskEntity } from "./planning-fixtures.js";

function errorCodes(
  document: Parameters<typeof validatePlanning>[0],
  profile: Parameters<typeof validatePlanning>[1],
) {
  return validateDocument(
    document as Parameters<typeof validateDocument>[0],
    profile as Parameters<typeof validateDocument>[1],
  )
    .filter((issue) => issue.severity === "error")
    .map((issue) => issue.code);
}

test("planning scopes share one canonical queued task and one date window in Gantt and generic graph views", () => {
  const f = planningFixture("mindmap");
  f.scope("release");
  f.scope("portfolio");
  f.add("build", "phase", "release");
  f.task("shared", {
    taskDeadline: "2026-12-10T17:00:00Z",
    taskScheduledAt: "2026-12-01T09:00:00Z",
  });
  const original = structuredClone(f.document.entities.shared);
  f.attach("shared", "build");
  f.attach("shared", "portfolio");
  f.schedule("shared", "release", "2026-11-30", "2026-12-02");
  const initial = f.document.relationships["schedule-release-shared"]!;
  f.schedule("shared", "portfolio", "2026-12-03", "2026-12-05");
  for (const scopeId of ["release", "portfolio"]) {
    const planning = buildPlanningModel(f.document, f.profile, { scopeId });
    const task = planning.rows.find((row) => row.id === "shared")!;
    assert.equal(planning.valid, true);
    assert.equal(planning.summary.tasks, 1);
    assert.equal(task.startDate, "2026-12-03");
    assert.equal(task.finishDate, "2026-12-05");
    assert.equal(task.scheduleId, initial.id);
    assert.equal(
      task.scheduleScopeId,
      "release",
      "Editing from another scope preserves the schedule owner",
    );
    assert.equal(task.task!.queueId, "delivery");
    assert.equal(task.task!.deadline, original!.properties.taskDeadline);
    f.apply(
      planningIncludeScopeOperations(f.document, f.profile, { scopeId, viewId: `view-${scopeId}` }),
    );
    assert.ok(
      Object.values(projectView(f.document, f.profile, `view-${scopeId}`).nodes).some(
        (node) => node.entityId === "shared",
      ),
    );
  }
  assert.equal(
    buildPlanningModel(f.document, f.profile).summary.tasks,
    1,
    "The forest counts canonical task identity once",
  );
  assert.equal(
    Object.values(f.document.relationships).filter(
      (edge) => edge.type === planningEdgeType(f.profile, "schedules"),
    ).length,
    1,
  );
  assert.deepEqual(
    f.document.entities.shared,
    original,
    "Planning cannot rewrite task source metadata or workflow",
  );
  assert.equal(f.document.entities.release!.type, "planning:scope");
  assert.ok(
    Object.values(projectView(f.document, f.profile, "@all").nodes).some(
      (node) => node.entityId === "shared",
    ),
  );
  f.apply([{ kind: "createView", viewId: "general", name: "General" }]);
  f.apply(
    planningIncludeScopeOperations(f.document, f.profile, {
      scopeId: "release",
      viewId: "general",
    }),
  );
  assert.ok(
    Object.values(projectView(f.document, f.profile, "general").edges).some(
      (edge) => edge.relationshipId === initial.id,
    ),
  );
});

test("removing a grouping path preserves shared task identity, native ownership and its independently owned schedule", () => {
  const f = planningFixture();
  f.scope("one");
  f.scope("two");
  f.task("shared");
  f.attach("shared", "one");
  f.attach("shared", "two");
  f.schedule("shared", "one", "2026-12-01", "2026-12-03");
  const entity = structuredClone(f.document.entities.shared),
    schedule = structuredClone(f.document.relationships["schedule-one-shared"]);
  f.apply(
    planningRemoveFromScopeOperations(f.document, f.profile, {
      relationshipId: "contains-one-shared",
    }),
  );
  assert.deepEqual(f.document.entities.shared, entity);
  assert.deepEqual(f.document.relationships["schedule-one-shared"], schedule);
  assert.equal(buildPlanningModel(f.document, f.profile, { scopeId: "one" }).summary.tasks, 0);
  const other = buildPlanningModel(f.document, f.profile, { scopeId: "two" });
  assert.equal(other.rows.find((row) => row.id === "shared")!.scheduleScopeId, "one");
  assert.equal(other.rows.find((row) => row.id === "shared")!.finishDate, "2026-12-03");
  assert.equal(other.valid, true);
  assert.ok(other.boundaryNodes.some((node) => node.id === "one"));
});

test("summary spans report unscheduled coverage and inclusive dates without inferring task duration from SP or workflow fields", () => {
  const f = planningFixture();
  f.scope("scope");
  f.add("phase", "phase", "scope");
  f.task("planned", {
    taskScheduledAt: "2026-11-29T12:00:00Z",
    taskCompletedAt: "2026-11-30T12:00:00Z",
    storyPoints: 13,
  });
  f.task("unknown");
  f.attach("planned", "phase");
  f.attach("unknown", "phase");
  f.add("event", "milestone", "phase", { date: "2026-12-05" });
  f.schedule("planned", "scope", "2026-12-01", "2026-12-03");
  let model = buildPlanningModel(f.document, f.profile, { scopeId: "scope" });
  assert.deepEqual(model.rows.find((row) => row.id === "phase")!.coverage, {
    scheduled: 2,
    total: 3,
  });
  assert.equal(model.rows.find((row) => row.id === "phase")!.startDate, "2026-12-01");
  assert.equal(model.rows.find((row) => row.id === "phase")!.finishDate, "2026-12-05");
  assert.equal(model.rows.find((row) => row.id === "unknown")!.startDate, null);
  assert.equal(inclusiveDateDuration("2026-12-01", "2026-12-03"), 3);
  assert.equal(inclusiveDateDuration("2026-12-01", "2026-12-01"), 1);
  f.schedule("planned", "scope", null, null);
  model = buildPlanningModel(f.document, f.profile, { scopeId: "scope" });
  assert.equal(model.rows.find((row) => row.id === "planned")!.startDate, null);
  assert.equal(
    model.rows.find((row) => row.id === "planned")!.scheduleId,
    "schedule-scope-planned",
  );
  assert.deepEqual(model.rows.find((row) => row.id === "phase")!.coverage, {
    scheduled: 1,
    total: 3,
  });
  assert.equal(model.summary.unscheduled, 2);
});

test("FS, SS, FF and SF constraints use explicit inclusive task finish boundaries and signed calendar-day lag", () => {
  const cases: {
    dependency: DependencyType;
    lagDays: number;
    accepted: [string, string];
    conflict: [string, string];
  }[] = [
    {
      dependency: "FS",
      lagDays: 0,
      accepted: ["2026-12-03", "2026-12-04"],
      conflict: ["2026-12-02", "2026-12-04"],
    },
    {
      dependency: "SS",
      lagDays: 0,
      accepted: ["2026-11-30", "2026-12-01"],
      conflict: ["2026-11-29", "2026-12-01"],
    },
    {
      dependency: "FF",
      lagDays: 0,
      accepted: ["2026-12-01", "2026-12-02"],
      conflict: ["2026-12-01", "2026-12-01"],
    },
    {
      dependency: "SF",
      lagDays: 0,
      accepted: ["2026-11-29", "2026-11-29"],
      conflict: ["2026-11-28", "2026-11-28"],
    },
    {
      dependency: "FS",
      lagDays: -1,
      accepted: ["2026-12-02", "2026-12-03"],
      conflict: ["2026-12-01", "2026-12-03"],
    },
    {
      dependency: "FF",
      lagDays: 2,
      accepted: ["2026-12-01", "2026-12-04"],
      conflict: ["2026-12-01", "2026-12-03"],
    },
  ];
  for (const row of cases) {
    const f = planningFixture();
    f.scope("scope");
    f.task("a");
    f.task("b", undefined, {
      planningDependencies: [
        {
          targetType: "work_item",
          targetId: "source-a",
          type: row.dependency,
          lagDays: row.lagDays,
        },
      ],
    });
    f.attach("a", "scope");
    f.attach("b", "scope");
    f.schedule("a", "scope", "2026-11-30", "2026-12-02");
    f.schedule("b", "scope", ...row.accepted);
    const accepted = buildPlanningModel(f.document, f.profile, { scopeId: "scope" });
    assert.equal(
      accepted.diagnostics.some((issue) => issue.code === "planning_date_conflict"),
      false,
      `${row.dependency}/${row.lagDays} equality must satisfy its constraint`,
    );
    f.schedule("b", "scope", ...row.conflict);
    const before = checksumDocument(f.document),
      conflict = buildPlanningModel(f.document, f.profile, { scopeId: "scope" });
    assert.equal(conflict.valid, true, "A contradictory authored plan is retained with a warning");
    assert.ok(
      conflict.diagnostics.some(
        (issue) =>
          issue.code === "planning_date_conflict" &&
          issue.elementIds.includes(`native-dep:b:work_item:source-a:${row.dependency}`),
      ),
    );
    assert.equal(
      checksumDocument(f.document),
      before,
      "Assessment cannot auto-reschedule the plan",
    );
  }
});

test("milestone and synchronization dates are point events while missing dates leave dependency assessment unknown", () => {
  const f = planningFixture();
  f.scope("scope");
  f.native("milestone", "milestone", { date: "2026-12-03" });
  f.native(
    "syncpoint",
    "gate",
    { date: "2026-12-03" },
    {
      planningDependencies: [
        { targetType: "planning_milestone", targetId: "source-milestone", type: "FS", lagDays: 0 },
      ],
    },
  );
  f.attachAny("milestone", "scope");
  f.attachAny("gate", "scope");
  assert.equal(
    buildPlanningModel(f.document, f.profile).diagnostics.some(
      (issue) => issue.code === "planning_date_conflict",
    ),
    false,
  );
  f.apply([{ kind: "updateEntity", entityId: "gate", unsetProperties: ["date"] }]);
  const model = buildPlanningModel(f.document, f.profile);
  assert.ok(model.diagnostics.some((issue) => issue.code === "planning_dependency_unknown"));
  assert.equal(model.rows.find((row) => row.id === "gate")!.startDate, null);
});

test("parallel SS and FF constraints survive together and generic mutations reject duplicate typed constraints and cycles", () => {
  const f = planningFixture();
  f.scope("scope");
  f.task("a");
  const dep = (targetId: string, type: string) => ({
    targetType: "work_item",
    targetId,
    type,
    lagDays: 0,
  });
  f.task("b", undefined, {
    planningDependencies: [dep("source-a", "SS"), dep("source-a", "FF")],
  });
  f.attach("a", "scope");
  f.attach("b", "scope");
  assert.deepEqual(
    buildPlanningModel(f.document, f.profile)
      .links.filter((edge) => edge.kind === "precedes")
      .map((edge) => edge.dependency)
      .sort(),
    ["FF", "SS"],
  );
  const before = structuredClone(f.document);
  // Duplicate typed constraint on the same target.
  assert.throws(() =>
    f.apply([
      {
        kind: "updateEntity",
        entityId: "b",
        metadata: {
          planningDependencies: [
            dep("source-a", "SS"),
            dep("source-a", "FF"),
            dep("source-a", "SS"),
          ],
        },
      },
    ]),
  );
  assert.deepEqual(f.document, before);
  // Cycle: a depends on b while b depends on a.
  assert.throws(() =>
    f.apply([
      {
        kind: "updateEntity",
        entityId: "a",
        metadata: { planningDependencies: [dep("source-b", "FS")] },
      },
    ]),
  );
  assert.deepEqual(f.document, before);
  // Self-dependency.
  assert.throws(() =>
    f.apply([
      {
        kind: "updateEntity",
        entityId: "a",
        metadata: { planningDependencies: [dep("source-a", "FF")] },
      },
    ]),
  );
  assert.deepEqual(f.document, before);
});

test("generic graph edits enforce real dates, complete ordered windows, integral lag and schedule uniqueness atomically", () => {
  const f = planningFixture();
  f.scope("scope");
  f.scope("other");
  f.task("task");
  f.attach("task", "scope");
  f.schedule("task", "scope", "2026-12-01", "2026-12-03");
  const badWindows: Properties[] = [
    { startDate: "2026-02-29", finishDate: "2026-03-01" },
    { startDate: "2026-02-30", finishDate: "2026-03-01" },
    { startDate: "0000-01-01", finishDate: "2026-03-01" },
    { startDate: "2026-12-04", finishDate: "2026-12-03" },
    { startDate: "2026-12-01T00:00:00Z", finishDate: "2026-12-03" },
  ];
  for (const properties of badWindows) {
    const before = structuredClone(f.document);
    assert.throws(() =>
      applyOperations(f.document, f.profile, [
        { kind: "updateEntity", entityId: "scope", label: "Must not commit" },
        { kind: "updateRelationship", relationshipId: "schedule-scope-task", properties },
      ]),
    );
    assert.deepEqual(f.document, before);
  }
  assert.throws(() =>
    f.apply([
      {
        kind: "updateRelationship",
        relationshipId: "schedule-scope-task",
        unsetProperties: ["finishDate"],
      },
    ]),
  );
  assert.throws(() =>
    f.apply([
      {
        kind: "createRelationship",
        relationship: {
          id: "duplicate-schedule",
          type: planningEdgeType(f.profile, "schedules")!,
          sourceId: "other",
          targetId: "task",
          properties: { startDate: "2026-12-05", finishDate: "2026-12-06" },
        },
      },
    ]),
  );
  f.native(
    "milestone",
    "event",
    {},
    {
      planningDependencies: [
        { targetType: "work_item", targetId: "source-task", type: "FS", lagDays: 0 },
      ],
    },
  );
  f.attachAny("event", "scope");
  for (const lagDays of [0.5, 36501, -36501, Infinity])
    assert.throws(() =>
      f.apply([
        {
          kind: "updateEntity",
          entityId: "event",
          metadata: {
            planningDependencies: [
              { targetType: "work_item", targetId: "source-task", type: "FS", lagDays },
            ],
          },
        },
      ]),
    );
  assert.equal(isPlanningDate("2024-02-29"), true);
  assert.equal(shiftPlanningDate("2024-02-28", 1), "2024-02-29");
  assert.equal(shiftPlanningDate("2024-03-01", -1), "2024-02-29");
  assert.throws(() => shiftPlanningDate("0001-01-01", -1));
});

test("planning grouping rejects duplicate paths and cycles while reparenting one shared task keeps other scopes intact", () => {
  const f = planningFixture();
  f.scope("scope");
  f.scope("other");
  f.add("phase-a", "phase", "scope");
  f.add("phase-b", "phase", "scope");
  f.task("task");
  f.attach("task", "phase-a");
  f.attach("task", "other");
  assert.throws(
    () => f.attach("task", "phase-b"),
    "One scope cannot count the same task through two paths",
  );
  f.apply(
    planningReparentOperations(f.document, f.profile, {
      nodeId: "task",
      parentId: "phase-b",
      relationshipId: "unused",
    }),
  );
  assert.equal(f.document.relationships["contains-phase-a-task"]!.sourceId, "phase-b");
  assert.equal(f.document.relationships["contains-other-task"]!.sourceId, "other");
  assert.throws(() =>
    f.apply([
      {
        kind: "createRelationship",
        relationship: {
          id: "second-phase-owner",
          type: planningEdgeType(f.profile, "contains")!,
          sourceId: "other",
          targetId: "phase-b",
          properties: {},
        },
      },
    ]),
  );
  f.add("nested", "phase", "phase-a");
  assert.throws(() =>
    f.apply(
      planningReparentOperations(f.document, f.profile, {
        nodeId: "phase-a",
        parentId: "nested",
        relationshipId: "unused",
      }),
    ),
  );
  const cyclic = structuredClone(f.document);
  cyclic.relationships.loop = {
    id: "loop",
    type: planningEdgeType(f.profile, "contains")!,
    sourceId: "nested",
    targetId: "phase-a",
    properties: {},
  };
  assert.ok(
    errorCodes(cyclic, f.profile).includes("planning_cycle"),
    "Directly observed malformed source is diagnosed too",
  );
});

test("moving a phase between scopes keeps one parent, its descendants and canonical task schedules", () => {
  const f = planningFixture();
  f.scope("one");
  f.scope("two");
  f.scope("shared");
  f.add("phase", "phase", "one");
  f.add("nested", "phase", "phase");
  f.task("task");
  f.attach("task", "nested");
  f.attach("task", "shared");
  f.schedule("task", "one", "2026-12-01", "2026-12-03");
  const task = structuredClone(f.document.entities.task);
  const schedule = structuredClone(f.document.relationships["schedule-one-task"]);
  const nested = structuredClone(f.document.relationships["contains-phase-nested"]);
  const taskMembership = structuredClone(f.document.relationships["contains-nested-task"]);
  const sharedMembership = structuredClone(f.document.relationships["contains-shared-task"]);

  f.apply(
    planningReparentOperations(f.document, f.profile, {
      nodeId: "phase",
      parentId: "two",
      relationshipId: "unused-new-parent",
    }),
  );

  const parents = Object.values(f.document.relationships).filter(
    (edge) => edge.type === planningEdgeType(f.profile, "contains") && edge.targetId === "phase",
  );
  assert.equal(parents.length, 1);
  assert.equal(parents[0]!.id, "contains-one-phase");
  assert.equal(parents[0]!.sourceId, "two");
  assert.equal(f.document.relationships["unused-new-parent"], undefined);
  assert.deepEqual(f.document.entities.task, task);
  assert.deepEqual(f.document.relationships["schedule-one-task"], schedule);
  assert.deepEqual(f.document.relationships["contains-phase-nested"], nested);
  assert.deepEqual(f.document.relationships["contains-nested-task"], taskMembership);
  assert.deepEqual(f.document.relationships["contains-shared-task"], sharedMembership);
  assert.deepEqual(
    buildPlanningModel(f.document, f.profile, { scopeId: "one" }).rows.map((row) => row.id),
    ["one"],
  );
  const moved = buildPlanningModel(f.document, f.profile, { scopeId: "two" });
  assert.equal(moved.valid, true);
  assert.deepEqual(
    moved.rows.map((row) => row.id),
    ["two", "phase", "nested", "task"],
  );
  assert.deepEqual(moved.rows[0]!.coverage, { scheduled: 1, total: 1 });
  for (const scopeId of ["two", "shared"]) {
    const row = buildPlanningModel(f.document, f.profile, { scopeId }).rows.find(
      (candidate) => candidate.id === "task",
    )!;
    assert.equal(row.scheduleId, "schedule-one-task");
    assert.equal(row.scheduleScopeId, "one");
    assert.equal(row.startDate, "2026-12-01");
    assert.equal(row.finishDate, "2026-12-03");
  }
});

test("synchronization readiness requires explicit current evidence and never follows task workflow completion automatically", () => {
  const f = planningFixture();
  f.scope("scope");
  f.task("task", { status: "completed" });
  f.attach("task", "scope");
  const pendingInput = {
    targetType: "work_item",
    targetId: "source-task",
    required: true,
    decision: "pending",
  };
  f.native("syncpoint", "gate", { policy: "all" }, { readinessInputs: [pendingInput] });
  f.attachAny("gate", "scope");
  const gate = () =>
    buildPlanningModel(f.document, f.profile).rows.find((row) => row.id === "gate")!.gate!;
  const record = (input: Record<string, unknown>) =>
    f.apply([
      {
        kind: "updateEntity",
        entityId: "gate",
        metadata: { readinessInputs: [input] as unknown as JsonValue },
      },
    ]);
  const acceptedInput = (evidence: string) => ({
    targetType: "work_item",
    targetId: "source-task",
    required: true,
    decision: "accepted",
    evidence,
    pinnedTarget: planningTargetBinding(f.document.entities.task!),
  });
  assert.equal(gate().state, "indeterminate");
  assert.equal(gate().clauses[0]!.state, "pending");
  assert.throws(() => record({ ...acceptedInput(" "), pinnedTarget: undefined }));
  record({
    targetType: "work_item",
    targetId: "source-task",
    required: true,
    decision: "accepted",
    evidence: "Unbound generic edit",
  });
  assert.equal(
    gate().clauses[0]!.state,
    "stale",
    "An unpinned decision cannot forge a reviewed input revision",
  );
  record(acceptedInput("Reviewed task result"));
  assert.equal(gate().state, "satisfied");
  const accepted = structuredClone(f.document.entities.gate!.metadata);
  record(acceptedInput("Reviewed task result"));
  assert.equal(gate().state, "satisfied", "Re-recording the same binding stays satisfied");
  f.apply([
    { kind: "updateEntity", entityId: "task", properties: { sourceChecksum: "b".repeat(64) } },
  ]);
  assert.equal(gate().state, "indeterminate");
  assert.equal(gate().clauses[0]!.state, "stale");
  assert.deepEqual(
    f.document.entities.gate!.metadata,
    accepted,
    "Staleness retains the prior evidence instead of rewriting it",
  );
  assert.ok(
    buildPlanningModel(f.document, f.profile).diagnostics.some(
      (issue) => issue.code === "planning_stale_decision",
    ),
  );
  record(acceptedInput("Reviewed task result"));
  assert.equal(gate().state, "satisfied", "Rerecording against the changed source rebinds");
  record(pendingInput);
  assert.equal(gate().clauses[0]!.evidence, null);
  assert.equal(gate().clauses[0]!.state, "pending");
});

test("all, any and quorum gates treat stale or pending inputs as unknown and optional inputs do not count", () => {
  const f = planningFixture();
  f.scope("scope");
  for (const id of ["a", "b", "optional"]) {
    f.native("milestone", id);
    f.attachAny(id, "scope");
  }
  const readiness = (patch: Record<string, Record<string, unknown>> = {}) =>
    ["a", "b", "optional"].map((id) => ({
      targetType: "planning_milestone",
      targetId: `source-${id}`,
      required: id !== "optional",
      decision: "pending",
      ...patch[id],
    }));
  f.native("syncpoint", "gate", {}, { readinessInputs: readiness() });
  f.attachAny("gate", "scope");
  const gate = () =>
    buildPlanningModel(f.document, f.profile).rows.find((row) => row.id === "gate")!.gate!;
  const decide = (id: string, decision: string, evidence?: string) => {
    const pinnedTarget = planningTargetBinding(f.document.entities[id]!);
    const current = (f.document.entities.gate!.metadata?.readinessInputs ?? []) as Record<
      string,
      unknown
    >[];
    const next = current.map((input) => {
      if (input.targetId !== `source-${id}`) return input;
      if (evidence === undefined) {
        const { evidence: _e, pinnedTarget: _p, ...rest } = input;
        return { ...rest, decision };
      }
      return { ...input, decision, evidence, pinnedTarget };
    });
    f.apply([
      {
        kind: "updateEntity",
        entityId: "gate",
        metadata: { readinessInputs: next as unknown as JsonValue },
      },
    ]);
  };
  decide("a", "accepted", "Accepted a");
  decide("b", "rejected", "Rejected b");
  assert.equal(gate().state, "not-satisfied");
  assert.equal(gate().required, 2);
  f.apply([{ kind: "updateEntity", entityId: "gate", properties: { policy: "any" } }]);
  assert.equal(gate().state, "satisfied");
  f.apply([
    { kind: "updateEntity", entityId: "gate", properties: { policy: "quorum", quorum: 2 } },
  ]);
  assert.equal(gate().state, "not-satisfied");
  f.apply([
    {
      kind: "updateEntity",
      entityId: "gate",
      metadata: {
        readinessInputs: readiness({
          a: {
            decision: "accepted",
            evidence: "Accepted a",
            pinnedTarget: planningTargetBinding(f.document.entities.a!),
          },
        }),
      },
    },
  ]);
  assert.equal(gate().state, "indeterminate");
  decide("b", "accepted", "Revised b accepted");
  assert.equal(gate().state, "satisfied");
  f.apply([
    { kind: "updateEntity", entityId: "b", properties: { sourceChecksum: "c".repeat(64) } },
  ]);
  assert.equal(gate().state, "indeterminate");
  assert.equal(
    evaluatePlanningGate(f.document.entities.gate!, [], () => undefined).state,
    "indeterminate",
    "An empty gate never vacuously passes",
  );
});

test("partial, unqueued and unrelated work items cannot become planning task copies", () => {
  const f = planningFixture();
  f.scope("scope");
  const partial = planningTaskEntity(f.profile, "partial", { sourcePartial: true });
  const unqueued = planningTaskEntity(f.profile, "unqueued");
  delete unqueued.properties.taskQueueId;
  f.apply([
    { kind: "createEntity", entity: partial },
    { kind: "createEntity", entity: unqueued },
    {
      kind: "createEntity",
      entity: {
        id: "topic",
        type: f.profile.nodeTypes.find(
          (type) => type.systemId === "mindmap" && type.localTypeId === "topic",
        )!.id,
        label: "Not a task",
        properties: {},
      },
    },
  ]);
  for (const taskId of ["partial", "unqueued", "topic"]) {
    assert.equal(planningKind(f.document.entities[taskId], f.profile), undefined);
    assert.throws(() =>
      planningAttachTaskOperations(f.document, f.profile, {
        taskId,
        parentId: "scope",
        relationshipId: `attach-${taskId}`,
      }),
    );
  }
  f.task("real");
  assert.throws(() =>
    planningUpdateNodeOperations(f.document, f.profile, {
      nodeId: "real",
      label: "Bypass tasks subsystem",
    }),
  );
});

test("task recognition is origin-aware when a custom source reuses the work_item local type name", () => {
  const f = planningFixture("mindmap");
  const canonical = planningTaskEntity(f.profile, "canonical");
  const nativeType = f.profile.nodeTypes.find((type) => type.id === canonical.type)!;
  assert.equal(nativeType.systemId, "progress");
  assert.equal(planningKind(canonical, f.profile), "task");
  const customType = { ...nativeType, id: "custom-work-item", systemId: "project-sources" };
  const customProfile = { ...f.profile, nodeTypes: [...f.profile.nodeTypes, customType] };
  assert.equal(
    planningKind({ ...canonical, type: customType.id }, customProfile),
    undefined,
    "A lookalike source owned by another subsystem is not a canonical task",
  );
});

test("scope exports preserve boundary constraints, pinned evidence, source IDs and JSON/YAML equivalence without mutation", () => {
  const f = planningFixture("mindmap");
  f.scope("one");
  f.scope("two");
  f.task("inside");
  f.task("outside");
  f.attach("inside", "one");
  f.attach("outside", "two");
  f.schedule("inside", "one", "2026-12-01", "2026-12-03");
  f.schedule("outside", "two", "2026-12-04", "2026-12-05");
  f.native(
    "syncpoint",
    "gate",
    { date: "2026-12-06" },
    {
      readinessInputs: [
        {
          targetType: "work_item",
          targetId: "source-outside",
          required: true,
          decision: "accepted",
          evidence: "Current external result accepted",
          pinnedTarget: planningTargetBinding(f.document.entities.outside!) as unknown as JsonValue,
        },
      ],
    },
  );
  f.attachAny("gate", "one");
  // Native dependency: outside (dependent) -> inside (predecessor), set via metadata.
  f.apply([
    {
      kind: "updateEntity",
      entityId: "outside",
      metadata: {
        planningDependencies: [
          { targetType: "work_item", targetId: "source-inside", type: "FS", lagDays: 0 },
        ],
      },
    },
  ]);
  const snapshot = { document: f.document, checksum: checksumDocument(f.document) };
  const exported = buildPlanningExport(snapshot, f.profile, { scopeId: "one" });
  assert.equal(exported.schemaVersion, "planning.v1");
  assert.equal(exported.model.checksum, snapshot.checksum);
  assert.deepEqual(exported.nodes.map((node) => node.id).sort(), ["gate", "inside", "one"]);
  assert.ok(exported.boundaryNodes.some((node) => node.id === "outside"));
  assert.equal(
    exported.links.find((edge) => edge.id === "native-dep:outside:work_item:source-inside:FS")!
      .boundary,
    true,
  );
  assert.equal(exported.rows.find((row) => row.id === "inside")!.task!.sourceId, "source-inside");
  assert.equal(exported.rows.find((row) => row.id === "gate")!.gate!.state, "satisfied");
  assert.equal(
    (
      exported.nodes.find((node) => node.id === "gate")!.metadata?.readinessInputs as
        | { decision?: unknown }[]
        | undefined
    )?.[0]?.decision,
    "accepted",
  );
  assert.equal(exported.semantics.storyPointTimeConversion, "none");
  assert.deepEqual(
    JSON.parse(serializePlanningExport(exported, "json")),
    parseYaml(serializePlanningExport(exported, "yaml")),
  );
  assert.equal(checksumDocument(f.document), snapshot.checksum);
  assert.equal(buildPlanningModel(f.document, f.profile, { scopeId: "missing" }).valid, false);
});
