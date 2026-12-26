import { expect, test } from "bun:test";
import { memoryObject, memoryRelations } from "../../../test/helpers/memory-fixture.ts";
import {
  binding,
  decision,
  evidence,
  fieldsObject,
  legacy,
  review,
  withObjectFieldsClient,
} from "../../../test/helpers/object-fields-fixture.ts";
import { coreDefinitions, createCoreRegistry } from "../../registry.ts";

const relations: Record<string, Record<string, unknown>> = {
  project: { partOf: null },
  project_goal: { project: "p", partOf: null },
  prr: { project: "p", partOf: null, dependsOn: [] },
  feature: { project: "p", commitment: { goals: [] } },
  scenario: { project: "p", partOf: null, dependsOn: [], commitment: { features: [] } },
  scenario_acceptance_criteria: { scenario: "s", dependsOn: [] },
  experiment: { project: "p" },
  experiment_run: { experiment: "trial" },
  adr: { partOf: null, dependsOn: [], commitment: { scenarios: [] } },
  contract: { partOf: null, dependsOn: [], commitsTo: [] },
  interface: { partOf: null, dependsOn: [], usedBy: [], commitsTo: [] },
  entity: { partOf: null, dependsOn: [], usedBy: [], usedIn: [], commitsTo: [] },
  unit_test: { partOf: null, dependsOn: [], relatesTo: [], commitsTo: [] },
  scenario_test: { partOf: null, dependsOn: [], relatesTo: [], commitsTo: [] },
  acceptance_test: { partOf: null, dependsOn: [], commitsTo: [] },
  memory: memoryRelations(),
  work_item: { parent: null, dependencies: [] },
  // planning_scope/planning_phase schemas declare no relations field, so
  // they intentionally have no entry here (see domainObject).
  planning_milestone: { dependencies: [] },
  planning_sync_point: { dependencies: [] },
  task_queue: { project: "p" },
  safe_portfolio: { projects: ["p"] },
  safe_value_stream: { portfolio: "portfolio" },
  safe_art: { valueStream: "stream", project: "p" },
  safe_team: { art: "art" },
  safe_pi: { art: "art" },
  safe_iteration: { pi: "pi" },
  safe_objective: { pi: "pi" },
  safe_observation: { objective: "objective" },
  safe_risk: { pi: "pi" },
  safe_assignment: { pi: "pi", feature: "feature" },
  safe_capability: { valueStream: "stream" },
};
const procedure = {
  setup: "Start with a stable test fixture.",
  protocol: ["Observe the fixture output."],
  acceptanceCriteria: [{ id: "stable-output", text: "The fixture output is stable." }],
};
function domainObject(type: string) {
  switch (type) {
    case "prr":
      return fieldsObject("prr", {
        requirements: {
          scope: "Keep requirements separate from common fields",
          status: "proposed",
        },
      });
    case "experiment":
      return fieldsObject(type, { procedure });
    case "experiment_run":
      return fieldsObject(type, {
        procedure,
        runAt: "2026-11-25T10:00:00Z",
        report: "The outputs matched.",
        verdict: "passed",
        criterionResults: [{ criterionId: "stable-output", status: "passed" }],
      });
    case "memory":
      return memoryObject();
    case "task_queue":
      return fieldsObject("task_queue", { status: "active" });
    case "work_item":
      return fieldsObject("work_item", {
        outcome: "Keep common fields independent from work progress",
        acceptance: [],
        status: "planned",
        nextAction: "Inspect common fields",
        blockers: [],
        verification: { state: "pending" },
        checkpoints: [],
      });
    case "planning_scope":
    case "planning_phase": {
      // No relations field in these schemas: drop the fixture default.
      const { relations: _, ...object } = fieldsObject(type, {
        outcome: "Keep common fields independent from work progress",
        acceptance: [],
        status: "planned",
        nextAction: "Inspect common fields",
        blockers: [],
        verification: { state: "pending" },
        checkpoints: [],
      });
      return object;
    }
    case "planning_milestone":
      return fieldsObject(type, {
        outcome: "Keep common fields independent from work progress",
        acceptance: [],
        status: "planned",
        nextAction: "Inspect common fields",
        blockers: [],
        verification: { state: "pending" },
        checkpoints: [],
      });
    case "planning_sync_point":
      return fieldsObject(type, {
        outcome: "Keep common fields independent from work progress",
        acceptance: [],
        status: "planned",
        nextAction: "Inspect common fields",
        blockers: [],
        verification: { state: "pending" },
        checkpoints: [],
        policy: "all",
        readinessInputs: [],
      });
    case "safe_value_stream":
      return fieldsObject(type, { kind: "development" });
    case "safe_pi":
      return fieldsObject(type, {
        mode: "core",
        startsOn: "2026-11-02",
        endsOn: "2027-01-08",
      });
    case "safe_iteration":
      return fieldsObject(type, {
        startsOn: "2026-11-02",
        endsOn: "2026-11-13",
      });
    case "safe_objective":
      return fieldsObject(type, { kind: "pi-objective", commitment: "uncommitted" });
    case "safe_observation":
      return fieldsObject(type, {
        measuredValue: 0,
        observedAt: "2026-11-05T17:30:00Z",
        author: "Outcome owner",
        objectiveChecksum: "a".repeat(64),
        target: { value: 2, unit: "hours" },
        evidences: [evidence],
      });
    case "safe_risk":
      return fieldsObject(type, { roam: "untriaged" });
    default:
      return fieldsObject();
  }
}
const opaque = {
  ...legacy,
  decision: { status: "custom-label" },
  fileBindings: "not an array",
  evidences: false,
  reviews: { arbitrary: true },
  requirements: { scope: "Custom metadata", status: "arbitrary" },
};

// Observations require typed evidence and use an append-only workflow.
test.each(
  coreDefinitions.filter(({ name }) => name !== "safe_observation").map(({ name }) => name),
)("%s CRUD preserves unrestricted metadata without acquiring top-level fields", async (type) => {
  await withObjectFieldsClient(async ({ framework }) => {
    if (type === "task_queue")
      await framework.create("project", fieldsObject("project", { id: "p", name: "p" }));
    const input = {
      ...domainObject(type),
      metadata: opaque,
      ...(relations[type] ? { relations: relations[type] } : {}),
    };
    const created = await framework.create(type, input, "Body");
    const updated = await framework.update(
      type,
      created.object.id,
      { ...created.object, title: "Changed" },
      created.body,
      created.checksum,
    );
    expect(updated.object.metadata).toEqual(opaque);
    for (const key of ["decision", "fileBindings", "evidences", "reviews"]) {
      expect(Object.hasOwn(created.object, key)).toBe(false);
      expect(Object.hasOwn(updated.object, key)).toBe(false);
    }
  });
});

test("ADR top-level fields round-trip separately from opaque metadata", () => {
  const registry = createCoreRegistry();
  const input = {
    ...fieldsObject(),
    metadata: opaque,
    decision,
    evidences: [evidence],
    reviews: [review],
    fileBindings: [],
  };
  expect(registry.encode("adr", input)).toEqual(input);
});

test("direct observation creation guards the target and a deleted observation can be restored unchanged", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const objective = await framework.create(
      "safe_objective",
      fieldsObject("safe_objective", {
        id: "objective",
        kind: "outcome",
        metric: { target: 2, unit: "hours" },
        relations: { pi: "pi" },
      }),
    );
    const input = {
      ...domainObject("safe_observation"),
      metadata: opaque,
      relations: relations.safe_observation,
      objectiveChecksum: objective.checksum,
    };
    await expect(
      framework.create("safe_observation", { ...input, target: { value: 3, unit: "hours" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const created = await framework.create("safe_observation", input);
    expect(created.object).toMatchObject({ metadata: opaque, evidences: [evidence] });
    const type = "safe_observation";
    const id = created.object.id;
    expect(await framework.delete(type, id, created.checksum)).toMatchObject({ deleted: true });
    await expect(framework.get(type, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const [hidden] = (await framework.list(type, { visibility: "hidden" })).objects;
    if (!hidden) throw new Error("The observation is not in the hidden inventory.");
    const restored = await client.callTool({
      name: "objects_undelete",
      arguments: { type, id, expectedChecksum: hidden.checksum },
    });
    expect(restored.isError).not.toBe(true);
    expect((await framework.get(type, id)).object).toMatchObject({
      metadata: opaque,
      evidences: [evidence],
      deletedAt: null,
    });
  });
});

test.each(coreDefinitions.map((definition) => definition.name))(
  "%s validates common optional top-level fields independently of metadata",
  (type) => {
    const registry = createCoreRegistry();
    const input = {
      ...domainObject(type),
      metadata: opaque,
      ...(relations[type] ? { relations: relations[type] } : {}),
      fileBindings: [binding],
      evidences: [evidence],
      reviews: [review],
    };
    expect(registry.encode(type, input)).toEqual(input);
    for (const fields of [
      { fileBindings: "opaque" },
      { evidences: [evidence, evidence] },
      { reviews: [{ ...review, reviewedAt: "invalid" }] },
    ])
      expect(() => registry.decode(type, { ...input, ...fields })).toThrow();
  },
);

test.each(
  coreDefinitions
    .filter((definition) => definition.name !== "adr")
    .map((definition) => definition.name),
)("%s rejects an ADR decision block while preserving metadata.decision", (type) => {
  const registry = createCoreRegistry();
  const input = {
    ...domainObject(type),
    metadata: opaque,
    ...(relations[type] ? { relations: relations[type] } : {}),
  };
  expect(registry.decode(type, input).metadata).toEqual(opaque);
  expect(() => registry.decode(type, { ...input, decision })).toThrow();
});

test("a SAFe risk rationale round-trips separately from metadata.decision", () => {
  const registry = createCoreRegistry();
  const input = {
    ...domainObject("safe_risk"),
    metadata: opaque,
    relations: relations.safe_risk,
    roam: "accepted",
    decision: "The remaining risk is acceptable until the next review.",
  };
  expect(registry.encode("safe_risk", input)).toEqual(input);
});

test("the application advertises fields tools instead of aliases for metadata tools", async () => {
  await withObjectFieldsClient(async ({ client }) => {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    expect(names).toContain("objects_fields_get");
    expect(names).toContain("objects_fields_update");
    expect(names).not.toContain("objects_metadata_get");
    expect(names).not.toContain("objects_metadata_update");
  });
});
