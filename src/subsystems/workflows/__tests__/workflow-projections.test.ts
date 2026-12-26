import { expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { withObjectFieldsClient } from "../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectFramework } from "../../../lib/framework.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { checksum } from "../../../lib/vault/checksums.ts";
import { planProgress } from "../../progress/mutations.ts";
import type { WorkItem } from "../../progress/schemas.ts";
import { completeWorkItem } from "../../progress/source.ts";
import type { VerificationObservation } from "../contracts.ts";
import { projectProgress } from "../projections.ts";
import { appendVerificationObservation, withAcceptanceItems } from "../verification.ts";

const observedAt = "2026-11-06T15:00:00.000Z";
const inputText = "The tested source bytes.\n";
const resultText = "The scoped check was executed.\n";

async function prepareEvidence(directory: string) {
  await writeFile(path.join(directory, "projection-input.txt"), inputText);
  await writeFile(path.join(directory, "projection-result.txt"), resultText);
}

async function makeWork(
  framework: ObjectFramework,
  id: string,
  changes: Partial<WorkItem> = {},
  observation?: {
    state?: VerificationObservation["state"];
    kind?: VerificationObservation["kind"];
  },
) {
  const planned = await planProgress(framework, {
    name: id,
    title: id,
    outcome: `Deliver ${id}`,
    acceptance: ["The declared outcome holds."],
  });
  const stored = completeWorkItem(await framework.get("work_item", planned.id));
  let object: WorkItem = {
    ...withAcceptanceItems(
      stored.object,
      [{ id: "outcome", text: stored.object.acceptance[0]! }],
      "convert",
    ),
    ...changes,
  };
  if (observation) {
    object = appendVerificationObservation(object, {
      id: "scoped-check",
      recordedAt: "2026-11-06T14:00:00.000Z",
      kind: observation.kind ?? "observed",
      state: observation.state ?? "passed",
      criteria: (object.acceptanceItems ?? []).map((criterion) => ({
        type: "work_acceptance",
        id: criterion.id,
        revision: criterion.revision,
      })),
      provenance: {
        command: "bun test scoped.test.ts",
        workingTree: "dirty",
        inputsComplete: true,
        inputs: [{ root: "project", path: "projection-input.txt", checksum: checksum(inputText) }],
      },
      artifacts: [
        { root: "project", path: "projection-result.txt", checksum: checksum(resultText) },
      ],
    });
  }
  return completeWorkItem(
    await framework.update("work_item", id, object, stored.body, stored.checksum),
  );
}

test("five child outcomes project one verified, one active failure, one wait and two reviews without completing the parent", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    await prepareEvidence(directory);
    const parent = await makeWork(framework, "phase", { status: "completed" });
    const child = { relations: { parent: parent.object.id, dependencies: [] } };
    await makeWork(framework, "one-done", { ...child, status: "completed" }, {});
    await makeWork(
      framework,
      "two-remediation",
      { ...child, status: "active", nextAction: "Fix the failing case." },
      { state: "failed" },
    );
    await makeWork(framework, "three-wait", {
      ...child,
      status: "paused",
      display: {
        kind: "waiting",
        dependency: "Sandbox credentials from the provider",
        eta: "unknown",
      },
    });
    await makeWork(framework, "four-unchecked", { ...child, status: "completed" });
    await makeWork(
      framework,
      "five-assertion",
      { ...child, status: "completed" },
      { kind: "asserted" },
    );
    const result = await projectProgress(
      framework,
      { id: parent.object.id, observedAt },
      { projectRoot: directory },
    );
    expect(result.parent.marker).toBe("r");
    expect(result.children.map(({ id, marker }) => ({ id, marker }))).toEqual([
      { id: "five-assertion", marker: "r" },
      { id: "four-unchecked", marker: "r" },
      { id: "one-done", marker: "x" },
      { id: "three-wait", marker: "w" },
      { id: "two-remediation", marker: "•" },
    ]);
    expect(result.summary).toMatchObject({
      total: 5,
      done: 1,
      counts: { x: 1, r: 2, w: 1, "•": 1 },
    });
    expect(result.summary.ids).not.toContain(parent.object.id);
    expect(result.children.find((item) => item.id === "three-wait")?.note).toContain(
      "ETA: unknown",
    );
    expect(result.markdown).toContain("## Child report index");
    expect(result.markdown).toContain("parent excluded");
    expect(result.markdown).toContain("[r] Needs review or verification");
    expect(result.parent.acceptanceEstablished).toBe(false);
    expect((await framework.get("work_item", parent.object.id)).checksum).toBe(parent.checksum);
  });
});

test("blockers, delegation and deferral retain required supporting details and only used legend symbols", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const parent = await makeWork(framework, "phase");
    const child = { relations: { parent: parent.object.id, dependencies: [] } };
    await makeWork(framework, "blocked", {
      ...child,
      status: "blocked",
      blockers: ["Interface contract unresolved"],
      nextAction: "Resolve the contract owner.",
    });
    await makeWork(framework, "delegated", {
      ...child,
      display: { kind: "delegated", owner: "mira" },
    });
    await makeWork(framework, "deferred", {
      ...child,
      display: { kind: "deferred", target: "2026-12 planning cycle" },
    });
    const result = await projectProgress(
      framework,
      { id: parent.object.id, observedAt },
      { projectRoot: directory },
    );
    expect(result.children.find((item) => item.id === "blocked")?.marker).toBe("!");
    expect(result.markdown).toContain("## Blockers");
    expect(result.markdown).toContain("Interface contract unresolved");
    expect(result.children.find((item) => item.id === "delegated")).toMatchObject({
      marker: "d",
      owner: "mira",
    });
    expect(result.children.find((item) => item.id === "deferred")?.note).toContain(
      "2026-12 planning cycle",
    );
    expect(result.legend.map((entry) => entry.marker)).toEqual([" ", "!", ">", "d"]);
    expect(result.markdown).not.toContain("[x] Done and verified");
  });
});

test("completed status and a legacy pass do not become [x]; explicit outstanding review gates remain visible", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    await prepareEvidence(directory);
    const work = await makeWork(framework, "legacy-completion", {
      status: "completed",
      verification: { state: "passed", evidence: "An authored legacy pass." },
    });
    expect(
      (
        await projectProgress(
          framework,
          { id: work.object.id, observedAt },
          { projectRoot: directory },
        )
      ).parent.marker,
    ).toBe("r");
    const verified = await makeWork(framework, "verified-review", { status: "completed" }, {});
    const request = {
      id: verified.object.id,
      observedAt,
      requiredReviews: [{ workId: verified.object.id, ids: ["acceptance-review"] }],
    };
    const missing = await projectProgress(framework, request, { projectRoot: directory });
    expect(missing.parent.marker).toBe("r");
    expect(missing.parent.requiredReviews).toMatchObject([
      { id: "acceptance-review", state: "missing" },
    ]);
    const updated = await framework.update(
      "work_item",
      verified.object.id,
      {
        ...verified.object,
        reviews: [
          {
            id: "acceptance-review",
            reviewedAt: observedAt,
            scope: ["Declared acceptance"],
            limitations: [],
            workingTree: "dirty",
          },
        ],
      },
      verified.body,
      verified.checksum,
    );
    const recorded = await projectProgress(framework, request, { projectRoot: directory });
    expect(recorded.parent.marker).toBe("x");
    expect(recorded.parent.acceptanceEstablished).toBe(false);
    expect(recorded.parent.source.checksum).toBe(updated.checksum);
  });
});

test("fixed source/input revisions and observedAt render deterministically; a tested input change removes current support", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    await prepareEvidence(directory);
    const work = await makeWork(framework, "deterministic", { status: "completed" }, {});
    const request = { id: work.object.id, observedAt };
    const first = await projectProgress(framework, request, { projectRoot: directory });
    const second = await projectProgress(framework, request, { projectRoot: directory });
    expect(second).toEqual(first);
    expect(first.parent.marker).toBe("x");
    await writeFile(path.join(directory, "projection-input.txt"), "Changed tested input.\n");
    const stale = await projectProgress(framework, request, { projectRoot: directory });
    expect(stale.parent.marker).toBe("r");
    expect(stale.parent.verification.criteria).toEqual([
      expect.objectContaining({ freshness: "stale", state: "passed" }),
    ]);
  });
});

test("paginated child projections disclose incomplete coverage without counting the parent twice", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const parent = await makeWork(framework, "phase");
    for (const name of ["child-a", "child-b", "child-c"])
      await makeWork(framework, name, {
        relations: { parent: parent.object.id, dependencies: [] },
      });
    const result = await projectProgress(
      framework,
      { id: parent.object.id, observedAt, limit: 1 },
      { projectRoot: directory },
    );
    expect(result.source).toMatchObject({
      scanned: 1,
      total: 4,
      complete: false,
      continuation: { offset: 1 },
    });
    expect(result.summary.total).toBe(1);
    expect(result.summary.ids).toEqual(["child-a"]);
    expect(result.markdown).toContain("totals describe only this view");
  });
});

test("claims display their observation-time expiry without leaking worker tokens or asserting completion", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const work = await makeWork(framework, "claimed");
    const token = "PRIVATE-WORKER-CLAIM-TOKEN";
    const claimed: ObjectFacade = new Proxy(framework, {
      get(target, key) {
        if (key === "get")
          return async (...args: Parameters<ObjectFacade["get"]>) => {
            const source = await target.get(...args);
            if (args[0] !== "work_item" || args[1] !== work.object.id || source.partial)
              return source;
            return {
              ...source,
              object: {
                ...source.object,
                claim: { owner: "mira", token, fence: 2, expiresAt: "2026-11-06T14:59:00.000Z" },
                claimFence: 2,
              },
            };
          };
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const result = await projectProgress(
      claimed,
      { id: work.object.id, observedAt },
      { projectRoot: directory },
    );
    expect(result.parent.claim).toMatchObject({ owner: "mira", active: false, fence: 2 });
    expect(result.parent.marker).toBe(" ");
    expect(JSON.stringify(result)).not.toContain(token);
  });
});

test("MCP projection is read-only and supplies canonical report links and source revisions", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const work = await makeWork(framework, "mcp-projection");
    const result = await client.callTool({
      name: "progress_projection",
      arguments: { id: work.object.id, observedAt },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      derived: true,
      observedAt,
      parent: { id: work.object.id, source: { checksum: work.checksum, path: work.path } },
    });
    const tool = (await client.listTools()).tools.find(
      (entry) => entry.name === "progress_projection",
    );
    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect((await framework.get("work_item", work.object.id)).checksum).toBe(work.checksum);
  });
});
