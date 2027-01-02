import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { isolatedHomeTest } from "../../../../test/helpers/isolated-home.ts";
import {
  fieldsObject,
  timestamp,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectFramework } from "../../../lib/framework.ts";
import { checksum } from "../../../lib/vault/checksums.ts";
import { planProgress } from "../../progress/mutations.ts";
import type { WorkItem } from "../../progress/schemas.ts";
import { type CompleteWorkItem, completeWorkItem } from "../../progress/source.ts";
import type { VerificationObservation } from "../contracts.ts";
import { registerWorkflowOperationTools } from "../operations-mcp.ts";
import { withIntentRefs } from "../traceability.ts";
import { registerTraceabilityTools } from "../traceability-mcp.ts";
import {
  appendVerificationObservation,
  assessVerification,
  criterionContractRevision,
  guardVerificationCriteria,
  withAcceptanceItems,
} from "../verification.ts";

const inputText = "export const answer = 42;\n";
const passedResult = "The focused check passed.\n";

async function saveWork(
  framework: ObjectFramework,
  stored: CompleteWorkItem,
  item: WorkItem,
): Promise<CompleteWorkItem> {
  return completeWorkItem(
    await framework.update("work_item", item.id, item, stored.body, stored.checksum),
  );
}

async function prepare(framework: ObjectFramework, directory: string): Promise<CompleteWorkItem> {
  await writeFile(path.join(directory, "subject.ts"), inputText);
  await writeFile(path.join(directory, "check-result.txt"), passedResult);
  const planned = await planProgress(framework, {
    title: "Verify a resumable outcome",
    outcome: "Preserve criterion identities and source evidence",
    acceptance: ["First condition", "Second condition"],
  });
  const stored = completeWorkItem(await framework.get("work_item", planned.id));
  return saveWork(
    framework,
    stored,
    withAcceptanceItems(
      stored.object,
      [
        { id: "first", text: "First condition" },
        { id: "second", text: "Second condition" },
      ],
      "convert",
    ),
  );
}

function observation(
  item: WorkItem,
  overrides: Partial<VerificationObservation> = {},
): VerificationObservation {
  return {
    id: "run-1",
    recordedAt: timestamp,
    kind: "observed",
    state: "passed",
    criteria: (item.acceptanceItems ?? []).map((criterion) => ({
      type: "work_acceptance",
      id: criterion.id,
      revision: criterion.revision,
    })),
    provenance: {
      command: "bun test focused.test.ts",
      workingTree: "dirty",
      commit: "same-commit",
      inputsComplete: true,
      inputs: [{ root: "project", path: "subject.ts", checksum: checksum(inputText) }],
    },
    artifacts: [{ root: "project", path: "check-result.txt", checksum: checksum(passedResult) }],
    ...overrides,
  };
}

test("explicit acceptance conversion and reordering preserve identity; edits only stale the changed criterion", async () => {
  await withObjectFieldsClient(
    async ({ framework, directory }) => {
      let stored = await prepare(framework, directory);
      stored = await saveWork(
        framework,
        stored,
        appendVerificationObservation(stored.object, observation(stored.object)),
      );
      expect(
        (await assessVerification(framework, stored.object.id, { projectRoot: directory }))
          .currentPassingSupport,
      ).toBe(true);
      const original = stored.object.acceptanceItems!;
      stored = await saveWork(
        framework,
        stored,
        withAcceptanceItems(stored.object, [
          { id: "second", text: "Second condition" },
          { id: "first", text: "First condition" },
        ]),
      );
      expect(stored.object.acceptanceItems?.map((criterion) => criterion.revision)).toEqual(
        [...original].reverse().map((criterion) => criterion.revision),
      );
      expect(
        (await assessVerification(framework, stored.object.id, { projectRoot: directory }))
          .currentPassingSupport,
      ).toBe(true);
      stored = await saveWork(
        framework,
        stored,
        withAcceptanceItems(stored.object, [
          { id: "second", text: "Second condition revised" },
          { id: "first", text: "First condition" },
        ]),
      );
      const changed = await assessVerification(framework, stored.object.id, {
        projectRoot: directory,
      });
      expect(changed.criteria.find((criterion) => criterion.id === "second")).toMatchObject({
        freshness: "stale",
        state: "passed",
      });
      expect(changed.criteria.find((criterion) => criterion.id === "first")).toMatchObject({
        freshness: "current",
        state: "passed",
      });
      expect(changed.currentPassingSupport).toBe(false);
      expect(stored.object.verificationObservations).toHaveLength(1);
    },
    undefined,
    undefined,
    { checksumGuard: true },
  );
});

test("legacy string acceptance stays readable and cannot be silently rebound during conversion", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const planned = await planProgress(framework, {
      title: "Legacy task",
      outcome: "Keep authored conditions",
      acceptance: ["A", "B"],
    });
    const stored = completeWorkItem(await framework.get("work_item", planned.id));
    expect(stored.object).not.toHaveProperty("acceptanceItems");
    expect(() =>
      withAcceptanceItems(
        stored.object,
        [
          { id: "a", text: "B" },
          { id: "b", text: "A" },
        ],
        "convert",
      ),
    ).toThrow("Conversion assigns identities");
    const result = await assessVerification(framework, planned.id, { projectRoot: directory });
    expect(result.currentPassingSupport).toBe(false);
    expect(
      result.diagnostics.some((diagnostic) => diagnostic.code === "LEGACY_ACCEPTANCE_UNIDENTIFIED"),
    ).toBe(true);
    expect((await framework.get("work_item", planned.id)).checksum).toBe(stored.checksum);
  });
});

test("exact dirty-tree content is scoped; unchanged commits do not hide changed declared inputs", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    let stored = await prepare(framework, directory);
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, observation(stored.object)),
    );
    await writeFile(
      path.join(directory, "unrelated.ts"),
      "A file outside the declared check scope changed.",
    );
    const stillCurrent = await assessVerification(framework, stored.object.id, {
      projectRoot: directory,
    });
    expect(stillCurrent.currentPassingSupport).toBe(true);
    expect(stillCurrent.acceptanceEstablished).toBe(false);
    expect(stillCurrent.executionIndependentlyVerified).toBe(false);
    await writeFile(path.join(directory, "subject.ts"), "export const answer = 0;\n");
    const changed = await assessVerification(framework, stored.object.id, {
      projectRoot: directory,
    });
    expect(changed.criteria[0]).toMatchObject({ freshness: "stale", state: "passed" });
    expect(changed.criteria[0]?.reasons.some((reason) => reason.code === "INPUT_CHANGED")).toBe(
      true,
    );
    expect(changed.currentPassingSupport).toBe(false);
    expect((await framework.get("work_item", stored.object.id)).checksum).toBe(stored.checksum);
  });
});

const incompleteCases: readonly [
  string,
  (item: VerificationObservation) => VerificationObservation,
  string,
][] = [
  [
    "commit without content",
    (item) => ({ ...item, provenance: { ...item.provenance, inputs: [] } }),
    "INCOMPLETE_INPUT_PROVENANCE",
  ],
  [
    "incomplete declared scope",
    (item) => ({ ...item, provenance: { ...item.provenance, inputsComplete: false } }),
    "INCOMPLETE_INPUT_PROVENANCE",
  ],
  ["authored assertion", (item) => ({ ...item, kind: "asserted" }), "AUTHORED_ASSERTION"],
  [
    "no execution provenance",
    (item) => ({
      ...item,
      provenance: {
        workingTree: "dirty",
        commit: "same-commit",
        inputsComplete: true,
        inputs: item.provenance.inputs,
      },
    }),
    "EXECUTION_PROVENANCE_MISSING",
  ],
  [
    "no result artifact fingerprint",
    (item) => ({ ...item, artifacts: [{ root: "project", path: "check-result.txt" }] }),
    "ARTIFACT_CHECKSUM_MISSING",
  ],
];
test.each(incompleteCases)("%s yields unknown support", async (_name, alter, reason) => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    let stored = await prepare(framework, directory);
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, alter(observation(stored.object))),
    );
    const assessment = await assessVerification(framework, stored.object.id, {
      projectRoot: directory,
    });
    expect(assessment.currentPassingSupport).toBe(false);
    expect(assessment.criteria[0]?.freshness).toBe("unknown");
    expect(assessment.criteria[0]?.reasons.some((finding) => finding.code === reason)).toBe(true);
  });
});

test("canonical criterion revisions exclude bookkeeping but include the accepted contract body", async () => {
  await withObjectFieldsClient(
    async ({ framework, directory }) => {
      let stored = await prepare(framework, directory);
      let target = await framework.create(
        "scenario_acceptance_criteria",
        fieldsObject("scenario_acceptance_criteria", {
          id: "canonical",
          name: "canonical",
          title: "Resume safely",
          description: "Preserve saved answers",
          relations: { scenario: "discovery", dependsOn: [] },
        }),
        "Recover earlier answers before asking new questions.",
      );
      stored = await saveWork(
        framework,
        stored,
        withIntentRefs(withAcceptanceItems(stored.object, []), [
          {
            id: "criterion-link",
            role: "implements",
            target: { type: "scenario_acceptance_criteria", id: target.object.id },
          },
        ]),
      );
      const scoped = observation(stored.object, {
        criteria: [
          {
            type: "scenario_acceptance_criteria",
            id: target.object.id,
            revision: criterionContractRevision(target),
          },
        ],
      });
      await guardVerificationCriteria(framework, stored.object, scoped);
      stored = await saveWork(
        framework,
        stored,
        appendVerificationObservation(stored.object, scoped),
      );
      expect(
        (await assessVerification(framework, stored.object.id, { projectRoot: directory }))
          .currentPassingSupport,
      ).toBe(true);
      target = await framework.update(
        target.type,
        target.object.id,
        {
          ...target.object,
          updatedAt: new Date("2026-11-06T12:00:00Z"),
          evidences: [
            {
              id: "citation",
              kind: "test-result",
              source: { root: "project", path: "check-result.txt" },
              description: "An extra historical citation",
            },
          ],
        },
        target.body,
        target.checksum,
      );
      expect(criterionContractRevision(target)).toBe(scoped.criteria[0]!.revision);
      expect(
        (await assessVerification(framework, stored.object.id, { projectRoot: directory }))
          .currentPassingSupport,
      ).toBe(true);
      target = await framework.update(
        target.type,
        target.object.id,
        target.object,
        "Recover earlier answers and preserve unresolved contradictions.",
        target.checksum,
      );
      const changed = await assessVerification(framework, stored.object.id, {
        projectRoot: directory,
      });
      expect(changed.criteria[0]).toMatchObject({
        freshness: "stale",
        state: "passed",
        source: { checksum: target.checksum },
      });
      await expect(
        guardVerificationCriteria(framework, stored.object, scoped),
      ).rejects.toMatchObject({ code: "CRITERION_REVISION_CONFLICT" });
      expect((await framework.get("work_item", stored.object.id)).object).toHaveProperty(
        "verificationObservations.0.state",
        "passed",
      );
    },
    undefined,
    undefined,
    { checksumGuard: true },
  );
});

test("later failures supersede passing support while historical entries remain immutable and retrievable", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    let stored = await prepare(framework, directory);
    const passing = observation(stored.object);
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, passing),
    );
    expect(appendVerificationObservation(stored.object, passing)).toBe(stored.object);
    expect(() =>
      appendVerificationObservation(stored.object, { ...passing, state: "failed" }),
    ).toThrow("An observation ID already names");
    await writeFile(path.join(directory, "failure.txt"), "The later check failed.\n");
    const failing = observation(stored.object, {
      id: "run-2",
      state: "failed",
      artifacts: [
        { root: "project", path: "failure.txt", checksum: checksum("The later check failed.\n") },
      ],
    });
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, failing),
    );
    const report = await assessVerification(framework, stored.object.id, {
      projectRoot: directory,
    });
    expect(report.observations.map((item) => item.state)).toEqual(["passed", "failed"]);
    expect(report.criteria[0]).toMatchObject({
      observationId: "run-2",
      state: "failed",
      freshness: "current",
    });
    expect(report.currentPassingSupport).toBe(false);
    expect((await framework.get("work_item", stored.object.id)).object).toHaveProperty(
      "verificationObservations.length",
      2,
    );
  });
});

test("history and file bounds disclose unknown support rather than discarding qualifying limits", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    let stored = await prepare(framework, directory);
    const whole = observation(stored.object);
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, { ...whole, criteria: [whole.criteria[0]!] }),
    );
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, {
        ...whole,
        id: "run-2",
        criteria: [whole.criteria[1]!],
      }),
    );
    const window = await assessVerification(framework, stored.object.id, {
      projectRoot: directory,
      observationLimit: 1,
    });
    expect(window.history).toMatchObject({ total: 2, inspected: 1, omitted: 1, offset: 1 });
    expect(window.criteria.find((criterion) => criterion.id === "first")?.freshness).toBe(
      "unknown",
    );
    expect(window.currentPassingSupport).toBe(false);
    const boundedFiles = await assessVerification(framework, stored.object.id, {
      projectRoot: directory,
      maxFiles: 1,
    });
    expect(boundedFiles.currentPassingSupport).toBe(false);
    expect(
      boundedFiles.criteria[0]?.reasons.some((reason) => reason.code === "ARTIFACT_OMITTED"),
    ).toBe(true);
    const unconfigured = await assessVerification(framework, stored.object.id);
    expect(unconfigured.criteria[0]?.freshness).toBe("unknown");
  });
});

isolatedHomeTest(
  import.meta.path,
  "unsafe project paths are not followed while assessing content",
  async () => {
    const external = await mkdtemp(path.join(tmpdir(), "dot-local-verification-outside-"));
    try {
      await withObjectFieldsClient(async ({ framework, directory }) => {
        let stored = await prepare(framework, directory);
        stored = await saveWork(
          framework,
          stored,
          appendVerificationObservation(stored.object, observation(stored.object)),
        );
        const outside = path.join(external, "outside.ts");
        await writeFile(outside, inputText);
        await unlink(path.join(directory, "subject.ts"));
        await symlink(outside, path.join(directory, "subject.ts"));
        const report = await assessVerification(framework, stored.object.id, {
          projectRoot: directory,
        });
        expect(report.currentPassingSupport).toBe(false);
        expect(report.criteria[0]?.freshness).toBe("unknown");
        expect(
          report.criteria[0]?.reasons.some((reason) => reason.code === "INPUT_UNREADABLE"),
        ).toBe(true);
        const bad = observation(stored.object, {
          id: "escape",
          provenance: {
            ...observation(stored.object).provenance,
            inputs: [{ root: "project", path: "../outside.ts", checksum: checksum(inputText) }],
          },
        });
        expect(() => appendVerificationObservation(stored.object, bad)).toThrow(
          "typed scope and provenance schema",
        );
      });
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  },
);

test("verification can inspect inputs and artifacts relocated inside the current user home", async () => {
  const external = await mkdtemp(path.join(homedir(), ".dot-local-verification-"));
  try {
    await withObjectFieldsClient(async ({ framework, directory }) => {
      let stored = await prepare(framework, directory);
      stored = await saveWork(
        framework,
        stored,
        appendVerificationObservation(stored.object, observation(stored.object)),
      );
      await writeFile(path.join(external, "subject.ts"), inputText);
      await writeFile(path.join(external, "check-result.txt"), passedResult);
      for (const file of ["subject.ts", "check-result.txt"]) {
        await unlink(path.join(directory, file));
        await symlink(path.join(external, file), path.join(directory, file));
      }
      const report = await assessVerification(framework, stored.object.id, {
        projectRoot: directory,
      });
      expect(report.currentPassingSupport).toBe(true);
      expect(report.criteria[0]?.freshness).toBe("current");
    });
  } finally {
    await rm(external, { recursive: true, force: true });
  }
});

test("source edits during assembly are diagnosed before passing support can be reported", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    let stored = await prepare(framework, directory);
    stored = await saveWork(
      framework,
      stored,
      appendVerificationObservation(stored.object, observation(stored.object)),
    );
    let reads = 0;
    const racing = new Proxy(framework, {
      get(target, property, receiver) {
        if (property === "get")
          return async (type: string, id: string, signal?: AbortSignal) => {
            if (type === "work_item" && ++reads === 2) {
              const filename = path.join(directory, "objects", stored.path);
              await writeFile(
                filename,
                `${await readFile(filename, "utf8")}\nAn external checkpoint arrived.\n`,
              );
            }
            return target.get(type, id, signal);
          };
        const value = Reflect.get(target, property, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const report = await assessVerification(racing, stored.object.id, { projectRoot: directory });
    expect(report.consistency).toBe("changed-during-read");
    expect(report.currentPassingSupport).toBe(false);
    expect(report.criteria.every((criterion) => criterion.freshness === "unknown")).toBe(true);
  });
});

test("MCP reports criterion revisions and supported freshness without claiming execution or acceptance", async () => {
  await withObjectFieldsClient(
    async ({ framework, directory, client }) => {
      let stored = await prepare(framework, directory);
      stored = await saveWork(
        framework,
        stored,
        appendVerificationObservation(stored.object, observation(stored.object)),
      );
      const result = await client.callTool({
        name: "progress_verification",
        arguments: { id: stored.object.id },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        currentPassingSupport: true,
        acceptanceEstablished: false,
        executionIndependentlyVerified: false,
        policy: "declared-content-sha256-v1",
      });
      expect(result.structuredContent).toHaveProperty(
        "criteria.0.revision",
        stored.object.acceptanceItems?.[0]?.revision,
      );
    },
    undefined,
    (facade) => {
      const server = new McpServer({ name: "verification-test", version: "1" });
      registerTraceabilityTools(server, facade, { projectRoot: path.dirname(facade.config.root) });
      return server;
    },
  );
});

test("guarded MCP conversion, typed links and evidence retries publish one durable history", async () => {
  await withObjectFieldsClient(
    async ({ framework, directory, client }) => {
      await writeFile(path.join(directory, "subject.ts"), inputText);
      await writeFile(path.join(directory, "check-result.txt"), passedResult);
      const planned = await planProgress(framework, {
        title: "Publish evidence safely",
        outcome: "Resume retries without duplicating history",
        acceptance: ["One stable condition"],
      });
      const conversion = {
        requestId: "convert-acceptance",
        id: planned.id,
        expectedChecksum: planned.checksum,
        mode: "convert",
        items: [{ id: "stable", text: "One stable condition" }],
        note: "Assign an explicit identity to the existing condition.",
      };
      const converted = await client.callTool({
        name: "progress_acceptance_set",
        arguments: conversion,
      });
      expect(converted.isError).not.toBe(true);
      const repeated = await client.callTool({
        name: "progress_acceptance_set",
        arguments: conversion,
      });
      expect(repeated.structuredContent).toEqual(converted.structuredContent);
      let stored = completeWorkItem(await framework.get("work_item", planned.id));
      expect(stored.object.checkpoints).toHaveLength(1);
      const decision = await framework.create(
        "adr",
        fieldsObject("adr", { id: "decision", name: "decision" }),
        "Use stable ownership for resumable work.",
      );
      const linked = await client.callTool({
        name: "progress_intent_refs",
        arguments: {
          requestId: "link-decision",
          id: planned.id,
          expectedChecksum: stored.checksum,
          refs: [
            {
              id: "decision-constraint",
              role: "constrains",
              target: { type: "adr", id: decision.object.id },
              expectedChecksum: decision.checksum,
            },
          ],
        },
      });
      expect(linked.isError).not.toBe(true);
      stored = completeWorkItem(await framework.get("work_item", planned.id));
      expect(stored.object.intentRefs?.[0]?.target.id).toBe(decision.object.id);
      const recorded = {
        requestId: "record-observation",
        id: planned.id,
        observation: observation(stored.object),
      };
      const [first, replay] = await Promise.all([
        client.callTool({ name: "progress_record_verification", arguments: recorded }),
        client.callTool({ name: "progress_record_verification", arguments: recorded }),
      ]);
      expect(first.isError).not.toBe(true);
      expect(replay.structuredContent).toEqual(first.structuredContent);
      stored = completeWorkItem(await framework.get("work_item", planned.id));
      expect(stored.object.verificationObservations).toHaveLength(1);
      const assessed = await client.callTool({
        name: "progress_verification",
        arguments: { id: planned.id },
      });
      expect(assessed.structuredContent).toHaveProperty("currentPassingSupport", true);
      const conflict = await client.callTool({
        name: "progress_record_verification",
        arguments: { ...recorded, observation: { ...recorded.observation, state: "failed" } },
      });
      expect(conflict.isError).toBe(true);
      expect((await framework.get("work_item", planned.id)).checksum).toBe(stored.checksum);
    },
    undefined,
    (facade) => {
      const server = new McpServer({ name: "guarded-verification-test", version: "1" });
      const options = { projectRoot: path.dirname(facade.config.root) };
      registerWorkflowOperationTools(server, facade, options);
      registerTraceabilityTools(server, facade, options);
      return server;
    },
    { checksumGuard: true },
  );
});
