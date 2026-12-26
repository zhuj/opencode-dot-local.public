import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Schema } from "effect";
import {
  evidence,
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { addObservations, deleteEntities } from "../../knowledge-graph/service.ts";
import { qualifiedName } from "../../knowledge-graph/source.ts";
import { createTask } from "../../progress/queue/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { claimWork } from "../../workflows/claims.ts";
import {
  createSafeRegistry,
  rankSafeWsjf,
  readSafeContext,
  readSafeOutcomeHistory,
  readSafePiBoard,
  recordSafeObservation,
  SafeAssignmentSchema,
  SafeIterationSchema,
  SafeObjectiveSchema,
  type SafeRecordObservationRequest,
  SafeRiskSchema,
  validateSafe,
} from "../index.ts";

const dates = { startsOn: "2026-11-02", endsOn: "2027-01-08" };
const note = { by: "Business owner", note: "Approved measurement from the review." };
const scoring = {
  cohort: "november-release",
  businessValue: 8,
  timeCriticality: 4,
  riskReductionOpportunityEnablement: 6,
  jobSize: 3,
};
const object = (id: string, fields: Record<string, unknown>) =>
  fieldsObject("project", { id, name: id, title: id, ...fields });

async function seedPlanning(facade: ObjectFacade, suffix = "1") {
  const project = `project-${suffix}`;
  const portfolio = `portfolio-${suffix}`;
  const valueStream = `stream-${suffix}`;
  const art = `art-${suffix}`;
  const pi = `pi-${suffix}`;
  const team = `team-${suffix}`;
  const queue = `queue-${suffix}`;
  const iteration = `iteration-${suffix}`;
  await facade.create("project", object(project, {}));
  await facade.create("task_queue", object(queue, { status: "active", relations: { project } }));
  const work = {
    safe_portfolio: object(portfolio, { relations: { projects: [project] } }),
    safe_value_stream: object(valueStream, { kind: "development", relations: { portfolio } }),
    safe_art: object(art, { relations: { valueStream, project } }),
    safe_team: object(team, { relations: { art, queues: [queue] } }),
    safe_pi: object(pi, { ...dates, mode: "hybrid", relations: { art } }),
    safe_iteration: object(iteration, {
      startsOn: "2026-11-02",
      endsOn: "2026-11-13",
      relations: { pi },
    }),
  };
  for (const [type, record] of Object.entries(work)) await facade.create(type, record);
  return { project, portfolio, valueStream, art, pi, team, queue, iteration };
}

async function addFeature(facade: ObjectFacade, id: string, project: string) {
  return facade.create(
    "feature",
    object(id, { relations: { project, commitment: { goals: [] } } }),
  );
}

function withSafe(run: Parameters<typeof withObjectFieldsClient>[0]) {
  return withObjectFieldsClient(run, createSafeRegistry().definitions);
}

test("retains dated readings, target snapshots, legacy fields and canonical evidence links", async () => {
  await withSafe(async ({ client, framework }) => {
    const { pi, queue } = await seedPlanning(framework);
    const objectiveId = "observed-outcome";
    const metric = { unit: "hours", baseline: 12, target: 2, actual: 9, direction: "at-most" };
    const objective = await framework.create(
      "safe_objective",
      object(objectiveId, { kind: "outcome", metric, assessment: note, relations: { pi } }),
      "Existing review and planning notes.",
    );
    const objectivePath = path.join(framework.config.root, objective.path);
    const original = await readFile(objectivePath);
    await createTask(framework, {
      requestId: "new-follow-up",
      name: "follow-up",
      queueId: queue,
      title: "Check slow completions",
      description: "Investigate the completed runs.",
      kind: "improvement",
    });
    const followUp = await framework.get("work_item", "follow-up");
    const first = {
      requestId: "record-nov-2-reading",
      objectiveId: "OBSERVED-OUTCOME",
      expectedObjectiveChecksum: objective.checksum,
      measuredValue: 4.5,
      observedAt: "2026-11-03T00:15:00+02:00",
      author: "Business owner",
      evidences: [evidence],
    } satisfies SafeRecordObservationRequest;
    const second = {
      ...first,
      requestId: "record-zero-reading",
      measuredValue: 0,
      observedAt: "2026-11-02T23:00:00Z",
      author: "Team lead",
      note: "Check the follow-up investigation.",
      followUpWorkItemIds: ["FOLLOW-UP"],
    } satisfies SafeRecordObservationRequest;
    const [recordedFirst, recordedSecond] = await Promise.all([
      recordSafeObservation(framework, first),
      client.callTool({ name: "safe_record_observation", arguments: second }),
    ]);
    expect(recordedSecond.isError).not.toBe(true);
    expect(recordedSecond.structuredContent).toMatchObject({
      observation: {
        type: "safe_observation",
        object: {
          measuredValue: 0,
          target: { value: 2, unit: "hours", direction: "at-most" },
          relations: { objective: objectiveId, followUpWorkItems: ["follow-up"] },
        },
      },
    });
    expect(await readFile(objectivePath)).toEqual(original);
    expect((await framework.get("work_item", "follow-up")).checksum).toBe(followUp.checksum);
    const history = await readSafeOutcomeHistory(framework, { objectiveId });
    expect(history).toMatchObject({
      complete: true,
      metric,
      legacyAssessment: note,
      page: { observedCount: 2, hasMore: false },
      records: [
        {
          measuredValue: 0,
          observedAt: second.observedAt,
          author: second.author,
          evidences: [evidence],
          followUpWorkItems: [
            { type: "work_item", id: "follow-up", state: "observed", status: "planned" },
          ],
        },
        {
          id: recordedFirst.observation.object.id,
          measuredValue: 4.5,
          observedAt: first.observedAt,
        },
      ],
    });
    const nextPage = await client.callTool({
      name: "safe_outcome_history",
      arguments: { objectiveId, limit: 1, offset: 1 },
    });
    expect(nextPage.structuredContent).toMatchObject({
      records: [{ id: recordedFirst.observation.object.id }],
      page: { observedCount: 2, offset: 1, limit: 1, hasMore: false },
    });
    const { observation } = recordedFirst;
    const id = observation.object.id;
    const checkOldRecord = async () =>
      expect((await framework.get("safe_observation", id)).checksum).toBe(observation.checksum);
    const replace = await client.callTool({
      name: "objects_write",
      arguments: {
        requestId: "try-to-replace-reading",
        type: "safe_observation",
        id,
        operation: "replace",
        object: observation.object,
        body: "Changed",
        expectedChecksum: observation.checksum,
      },
    });
    expect(replace.structuredContent).toHaveProperty("error.code", "SAFE_OBSERVATION_IMMUTABLE");
    await expect(
      framework.update("safe_observation", id, observation.object, "Changed", observation.checksum),
    ).rejects.toMatchObject({ code: "SAFE_OBSERVATION_IMMUTABLE" });
    const entityName = qualifiedName({ type: "safe_observation", id });
    await expect(
      addObservations(framework, { observations: [{ entityName, contents: ["Test amendment"] }] }),
    ).rejects.toMatchObject({ code: "SAFE_OBSERVATION_IMMUTABLE" });
    await expect(deleteEntities(framework, { entityNames: [entityName] })).rejects.toMatchObject({
      code: "GRAPH_CANONICAL_ENTITY",
    });
    await checkOldRecord();

    const revised = await framework.update(
      "safe_objective",
      objectiveId,
      { ...objective.object, metric: { ...metric, target: 3 } },
      objective.body,
      objective.checksum,
    );
    expect((await recordSafeObservation(framework, first)).receipt).toEqual(recordedFirst.receipt);
    await expect(
      recordSafeObservation(framework, { ...first, measuredValue: 4 }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(
      recordSafeObservation(framework, { ...first, requestId: "stale-objective-revision" }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    const latest = await recordSafeObservation(framework, {
      ...first,
      requestId: "measure-revised-target",
      observedAt: "2026-11-04T02:00:00Z",
      expectedObjectiveChecksum: revised.checksum,
    });
    expect(latest.observation.object.target.value).toBe(3);
    await checkOldRecord();
    expect(
      (await readSafeOutcomeHistory(framework, { objectiveId })).records.map(
        ({ target }) => target.value,
      ),
    ).toEqual([3, 2, 2]);
    expect((await readSafePiBoard(framework, { piId: pi })).records).toContainEqual(
      expect.objectContaining({ type: "safe_observation", id }),
    );
  });
});

test("rejects malformed measurements, missing and cross-project work, and ambiguous objectives", async () => {
  await withSafe(async ({ framework }) => {
    const { pi } = await seedPlanning(framework);
    const { queue } = await seedPlanning(framework, "other");
    const objectiveId = "active-outcome";
    const objective = await framework.create(
      "safe_objective",
      object(objectiveId, {
        kind: "outcome",
        metric: { unit: "percent", target: 1 },
        relations: { pi },
      }),
    );
    const input = {
      requestId: "measure-current-target",
      objectiveId,
      expectedObjectiveChecksum: objective.checksum,
      observedAt: "2026-11-04T02:00:00Z",
      measuredValue: 0,
      author: "Outcome owner",
      evidences: [evidence],
    } satisfies SafeRecordObservationRequest;
    for (const invalid of [
      { author: " " },
      { observedAt: "2026-11-04T02:00:00" },
      { observedAt: "2026-02-30T02:00:00-03:00" },
      { measuredValue: Number.POSITIVE_INFINITY },
      { evidences: [] },
      { evidences: [evidence, evidence] },
      { evidences: [{ ...evidence, source: { ...evidence.source, path: "../outside.md" } }] },
      { followUpWorkItemIds: ["work", "WORK"] },
    ]) {
      await expect(
        recordSafeObservation(framework, { ...input, ...invalid }),
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      });
    }
    await expect(
      recordSafeObservation(framework, { ...input, followUpWorkItemIds: [queue] }),
    ).rejects.toMatchObject({ code: "SAFE_RELATION_UNAVAILABLE" });
    await createTask(framework, {
      requestId: "new-cross-project-follow-up",
      name: "other-project-work",
      queueId: queue,
      title: "Work from another project",
      description: "Owned by the other project.",
      kind: "improvement",
    });
    await expect(
      recordSafeObservation(framework, { ...input, followUpWorkItemIds: ["other-project-work"] }),
    ).rejects.toMatchObject({ code: "SAFE_RELATION_PROJECT_MISMATCH" });
    const original = await readFile(path.join(framework.config.root, objective.path));
    await writeFile(
      path.join(framework.config.root, path.dirname(objective.path), "duplicate.md"),
      original,
    );
    await expect(recordSafeObservation(framework, input)).rejects.toMatchObject({
      code: "DUPLICATE_ID",
    });
    const history = await readSafeOutcomeHistory(framework, { objectiveId });
    expect(history).toMatchObject({
      complete: false,
      records: [],
      objective: { state: "ambiguous" },
    });
  });
});

test("reads canonical work on a scoped board without disclosing claims or inferring verification", async () => {
  await withSafe(async ({ framework }) => {
    const { pi, team, iteration, queue, project, portfolio, valueStream } =
      await seedPlanning(framework);
    await framework.create(
      "project_goal",
      object("goal", { relations: { project, partOf: null } }),
    );
    await framework.create(
      "safe_objective",
      object("portfolio-outcome", {
        kind: "outcome",
        relations: { portfolio, goals: ["goal"] },
      }),
    );
    await framework.create(
      "safe_objective",
      object("team-result", {
        kind: "key-result",
        metric: { unit: "hours", target: 2, actual: 5, direction: "at-most" },
        assessment: note,
        relations: { pi, team, parent: "portfolio-outcome" },
      }),
    );
    await framework.create(
      "safe_objective",
      object("uncommitted-objective", {
        kind: "pi-objective",
        commitment: "uncommitted",
        plannedBusinessValue: 5,
        actualBusinessValue: 0,
        assessment: note,
        relations: { pi, team },
      }),
    );
    await framework.create(
      "safe_risk",
      object("risk", { roam: "owned", owner: "Owner", relations: { pi } }),
    );
    await framework.create(
      "safe_capability",
      object("capability", { relations: { valueStream, goals: ["goal"] } }),
    );
    await createTask(framework, {
      requestId: "add-story",
      name: "story",
      queueId: queue,
      title: "Canonical story",
      description: "The canonical source remains responsible for lifecycle.",
      kind: "story",
    });
    await claimWork(framework, { requestId: "claim-story", id: "story", owner: "Story owner" });
    const before = completeWorkItem(await framework.get("work_item", "story"));
    const token = before.object.claim?.token;
    if (!token) throw new Error("Test requires a real claim");
    await framework.create(
      "safe_assignment",
      object("story-placement", {
        relations: { pi, team, iteration, workItem: "story", objectives: ["team-result"] },
        wsjf: scoring,
      }),
    );

    const board = await readSafePiBoard(framework, { piId: "PI-1" });
    expect(board.complete).toBe(true);
    expect(board.pi).toMatchObject({ id: pi, mode: "hybrid", state: "observed" });
    expect(board.records.find(({ id }) => id === "story-placement")).toMatchObject({
      scope: { piId: pi, teamId: team, projectIds: [project] },
      work: { id: "story", kind: "story", status: "planned", checksum: before.checksum },
    });
    expect(board.records.find(({ id }) => id === "team-result")).toMatchObject({
      level: "team",
      metric: { actual: 5, target: 2 },
      assessment: { by: note.by },
    });
    expect(board.records.find(({ id }) => id === "uncommitted-objective")).toMatchObject({
      commitment: "uncommitted",
      plannedBusinessValue: 5,
      actualBusinessValue: 0,
    });
    expect(board.records.find(({ id }) => id === "portfolio-outcome")).toMatchObject({
      level: "portfolio",
    });
    expect(JSON.stringify(board)).not.toContain(token);
    expect(JSON.stringify(board)).not.toContain("verification");
    const paged = await readSafeContext(framework, { projectId: project, limit: 2 });
    expect(paged).toMatchObject({ complete: true, page: { offset: 0, limit: 2, hasMore: true } });
    expect(paged.records).toHaveLength(2);
    const beyond = await readSafeContext(framework, {
      projectId: project,
      offset: Number.MAX_SAFE_INTEGER,
    });
    expect(beyond).toMatchObject({
      complete: true,
      records: [],
      page: { offset: Number.MAX_SAFE_INTEGER, hasMore: false },
    });
    expect((await validateSafe(framework, { piId: pi })).valid).toBe(true);
    expect((await framework.get("work_item", "story")).checksum).toBe(before.checksum);
  });
});

test("ranks only comparable active assignments, preserving unscored inputs and deterministic ties", async () => {
  await withSafe(async ({ framework }) => {
    const { pi, project } = await seedPlanning(framework);
    for (const [id, wsjf] of [
      ["bravo", scoring],
      ["alpha", scoring],
      ["zulu", { ...scoring, jobSize: 2 }],
      ["different", { ...scoring, cohort: "other" }],
      ["missing", { cohort: scoring.cohort, businessValue: 8 }],
      ["unassigned-score", undefined],
    ] as const) {
      await addFeature(framework, id, project);
      await framework.create(
        "safe_assignment",
        object(`placed-${id}`, {
          relations: { pi, feature: id },
          ...(wsjf === undefined ? {} : { wsjf }),
        }),
      );
    }
    const result = await rankSafeWsjf(framework, { piId: pi, cohort: scoring.cohort });
    expect(result.provisional).toBe(false);
    expect(
      result.records.map(({ target, score, rank, reason }) => [target.id, score, rank, reason]),
    ).toEqual([
      ["zulu", 9, 1, undefined],
      ["alpha", 6, 2, undefined],
      ["bravo", 6, 3, undefined],
      ["missing", null, null, "inputs-incomplete"],
      ["unassigned-score", null, null, "cohort-unspecified"],
    ]);
    const page = await rankSafeWsjf(framework, {
      piId: pi,
      cohort: scoring.cohort,
      offset: 2,
      limit: 1,
    });
    expect(page.records.map(({ rank }) => rank)).toEqual([3]);
    expect(page.page.hasMore).toBe(true);
  });
});

test("reports wrong typed references, cross-scope placement, iterations, duplicate targets and outcome cycles", async () => {
  await withSafe(async ({ framework }) => {
    const first = await seedPlanning(framework, "first");
    const second = await seedPlanning(framework, "second");
    const { pi, art, project } = first;
    await addFeature(framework, "foreign-feature", second.project);
    await framework.create(
      "safe_assignment",
      object("cross-scope", {
        relations: {
          pi,
          iteration: second.iteration,
          team: second.team,
          feature: "foreign-feature",
        },
        wsjf: scoring,
      }),
    );
    await framework.create(
      "safe_assignment",
      object("duplicate", {
        relations: { pi, feature: "foreign-feature" },
        wsjf: scoring,
      }),
    );
    await framework.create(
      "safe_assignment",
      object("wrong-type", {
        relations: { pi, feature: second.project },
      }),
    );
    await framework.create(
      "safe_iteration",
      object("late-iteration", {
        startsOn: "2027-01-08",
        endsOn: "2027-01-19",
        relations: { pi },
      }),
    );
    await framework.create(
      "safe_objective",
      object("cycle-a", {
        kind: "outcome",
        relations: { pi, parent: "cycle-b" },
      }),
    );
    await framework.create(
      "safe_objective",
      object("cycle-b", {
        kind: "outcome",
        relations: { art, parent: "cycle-a" },
      }),
    );
    const result = await validateSafe(framework, { projectId: project });
    expect(result).toMatchObject({ complete: false, valid: false });
    expect(result.findings.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "SAFE_PROJECT_MISMATCH",
        "SAFE_ITERATION_PI_MISMATCH",
        "SAFE_TEAM_ART_MISMATCH",
        "SAFE_ASSIGNMENT_DUPLICATE",
        "SAFE_TARGET_TYPE",
        "SAFE_ITERATION_DATES",
        "SAFE_OBJECTIVE_PARENT_SCOPE",
        "SAFE_OBJECTIVE_CYCLE",
      ]),
    );
    const ranking = await rankSafeWsjf(framework, { piId: pi, cohort: scoring.cohort });
    expect(ranking.provisional).toBe(true);
    expect(ranking.records.every(({ rank }) => rank === null)).toBe(true);
  });
});

test("keeps truncated, ambiguous and partial observations explicit", async () => {
  await withSafe(async ({ framework }) => {
    const { pi } = await seedPlanning(framework);
    const truncated = await readSafePiBoard(framework, { piId: pi, maxScan: 1 });
    expect(truncated).toMatchObject({
      pi: { state: "unobserved" },
      complete: false,
      scan: { inspected: 1, complete: false },
      sourceIssues: [expect.objectContaining({ code: "SAFE_SCAN_LIMIT" })],
    });
    if (!framework.sourceGraph) throw new Error("Test needs a source graph");
    const snapshot = await framework.sourceGraph();
    const host = Object.create(framework) as ObjectFacade;
    const observedPi = snapshot.nodes.find((entry) => entry.type === "safe_pi");
    const project = snapshot.nodes.find((entry) => entry.type === "project");
    if (!observedPi || !project) throw new Error("Missing fixture sources");
    Object.defineProperty(host, "sourceGraph", {
      value: async () => ({
        ...snapshot,
        complete: false,
        issues: [{ code: "VALIDATION", message: "secret-value" }],
        nodes: [
          ...snapshot.nodes.filter(({ type }) => type !== "project"),
          { ...project, partial: true },
          { ...observedPi, source: { ...observedPi.source, path: "duplicate.md" } },
        ],
      }),
    });

    const duplicate = await readSafePiBoard(host, { piId: pi });
    const partial = await readSafeContext(host, { projectId: project.id });
    const validation = await validateSafe(host, {});
    expect(duplicate.pi).toMatchObject({ state: "ambiguous" });
    expect(partial.project).toMatchObject({ state: "partial" });
    expect(validation).toMatchObject({ complete: false, valid: null, scan: { complete: false } });
    expect(JSON.stringify(validation)).not.toContain("secret-value");
    await expect(readSafePiBoard(host, { piId: "../pi" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });
});

test("rejects invalid calendar dates, scoring denominators, ROAM commitments and objectives", () => {
  const timestamps = { createdAt: new Date(0), updatedAt: new Date(0) };
  const iteration = object("iteration", { ...dates, ...timestamps, relations: { pi: "pi" } });
  const assignment = object("assignment", {
    ...timestamps,
    relations: { pi: "pi", feature: "feature" },
    wsjf: scoring,
  });
  const risk = object("risk", { ...timestamps, roam: "owned", relations: { pi: "pi" } });
  const result = object("result", {
    ...timestamps,
    kind: "key-result",
    relations: { pi: "pi", parent: "outcome" },
    metric: { unit: "seconds", target: 6, actual: 5 },
  });
  const readIteration = Schema.decodeUnknownSync(SafeIterationSchema);
  const readAssignment = Schema.decodeUnknownSync(SafeAssignmentSchema);
  const readRisk = Schema.decodeUnknownSync(SafeRiskSchema);
  const readResult = Schema.decodeUnknownSync(SafeObjectiveSchema);
  expect(readIteration(iteration).startsOn).toBe(dates.startsOn);
  expect(readAssignment(assignment).wsjf?.jobSize).toBe(3);
  expect(readRisk({ ...risk, owner: "Owner" }).owner).toBe("Owner");
  expect(readResult({ ...result, assessment: note }).metric?.actual).toBe(5);
  expect(() => readIteration({ ...iteration, startsOn: "2026-11-31" })).toThrow(
    "real calendar date",
  );
  expect(() => readIteration({ ...iteration, endsOn: "2026-10-12" })).toThrow("start date");
  expect(() =>
    readAssignment({
      ...assignment,
      relations: { pi: "pi", feature: "feature", workItem: "work" },
    }),
  ).toThrow("exactly one");
  expect(() => readAssignment({ ...assignment, wsjf: { ...scoring, jobSize: 0 } })).toThrow();
  expect(() => readRisk(risk)).toThrow("requires an owner");
  expect(() => readResult(result)).toThrow("requires an author");
});

test("can inspect source-list-only hosts with conservative completeness", async () => {
  await withSafe(async ({ framework }) => {
    const { pi } = await seedPlanning(framework);
    const host = Object.create(framework) as ObjectFacade;
    Object.defineProperties(host, {
      sourceGraph: { value: undefined },
      list: { value: framework.list.bind(framework) },
    });
    expect(await readSafePiBoard(host, { piId: pi })).toMatchObject({
      complete: true,
      pi: { state: "observed" },
    });
    expect(await readSafePiBoard(host, { piId: pi, maxScan: 1 })).toMatchObject({
      complete: false,
      pi: { state: "unobserved" },
      sourceIssues: [expect.objectContaining({ code: "SAFE_SCAN_LIMIT" })],
    });
  });
});
