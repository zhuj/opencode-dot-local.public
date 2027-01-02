import { afterEach, describe, expect, test } from "bun:test";
import {
  base,
  fixture,
  project,
  releaseRelationsFixture,
} from "../../../../test/helpers/relations-fixture.ts";
import { createCoreRegistry } from "../../../registry.ts";

afterEach(releaseRelationsFixture);

const procedure = {
  setup: "Start with an empty local draft store.",
  protocol: ["Edit a draft offline.", "Restart the application."],
  acceptanceCriteria: [
    { id: "content", text: "Draft content is retained." },
    { id: "cursor", text: "The cursor position is restored." },
  ],
};

const definition = {
  ...base("draft-recovery", "Draft recovery experiment"),
  procedure,
  relations: { project: "p-1" },
};

const failedRun = {
  ...base("initial-run", "Initial run"),
  relations: { experiment: definition.id },
  procedure,
  runAt: "2026-11-25T09:15:00+01:00",
  report: "## Observation\n\nThe draft was empty after restarting.",
  verdict: "failed",
  criterionResults: [
    { criterionId: "content", status: "failed", note: "Draft was empty." },
    { criterionId: "cursor", status: "not-assessed" },
  ],
};

describe("Structree experiments", () => {
  test("stores separate runs with authored reports and preserves snapshots across definition edits", async () => {
    const { framework } = await fixture();
    await framework.create("project", project("p-1"));
    const experiment = await framework.create("experiment", definition);
    const initial = await framework.create("experiment_run", failedRun);

    const revisedProcedure = {
      ...procedure,
      setup: "Start with a populated local draft store.",
      protocol: [...procedure.protocol, "Reopen the existing draft."],
      acceptanceCriteria: [{ id: "content", text: "Previously saved drafts are retained." }],
    };
    const revised = await framework.update(
      "experiment",
      definition.id,
      { ...experiment.object, procedure: revisedProcedure },
      experiment.body,
      experiment.checksum,
    );
    const abortedRun = {
      ...failedRun,
      ...base("rerun", "Rerun"),
      procedure: revisedProcedure,
      runAt: "2026-11-25T13:30:00Z",
      report: "## Observation\n\nStopped before restart.",
      verdict: "aborted",
      criterionResults: [{ criterionId: "content", status: "not-assessed" }],
    };
    const rerun = await framework.create("experiment_run", abortedRun);

    expect(experiment.path).toMatch(/experiments\/draft-recovery\.md$/u);
    expect(initial.path).toMatch(/experiment-runs\/initial-run\.md$/u);
    expect(rerun.path).toMatch(/experiment-runs\/rerun\.md$/u);
    expect(revised.object).toHaveProperty("procedure", revisedProcedure);
    expect((await framework.get("experiment_run", failedRun.id)).object).toMatchObject(failedRun);
    expect((await framework.get("experiment_run", abortedRun.id)).object).toMatchObject(abortedRun);
  });

  test("round-trips a complete passing run through the registry", () => {
    const registry = createCoreRegistry();
    const passingRun = {
      ...failedRun,
      verdict: "passed",
      criterionResults: [
        { criterionId: "cursor", status: "passed" },
        { criterionId: "content", status: "passed" },
      ],
    };
    const encoded = registry.encode("experiment_run", passingRun);
    expect(registry.decode("experiment_run", encoded)).toEqual(passingRun);
  });

  test("accepts partial assessment in an inconclusive run", () => {
    const registry = createCoreRegistry();
    const inconclusive = { ...failedRun, verdict: "inconclusive" };
    const encoded = registry.encode("experiment_run", inconclusive);
    expect(registry.decode("experiment_run", encoded)).toEqual(inconclusive);
  });

  test.each([
    ["missing owning project", {}],
    ["duplicate goal identities", { project: "p-1", goals: ["g-1", "G-1"] }],
    [
      "more than 50 feature links",
      { project: "p-1", features: Array.from({ length: 51 }, (_, index) => `feature-${index}`) },
    ],
  ])("rejects experiment relations with %s", (_label, relations) => {
    const registry = createCoreRegistry();
    const valid = registry.encode("experiment", definition);
    expect(() => registry.decode("experiment", { ...valid, relations })).toThrow();
  });

  test.each([
    ["blank setup", { setup: " \n\t" }],
    ["empty protocol", { protocol: [] }],
    ["blank protocol step", { protocol: ["\t"] }],
    ["empty criteria", { acceptanceCriteria: [] }],
    [
      "duplicate criterion identifier",
      { acceptanceCriteria: [...procedure.acceptanceCriteria, { id: "content", text: "Again" }] },
    ],
    ["noncanonical criterion identifier", { acceptanceCriteria: [{ id: "Content", text: "A" }] }],
    ["nonportable criterion identifier", { acceptanceCriteria: [{ id: "../content", text: "A" }] }],
  ])("rejects definitions with %s", (_label, fields) => {
    const registry = createCoreRegistry();
    const valid = registry.encode("experiment", definition);
    expect(() =>
      registry.decode("experiment", { ...valid, procedure: { ...procedure, ...fields } }),
    ).toThrow();
  });

  test.each([
    [
      "missing criterion result",
      { criterionResults: [{ criterionId: "content", status: "failed" }] },
    ],
    [
      "duplicate result identifier",
      {
        criterionResults: [
          { criterionId: "content", status: "failed" },
          { criterionId: "content", status: "not-assessed" },
        ],
      },
    ],
    [
      "unknown result identifier",
      {
        criterionResults: [
          { criterionId: "content", status: "failed" },
          { criterionId: "unknown", status: "not-assessed" },
        ],
      },
    ],
    ["passing verdict with incomplete results", { verdict: "passed" }],
    [
      "failing verdict with no failed criterion",
      {
        criterionResults: [
          { criterionId: "content", status: "passed" },
          { criterionId: "cursor", status: "not-assessed" },
        ],
      },
    ],
    ["missing timestamp offset", { runAt: "2026-11-25T09:15:00" }],
    ["blank report", { report: " \n" }],
    ["missing owning experiment", { relations: {} }],
  ])("rejects runs with %s", (_label, fields) => {
    const registry = createCoreRegistry();
    const valid = registry.encode("experiment_run", failedRun);
    expect(() => registry.decode("experiment_run", { ...valid, ...fields })).toThrow();
  });
});
