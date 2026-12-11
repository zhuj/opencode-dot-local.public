import assert from "node:assert/strict";
import test from "node:test";
import { acceptanceRevision } from "../../subsystems/workflows/contracts.js";
import type { Entity, Profile } from "../contracts.js";
import type { EmbeddedContentContext, EmbeddedSection } from "../embedded-content/contracts.js";
import { nativeEmbeddedContent } from "../embedded-content/native.js";

const nativeTypes = [
  "memory",
  "project",
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "scenario_acceptance_criteria",
  "adr",
  "contract",
  "interface",
  "entity",
  "experiment",
  "experiment_run",
  "unit_test",
  "scenario_test",
  "acceptance_test",
  "work_item",
  "task_queue",
  "safe_objective",
  "safe_observation",
  "safe_risk",
  "safe_pi",
  "safe_iteration",
  "safe_assignment",
  "safe_capability",
  "safe_team",
  "safe_art",
  "safe_value_stream",
  "safe_portfolio",
];

function fixture(
  kind: string,
  object: Record<string, unknown> = {},
  body = "",
): EmbeddedContentContext {
  const type = {
    id: `native:${kind}`,
    systemId: "native",
    localTypeId: kind,
    sourceKind: "dot-local" as const,
    label: kind,
    shape: "document" as const,
    color: "#52657c",
  };
  const profile: Profile = {
    id: "native",
    version: "1.0.0",
    label: "Native",
    description: "",
    constraints: [],
    nodeTypes: [type],
    edgeTypes: [],
  };
  const entity: Entity = {
    id: "selected",
    type: type.id,
    label: "Selected",
    properties: { sourceType: kind, sourceId: "selected", sourcePartial: false },
  };
  return {
    profile,
    type,
    entity,
    system: "native",
    kind,
    now: "2026-12-02T12:00:00Z",
    source: { object, body },
    document: {
      schemaVersion: 1,
      id: "preview",
      name: "Preview",
      revision: 1,
      profile: { id: profile.id, version: profile.version },
      entities: { [entity.id]: entity },
      relationships: {},
      views: {},
    },
  };
}
function add(
  context: EmbeddedContentContext,
  id: string,
  sourceType: string,
  sourceId: string,
  label: string,
  properties: Entity["properties"] = {},
): Entity {
  const entity: Entity = {
    id,
    type: `native:${sourceType}`,
    label,
    properties: { sourceType, sourceId, sourcePartial: false, ...properties },
  };
  context.document.entities[id] = entity;
  return entity;
}
function sections(context: EmbeddedContentContext): EmbeddedSection[] {
  const before = structuredClone(context);
  const result = nativeEmbeddedContent(context);
  assert(result);
  assert.deepEqual(
    context,
    before,
    "Read-only content must not modify the source, model or profile",
  );
  return result.sections;
}
function table(content: EmbeddedSection[], title: string) {
  const section = content.find((section) => section.kind === "table" && section.title === title);
  assert(section?.kind === "table", `Expected table ${title}`);
  return section;
}
function facts(content: EmbeddedSection[], title: string): Record<string, string> {
  const section = content.find((section) => section.kind === "facts" && section.title === title);
  assert(section?.kind === "facts", `Expected facts ${title}`);
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
}

test("all supported native families expose their existing Markdown without claiming modeled or unknown sources", () => {
  for (const kind of nativeTypes) {
    const result = sections(fixture(kind, {}, "# Source narrative"));
    assert(
      result.some(
        (section) => section.kind === "markdown" && section.body === "# Source narrative",
      ),
      kind,
    );
  }
  const modeled = fixture("memory", {}, "Must not claim this body");
  delete modeled.type.sourceKind;
  assert.equal(nativeEmbeddedContent(modeled), undefined);
  assert.equal(nativeEmbeddedContent(fixture("unknown")), undefined);
});

test("memory metadata, empty body and bounded assertion details retain zero and false", () => {
  const context = fixture("memory", {
    category: "decisions",
    status: "active",
    confidence: "verified",
    scope: ["module-a"],
    assertions: Array.from({ length: 30 }, (_, index) => ({
      id: `assertion-${index}`,
      subject: "memory:selected",
      predicate: "enabled",
      object: { kind: "literal", value: index === 0 ? false : 0 },
      annotation: {
        reviewState: "proposed",
        evidence: [{ reference: "memory:evidence", locator: "section-2" }],
      },
    })),
  });
  const result = sections(context);
  assert.equal(facts(result, "Memory").Category, "decisions");
  assert(
    result.some(
      (section) =>
        section.kind === "notice" && section.text === "This memory has no Markdown content.",
    ),
  );
  const assertions = table(result, "Assertions");
  assert.equal(assertions.total, 30);
  assert.equal(assertions.rows.length, 24);
  assert.deepEqual(assertions.rows[0], [
    "memory:selected",
    "enabled",
    "No",
    "proposed",
    "memory:evidence · section-2",
  ]);
  assert.equal(assertions.rows[1]?.[2], "0");
});

test("native references resolve by source type and incoming criteria use canonical ownership edges", () => {
  const context = fixture(
    "scenario",
    {
      relations: { project: "same", commitment: { features: ["same"], requirements: ["missing"] } },
    },
    "# Scenario",
  );
  add(context, "project-id", "project", "same", "Owning project");
  add(context, "feature-id", "feature", "same", "Feature with same ID");
  add(context, "criterion-id", "scenario_acceptance_criteria", "criterion", "Canonical criterion");
  add(
    context,
    "incidental-id",
    "scenario_acceptance_criteria",
    "incidental",
    "Unrelated criterion",
  );
  context.document.relationships.owns = {
    id: "owns",
    type: "native:rel-criteria-scenario",
    sourceId: "criterion-id",
    targetId: "selected",
    sourcePortId: "relations.scenario",
    properties: {},
  };
  const result = sections(context);
  assert.deepEqual(table(result, "References").rows, [
    ["Project", "Owning project"],
    ["Commitment · Features", "Feature with same ID"],
    ["Commitment · Requirements", "missing (unavailable)"],
  ]);
  assert.deepEqual(table(result, "Acceptance criteria").rows, [
    ["Criterion", "Canonical criterion"],
  ]);
  assert(!JSON.stringify(result).includes("Unrelated criterion"));
});

test("experiment run results use that run’s procedure snapshot and keep recorded evidence", () => {
  const context = fixture("experiment_run", {
    runAt: "2026-12-01T10:00:00Z",
    verdict: "passed",
    report: "## Observed result",
    procedure: {
      setup: "Historical setup",
      protocol: ["Old step one", "Old step two"],
      acceptanceCriteria: [{ id: "criterion", text: "Original condition" }],
    },
    criterionResults: [
      { criterionId: "criterion", status: "passed", note: "Measured at run time" },
    ],
    relations: { experiment: "current" },
    evidences: [
      {
        kind: "test-result",
        description: "Report",
        source: { root: "project", path: "report.md", locator: "results" },
      },
    ],
  });
  add(context, "current-experiment", "experiment", "current", "Current experiment", {
    description: "New changed condition",
  });
  const result = sections(context);
  assert.deepEqual(table(result, "Run criterion results").rows, [
    ["criterion", "Original condition", "passed", "Measured at run time"],
  ]);
  assert.deepEqual(table(result, "Run protocol").rows, [
    ["1", "Old step one"],
    ["2", "Old step two"],
  ]);
  assert.equal(table(result, "Evidence").rows[0]?.[2], "report.md · results");
  assert(!JSON.stringify(result).includes("New changed condition"));
});

test("task previews keep all six date meanings distinct and evaluate criterion freshness conservatively", () => {
  const currentRevision = acceptanceRevision("Current condition");
  const observation = (id: string, criterion: string, revision: string) => ({
    id,
    kind: "observed",
    state: "passed",
    recordedAt: "2026-12-01T10:00:00Z",
    criteria: [{ type: "work_acceptance", id: criterion, revision }],
    provenance: {
      command: "bun test",
      workingTree: "clean",
      inputsComplete: true,
      inputs: [{ root: "project", path: "src/test.ts", checksum: "a".repeat(64) }],
    },
    artifacts: [{ root: "project", path: "results.txt", checksum: "b".repeat(64) }],
  });
  const context = fixture("work_item", {
    status: "completed",
    owner: "Planner",
    nextAction: "Review evidence",
    blockers: [],
    outcome: "A result",
    acceptanceItems: [
      { id: "changed", text: "Current condition", revision: currentRevision },
      { id: "unchanged", text: "Current condition", revision: currentRevision },
    ],
    verification: { state: "passed", note: "Recorded check" },
    verificationObservations: [
      observation("old", "changed", acceptanceRevision("Old condition")),
      observation("recent", "unchanged", currentRevision),
    ],
    claim: { token: "DO-NOT-DISPLAY", owner: "Planner", expiresAt: "2026-12-03T00:00:00Z" },
    task: {
      kind: "story",
      queueId: "queue",
      scheduledAt: "2026-11-29T10:00:00Z",
      deadline: "2026-12-05T10:00:00Z",
      startedAt: "2026-11-30T10:00:00Z",
      completedAt: "2026-12-02T10:00:00Z",
      stages: [{ text: "Implement", status: "done", required: true, evidence: "Test output" }],
    },
  });
  add(context, "scope", "unused", "scope", "Release scope");
  context.profile.edgeTypes.push({
    id: "plan-window",
    systemId: "planning",
    localTypeId: "schedules",
    label: "Schedules",
    sources: [],
    targets: [],
  });
  context.document.relationships.schedule = {
    id: "schedule",
    type: "plan-window",
    sourceId: "scope",
    targetId: "selected",
    properties: { startDate: "2026-11-28", finishDate: "2026-12-04" },
  };
  const result = sections(context);
  assert.deepEqual(table(result, "Planned schedule").rows, [
    ["Release scope", "2026-11-28", "2026-12-04"],
  ]);
  assert.deepEqual(facts(result, "Task dates"), {
    "Intended start": "2026-11-29T10:00:00Z",
    Deadline: "2026-12-05T10:00:00Z",
    "Actual start": "2026-11-30T10:00:00Z",
    "Actual completion": "2026-12-02T10:00:00Z",
  });
  const acceptance = table(result, "Acceptance and evidence");
  assert.equal(acceptance.rows[0]?.[2], "stale");
  assert.equal(
    acceptance.rows[1]?.[2],
    "unknown",
    "Evidence files were not inspected, even for an unchanged criterion",
  );
  assert.equal(facts(result, "Work").Status, "completed");
  assert(!JSON.stringify(result).includes("DO-NOT-DISPLAY"));
});

test("queue summaries omit partial sources and completed deadlines, disclose scope and retain zero counts", () => {
  const context = fixture("task_queue", { status: "active", relations: { project: "project" } });
  add(context, "active", "work_item", "active", "Active task", {
    taskQueueId: "selected",
    status: "active",
    taskDeadline: "2026-12-01T12:00:00Z",
  });
  add(context, "complete", "work_item", "complete", "Completed task", {
    taskQueueId: "selected",
    status: "completed",
    taskDeadline: "2026-11-01T12:00:00Z",
  });
  add(context, "partial", "work_item", "partial", "Partial task", {
    taskQueueId: "selected",
    status: "blocked",
    sourcePartial: true,
  });
  add(context, "other", "work_item", "other", "Other queue", {
    taskQueueId: "another",
    status: "active",
  });
  const result = sections(context),
    summary = facts(result, "Available task counts");
  assert.equal(summary.Total, "2");
  assert.equal(summary.Blocked, "0");
  assert.equal(summary.Overdue, "1");
  assert.deepEqual(table(result, "Deadlines").rows, [
    ["Active task", "2026-12-01T12:00:00Z", "Overdue"],
  ]);
  assert(
    result.some(
      (section) => section.kind === "notice" && section.text.includes("available in this model"),
    ),
  );
});

test("native SAFe shows historical target snapshots and computes WSJF only from complete inputs", () => {
  const observation = fixture("safe_observation", {
    measuredValue: 0,
    target: { value: 0, unit: "errors", direction: "at-most" },
    observedAt: "2026-12-01T12:00:00Z",
    author: "Owner",
    relations: { objective: "current" },
  });
  add(observation, "objective", "safe_objective", "current", "Objective", { target: 10 });
  assert.deepEqual(facts(sections(observation), "Target at observation time"), {
    Value: "0",
    Unit: "errors",
    Direction: "at-most",
  });
  const assignment = fixture("safe_assignment", {
    estimate: { value: 0, unit: "SP" },
    wsjf: {
      cohort: "team-a",
      businessValue: 0,
      timeCriticality: 0,
      riskReductionOpportunityEnablement: 0,
      jobSize: 1,
    },
  });
  assert.equal(facts(sections(assignment), "Calculated priority").WSJF, "0");
  delete (assignment.source!.object.wsjf as Record<string, unknown>).jobSize;
  const incomplete = sections(assignment);
  assert(
    !incomplete.some(
      (section) => section.kind === "facts" && section.title === "Calculated priority",
    ),
  );
  assert(
    incomplete.some(
      (section) => section.kind === "notice" && section.text.includes("WSJF is incomplete"),
    ),
  );
});

test("discovery previews use current revisions and publication dependencies resolve their plan correlation IDs", () => {
  const entry = (revisionId: string, text: string) => ({
    id: "question",
    revisionId,
    kind: "question",
    epistemic: "user-requirement",
    text,
    sources: [{ kind: "user", reference: "conversation" }],
    contradicts: [],
    resolution: "unresolved",
    recordedAt: "2026-12-01T12:00:00Z",
  });
  const context = fixture("work_item", {
    discoveryEntries: [
      entry("one", "Superseded question"),
      { ...entry("two", "Current question"), supersedes: "one" },
    ],
    publications: [
      {
        state: "partial",
        plan: {
          title: "Plan",
          baseline: "Baseline",
          tasks: [
            { id: "first", correlationId: "a", title: "First task", dependencies: [] },
            { id: "second", correlationId: "b", title: "Second task", dependencies: ["a"] },
          ],
          requiredCriteria: [],
        },
      },
    ],
  });
  const result = sections(context);
  assert.equal(table(result, "Current discovery").rows.length, 1);
  assert.equal(table(result, "Current discovery").rows[0]?.[2], "Current question");
  assert.equal(table(result, "Published plan tasks").rows[1]?.[4], "First task");
  assert(!JSON.stringify(result).includes("Superseded question"));
  assert(
    result.some(
      (section) => section.kind === "notice" && section.text.includes("publication is incomplete"),
    ),
  );
});
