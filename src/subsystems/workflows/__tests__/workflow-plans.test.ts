import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { withObjectFieldsClient } from "../../../../test/helpers/object-fields-fixture.ts";
import {
  createCriterion,
  withPublicationFixture,
} from "../../../../test/helpers/workflow-publication-fixture.ts";
import { planProgress, updateProgress } from "../../progress/mutations.ts";
import { fsWorkItemDependency } from "../../progress/schemas.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { claimWork } from "../claims.ts";
import { registerDiscoveryPlanChangeTools } from "../discovery-plans-changes-mcp.ts";
import { auditPlan, inspectPublication, previewPlan, publishPlan, resumePlan } from "../plans.ts";
import type { PlanContract } from "../workflow-record-schemas.ts";

test("discovery and plan tools expose strict schemas and round-trip durable publication through MCP", async () => {
  await withObjectFieldsClient(
    async ({ client, framework }) => {
      const owner = await planProgress(framework, {
        name: "mcp-plan-owner",
        title: "Prepare delivery",
        outcome: "Publish the accepted decomposition",
      });
      const tools = (await client.listTools()).tools;
      expect(tools).toHaveLength(18);
      expect(tools.find((tool) => tool.name === "plan_preview")).toHaveProperty(
        "annotations.readOnlyHint",
        true,
      );
      expect(tools.find((tool) => tool.name === "plan_publish")).toHaveProperty(
        "annotations.idempotentHint",
        true,
      );
      const invalid = await client.callTool({
        name: "discovery_capture",
        arguments: { ownerId: owner.id, requestId: "bad-discovery", entry: { id: "question" } },
      });
      expect(invalid.isError).toBe(true);
      const entry = {
        id: "question",
        revisionId: "question-1",
        kind: "question",
        epistemic: "agent-proposal",
        text: "Which contract is accepted?",
        sources: [{ kind: "agent", reference: "Current bounded planning interview" }],
        contradicts: [],
        resolution: "unresolved",
      };
      const captured = await client.callTool({
        name: "discovery_capture",
        arguments: { ownerId: owner.id, requestId: "capture-question", entry },
      });
      expect(captured.isError).not.toBe(true);
      expect(captured.structuredContent).toHaveProperty("receipt.requestId", "capture-question");
      const discovery = await client.callTool({
        name: "discovery_resume",
        arguments: { ownerId: owner.id },
      });
      expect(discovery.structuredContent).toHaveProperty("historyCount", 1);
      const plan = fiveTaskPlan();
      const preview = await client.callTool({
        name: "plan_preview",
        arguments: { ownerId: owner.id, plan },
      });
      expect(preview.isError).not.toBe(true);
      expect(preview.structuredContent).toHaveProperty("valid", true);
      const published = await client.callTool({
        name: "plan_publish",
        arguments: { ownerId: owner.id, requestId: "mcp-publish", plan },
      });
      expect(published.isError).not.toBe(true);
      expect(published.structuredContent).toHaveProperty("state", "published");
      expect(published.structuredContent).toHaveProperty("receipts.length", 5);
      const inspection = await client.callTool({
        name: "plan_inspect",
        arguments: { ownerId: owner.id, id: plan.id },
      });
      expect(inspection.structuredContent).toHaveProperty("savedIds.length", 5);
    },
    undefined,
    (facade) => {
      const server = new McpServer({ name: "workflow-publication-test", version: "1" });
      registerDiscoveryPlanChangeTools(server, facade);
      return server;
    },
    { checksumGuard: true },
  );
});

function fiveTaskPlan(): PlanContract {
  return {
    id: "accepted-feature-plan",
    title: "Deliver a resumable workflow",
    baseline: "Accepted specification: preserve request identity and source ownership.",
    requiredCriteria: [],
    tasks: Array.from({ length: 5 }, (_, index) => ({
      correlationId: `step-${index + 1}`,
      id: `task-${index + 1}`,
      title: `Implement outcome ${index + 1}`,
      outcome: `Deliver observable outcome ${index + 1}.`,
      outcomeKey: `outcome-${index + 1}`,
      acceptance: [`Observable outcome ${index + 1} is demonstrated.`],
      acceptanceItems: [
        { id: "observable-outcome", text: `Observable outcome ${index + 1} is demonstrated.` },
      ],
      verification: [`Run the focused test for outcome ${index + 1} and inspect its result.`],
      body: `Implement the bounded vertical slice for outcome ${index + 1}.`,
      dependencies: index === 0 ? [] : [`step-${index}`],
      externalDependencies: [],
    })),
  };
}

test("plan preview detects cycles, ambiguous ownership and missing references before any source write", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate delivery",
      outcome: "Deliver integration acceptance",
      acceptance: ["Integrated outcome passes independent review."],
    });
    const plan = fiveTaskPlan();
    const cyclic: PlanContract = {
      ...plan,
      tasks: plan.tasks.map((task, index) =>
        index === 0 ? { ...task, dependencies: ["step-5"] } : task,
      ),
    };
    const preview = await previewPlan(framework, { ownerId: owner.id, plan: cyclic });
    expect(preview.valid).toBe(false);
    expect(preview.findings.some((finding) => finding.code === "CYCLE")).toBe(true);
    await expect(
      publishPlan(framework, { ownerId: owner.id, requestId: "publish-cycle", plan: cyclic }),
    ).rejects.toMatchObject({ code: "PLAN_INVALID" });
    expect((await framework.get("work_item", owner.id)).checksum).toBe(owner.checksum);
    expect((await framework.list("work_item")).total).toBe(1);
    const duplicate = {
      ...plan,
      tasks: plan.tasks.map((task) => ({ ...task, outcomeKey: "one-owner" })),
    };
    expect(
      (await previewPlan(framework, { ownerId: owner.id, plan: duplicate })).findings.some(
        (finding) => finding.code === "DUPLICATE_OWNER",
      ),
    ).toBe(true);
    const missing = {
      ...plan,
      tasks: plan.tasks.map((task, index) =>
        index === 0 ? { ...task, externalDependencies: ["missing-owner"] } : task,
      ),
    };
    expect((await previewPlan(framework, { ownerId: owner.id, plan: missing })).valid).toBe(false);
  });
});

test("plan publication rejects a persisted parent cycle without recording a manifest", async () => {
  await withPublicationFixture(async ({ directory, framework, reopen }) => {
    const existing = await planProgress(framework, {
      name: "existing-task",
      title: "Existing task",
      outcome: "Own the phase before revision",
    });
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate delivery",
      outcome: "Integrate the revised task",
      parentId: existing.id,
    });
    // A no-op workflow mutation would still reserialize this hand-authored frontmatter.
    const ownerPath = path.join(directory, "objects", owner.path);
    const raw = await readFile(ownerPath, "utf8");
    await writeFile(ownerPath, raw.replace(/^---\n/u, "---\n# Keep this source comment.\n"));
    const before = completeWorkItem(await framework.get("work_item", owner.id));
    expect(before.checksum).not.toBe(owner.checksum);
    const base = fiveTaskPlan();
    const plan = {
      ...base,
      tasks: base.tasks.slice(0, 1).map((task) => ({
        ...task,
        id: existing.id,
        expectedChecksum: existing.checksum,
        revisionNote: "Revise this task as a child of the phase.",
      })),
    };

    const preview = await previewPlan(framework, { ownerId: owner.id, plan });
    await expect(
      publishPlan(framework, { ownerId: owner.id, requestId: "publish-parent-cycle", plan }),
    ).rejects.toMatchObject({ code: "PLAN_INVALID" });

    expect(preview.valid).toBe(false);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({ code: "CYCLE", field: "relations.parent" }),
    );
    const restarted = await reopen(true);
    const after = completeWorkItem(await restarted.get("work_item", owner.id));
    expect(after.checksum).toBe(before.checksum);
    expect(after.body).toBe(before.body);
    expect(after.object.publications).toBeUndefined();
    expect((await restarted.get("work_item", existing.id)).checksum).toBe(existing.checksum);
  });
});

test("plan preview finds a dependency cycle through persisted external dependencies", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate delivery",
      outcome: "Integrate the revised task",
    });
    const existing = await planProgress(framework, {
      name: "existing-task",
      title: "Existing task",
      outcome: "Receive a revised dependency contract",
    });
    const transitive = await planProgress(framework, {
      name: "transitive-dependency",
      title: "Transitive dependency",
      outcome: "Depend on the existing task",
      dependencies: [fsWorkItemDependency(existing.id)],
    });
    const external = await planProgress(framework, {
      name: "external-dependency",
      title: "External dependency",
      outcome: "Depend on the transitive dependency",
      dependencies: [fsWorkItemDependency(transitive.id)],
    });
    const base = fiveTaskPlan();
    const plan = {
      ...base,
      tasks: base.tasks.slice(0, 1).map((task) => ({
        ...task,
        id: existing.id,
        expectedChecksum: existing.checksum,
        revisionNote: "Add a dependency on the external work.",
        externalDependencies: [external.id],
      })),
    };

    const preview = await previewPlan(framework, { ownerId: owner.id, plan });

    expect(preview.valid).toBe(false);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({ code: "CYCLE", field: "relations.dependencies" }),
    );
  });
});

test("plan preview accepts shared ancestors and dependencies and reports each persisted source once", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const ancestor = await planProgress(framework, {
      name: "shared-ancestor",
      title: "Shared ancestor",
      outcome: "Own both branches",
    });
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate delivery",
      outcome: "Integrate the new tasks",
      parentId: ancestor.id,
    });
    const shared = await planProgress(framework, {
      name: "shared-dependency",
      title: "Shared dependency",
      outcome: "Support both tasks",
      parentId: ancestor.id,
    });
    const external = await planProgress(framework, {
      name: "external-dependency",
      title: "External dependency",
      outcome: "Supply a result from the shared dependency",
      dependencies: [fsWorkItemDependency(shared.id)],
    });
    const base = fiveTaskPlan();
    const plan = {
      ...base,
      tasks: base.tasks.slice(0, 2).map((task) => ({
        ...task,
        externalDependencies: [external.id, shared.id],
      })),
    };

    const preview = await previewPlan(framework, { ownerId: owner.id, plan });

    expect(preview.valid).toBe(true);
    expect(preview.order).toEqual(["step-1", "step-2"]);
    expect(preview.sources.map(({ id }) => id).sort()).toEqual(
      [ancestor.id, owner.id, shared.id, external.id].sort(),
    );
  });
});

test("five-task publication resumes after every write boundary, including loss of the derived index", async () => {
  // Manifest + five target/receipt pairs + final state: each boundary is independently interrupted.
  for (let boundary = 1; boundary <= 12; boundary++) {
    await withPublicationFixture(async ({ framework, reopen }) => {
      const owner = await planProgress(framework, {
        name: "phase-owner",
        title: "Coordinate delivery",
        outcome: "Deliver integration acceptance",
        acceptance: ["Integrated outcome passes independent review."],
      });
      const plan = fiveTaskPlan();
      let writes = 0;
      const interrupted = await publishPlan(
        framework,
        { ownerId: owner.id, requestId: `publish-boundary-${boundary}`, plan },
        undefined,
        {
          afterWrite: () => {
            writes++;
            if (writes === boundary) throw new Error(`Injected interruption at write ${boundary}`);
          },
        },
      );
      expect(interrupted).toHaveProperty("diagnostic");
      const restarted = await reopen(true);
      const resumed = await resumePlan(restarted, {
        ownerId: owner.id,
        id: plan.id,
        requestId: `resume-boundary-${boundary}`,
      });
      expect(resumed.state).toBe("published");
      expect(resumed.pending).toHaveLength(0);
      expect(resumed.receipts).toHaveLength(5);
      expect(new Set(resumed.savedIds).size).toBe(5);
      expect((await restarted.list("work_item")).total).toBe(6);
      for (let index = 1; index <= 5; index++) {
        const task = completeWorkItem(await restarted.get("work_item", `task-${index}`));
        expect(task.object.relations).toEqual({
          parent: owner.id,
          dependencies: index === 1 ? [] : [fsWorkItemDependency(`task-${index - 1}`)],
        });
        expect(task.object.status).toBe("planned");
        expect(task.object.verification.state).toBe("pending");
        expect(task.object.acceptanceItems?.[0]?.id).toBe("observable-outcome");
      }
      const phase = completeWorkItem(await restarted.get("work_item", owner.id));
      expect(phase.object.acceptance).toEqual(["Integrated outcome passes independent review."]);
      expect(phase.object.status).toBe("planned");
      expect(phase.object.verification.state).toBe("pending");
      expect(phase.body).toContain("independent acceptance gate");
      expect(phase.body).toContain("[task-5](task-5.md)");
      expect(phase.body).not.toContain("- [ ]");
      const replay = await publishPlan(restarted, {
        ownerId: owner.id,
        requestId: "publish-replay",
        plan,
      });
      expect(replay.receipts).toEqual(resumed.receipts);
      expect((await restarted.list("work_item")).total).toBe(6);
    });
  }
}, 60000);

test("publication reports later task changes and never recreates a removed successful child", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate",
      outcome: "Integrate",
    });
    const plan = fiveTaskPlan();
    await publishPlan(framework, { ownerId: owner.id, requestId: "publish-first", plan });
    const task = await framework.get("work_item", "task-1");
    const active = await updateProgress(framework, {
      id: "task-1",
      expectedChecksum: task.checksum,
      status: "active",
      checkpoint: { note: "Implementation began after publication." },
    });
    const resumed = await resumePlan(framework, {
      ownerId: owner.id,
      id: plan.id,
      requestId: "resume-existing",
    });
    expect(resumed.changedAfterPublication).toContain("task-1");
    expect((await framework.get("work_item", "task-1")).checksum).toBe(active.checksum);
    const removed = await framework.get("work_item", "task-5");
    await framework.delete("work_item", "task-5", removed.checksum);
    const checked = await resumePlan(framework, {
      ownerId: owner.id,
      id: plan.id,
      requestId: "resume-after-removal",
    });
    expect(checked.state).toBe("partial");
    expect(checked.sources.find((source) => source.id === "task-5")?.state).toBe("unresolved");
    await expect(framework.get("work_item", "task-5")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(
      (await inspectPublication(framework, { ownerId: owner.id, id: plan.id })).receipts,
    ).toHaveLength(5);
  });
});

test("plan revisions keep existing task identity, execution history and stable acceptance identities", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate",
      outcome: "Integrate",
    });
    const original = await planProgress(framework, {
      name: "existing-task",
      title: "Initial",
      outcome: "Initial outcome",
      acceptance: ["Initial condition."],
    });
    const active = await updateProgress(framework, {
      id: original.id,
      expectedChecksum: original.checksum,
      status: "active",
      checkpoint: { note: "Existing execution history." },
    });
    const plan: PlanContract = {
      id: "revise-existing",
      title: "Refine accepted contract",
      baseline: "Explicit updated requirement.",
      requiredCriteria: [],
      tasks: [
        {
          correlationId: "existing",
          id: original.id,
          title: "Revised title",
          outcome: "Revised outcome",
          acceptance: ["Revised condition."],
          acceptanceItems: [{ id: "condition", text: "Revised condition." }],
          verification: ["Run the revised focused check."],
          body: "Revised implementation contract.",
          dependencies: [],
          externalDependencies: [],
          expectedChecksum: active.checksum,
          revisionNote: "The owner clarified the expected condition.",
        },
      ],
    };
    const result = await publishPlan(framework, {
      ownerId: owner.id,
      requestId: "publish-revision",
      plan,
    });
    expect(result.state).toBe("published");
    const revised = completeWorkItem(await framework.get("work_item", original.id));
    expect(revised.object.status).toBe("active");
    expect(revised.object.checkpoints).toHaveLength(2);
    expect(revised.object.checkpoints[0]?.note).toBe("Existing execution history.");
    expect(revised.object.acceptanceItems?.[0]?.id).toBe("condition");
    expect(revised.object.createdAt).toEqual(
      completeWorkItem(await framework.get("work_item", original.id)).object.createdAt,
    );
  });
});

test("cross-artifact audit separates structural defects from authored semantic candidates and names repair owners", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "phase-owner",
      title: "Coordinate",
      outcome: "Integrate",
    });
    await createCriterion(framework, "criterion-covered");
    await createCriterion(framework, "criterion-uncovered");
    const base = fiveTaskPlan();
    const plan: PlanContract = {
      ...base,
      requiredCriteria: [
        { type: "scenario_acceptance_criteria", id: "criterion-covered" },
        { type: "scenario_acceptance_criteria", id: "criterion-uncovered" },
      ],
      tasks: base.tasks.map((task, index) =>
        index === 0
          ? {
              ...task,
              intentRefs: [
                {
                  id: "implements-condition",
                  role: "implements",
                  target: { type: "scenario_acceptance_criteria", id: "criterion-covered" },
                },
              ],
            }
          : task,
      ),
    };
    await publishPlan(framework, { ownerId: owner.id, requestId: "publish-audit", plan });
    const first = completeWorkItem(await framework.get("work_item", "task-1"));
    await framework.update(
      "work_item",
      first.object.id,
      {
        ...first.object,
        relations: { ...first.object.relations, dependencies: [fsWorkItemDependency("task-2")] },
      },
      first.body,
      first.checksum,
    );
    const second = completeWorkItem(await framework.get("work_item", "task-2"));
    await framework.update(
      "work_item",
      second.object.id,
      { ...second.object, outcomeKey: "outcome-1" },
      second.body,
      second.checksum,
    );
    const audited = await auditPlan(framework, {
      ownerId: owner.id,
      id: plan.id,
      candidateContradictions: [
        {
          description: "The latency goal may conflict with the selected remote dependency.",
          repairOwner: { type: "adr", id: "latency-choice" },
          field: "body",
        },
      ],
    });
    for (const code of ["UNCOVERED_CRITERION", "UNDECLARED_DEPENDENCY", "DUPLICATE_OWNER", "CYCLE"])
      expect(
        audited.findings.some(
          (finding) => finding.code === code && finding.category === "structural",
        ),
      ).toBe(true);
    expect(
      audited.findings.find((finding) => finding.code === "CANDIDATE_CONTRADICTION"),
    ).toMatchObject({
      category: "candidate-semantic",
      repairOwner: { type: "adr", id: "latency-choice" },
    });
    expect(
      audited.findings.every((finding) => finding.repairOwner.type && finding.repairOwner.id),
    ).toBe(true);
  });
});

test("a reassigned phase claim fences fresh child writes and the new owner resumes the same publication", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "claimed-phase",
      title: "Coordinate workers",
      outcome: "Fence an expired publisher",
    });
    const initialTime = Date.now();
    await claimWork(
      framework,
      { id: owner.id, requestId: "claim-first-publisher", owner: "first", leaseSeconds: 1 },
      { now: new Date(initialTime) },
    );
    const source = completeWorkItem(await framework.get("work_item", owner.id));
    const oldToken = source.object.claim?.token;
    if (!oldToken) throw new Error("Expected a phase claim");
    const plan = fiveTaskPlan();
    const interrupted = await publishPlan(
      framework,
      { ownerId: owner.id, requestId: "publish-with-expiring-claim", claimToken: oldToken, plan },
      undefined,
      {
        afterWrite: async (write) => {
          if (write.kind === "manifest")
            await claimWork(
              framework,
              {
                id: owner.id,
                requestId: "claim-replacement-publisher",
                owner: "replacement",
                leaseSeconds: 300,
              },
              { now: new Date(initialTime + 2000) },
            );
        },
      },
    );
    expect(interrupted.state).toBe("partial");
    expect(interrupted).toHaveProperty("diagnostic.code", "STALE_CLAIM");
    expect((await framework.list("work_item")).total).toBe(1);
    const replacement = completeWorkItem(await framework.get("work_item", owner.id));
    const newToken = replacement.object.claim?.token;
    if (!newToken) throw new Error("Expected the replacement phase claim");
    const resumed = await publishPlan(framework, {
      ownerId: owner.id,
      requestId: "publish-with-expiring-claim",
      claimToken: newToken,
      plan,
    });
    expect(resumed.state).toBe("published");
    expect(resumed.receipts).toHaveLength(5);
    expect((await framework.list("work_item")).total).toBe(6);
  });
});

test("composite publication ids bind the full plan and exact retries survive their own owner changes", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "bound-phase",
      title: "Publish a contract",
      outcome: "Retain one accepted publication",
    });
    const plan = fiveTaskPlan();
    const request = {
      ownerId: owner.id,
      requestId: "bound-publication",
      expectedChecksum: owner.checksum,
      plan,
    };
    const partial = await publishPlan(framework, request, undefined, {
      afterWrite: (write) => {
        if (write.kind === "manifest") throw new Error("Stop after accepting the manifest");
      },
    });
    expect(partial.state).toBe("partial");
    await expect(
      publishPlan(framework, { ...request, plan: { ...plan, id: "substituted-plan" } }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const resumed = await publishPlan(framework, request);
    expect(resumed.state).toBe("published");
    expect(resumed.receipts).toHaveLength(5);
    expect((await framework.list("work_item")).total).toBe(6);
    const settled = await framework.get("work_item", owner.id);
    expect((await publishPlan(framework, request)).receipts).toEqual(resumed.receipts);
    expect((await framework.get("work_item", owner.id)).checksum).toBe(settled.checksum);
  });
});

test("resume uses its original owner CAS once and reconciles exact retries after target publication", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "resume-cas-phase",
      title: "Resume a publication",
      outcome: "Recover guarded partial writes",
    });
    const plan = fiveTaskPlan();
    await publishPlan(
      framework,
      { ownerId: owner.id, requestId: "capture-resume-cas", plan },
      undefined,
      {
        afterWrite: (write) => {
          if (write.kind === "manifest") throw new Error("Stop before publishing tasks");
        },
      },
    );
    const base = await framework.get("work_item", owner.id);
    const request = {
      ownerId: owner.id,
      id: plan.id,
      requestId: "resume-original-cas",
      expectedChecksum: base.checksum,
    };
    const partial = await resumePlan(framework, request, undefined, {
      afterWrite: (write) => {
        if (write.kind === "target") throw new Error("Stop before recording the target receipt");
      },
    });
    expect(partial.state).toBe("partial");
    expect(partial.unreceiptedSources).toHaveLength(1);
    const resumed = await resumePlan(framework, request);
    expect(resumed.state).toBe("published");
    expect(resumed.receipts).toHaveLength(5);
    expect((await framework.list("work_item")).total).toBe(6);
  });
});

test("stored publication order and receipts must identify every exact accepted task", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const owner = await planProgress(framework, {
      name: "integrity-phase",
      title: "Validate durable recovery",
      outcome: "Reject malformed publication manifests",
    });
    const plan = fiveTaskPlan();
    await publishPlan(
      framework,
      { ownerId: owner.id, requestId: "capture-integrity-plan", plan },
      undefined,
      {
        afterWrite: (write) => {
          if (write.kind === "manifest") throw new Error("Stop after manifest capture");
        },
      },
    );
    const captured = completeWorkItem(await framework.get("work_item", owner.id));
    const publication = captured.object.publications?.[0];
    if (!publication) throw new Error("Expected the stored publication");
    await framework.update(
      "work_item",
      owner.id,
      { ...captured.object, publications: [{ ...publication, order: [] }] },
      captured.body,
      captured.checksum,
    );
    await expect(
      resumePlan(framework, { ownerId: owner.id, id: plan.id, requestId: "resume-missing-order" }),
    ).rejects.toMatchObject({ code: "SOURCE_CONFLICT" });
    const unrelated = await planProgress(framework, {
      name: "unrelated",
      title: "Independent work",
      outcome: "Remain independent",
      requestId: "unrelated-plan-receipt",
    });
    if (!("receipt" in unrelated) || !unrelated.receipt)
      throw new Error("Expected a durable unrelated receipt");
    const latest = completeWorkItem(await framework.get("work_item", owner.id));
    await framework.update(
      "work_item",
      owner.id,
      {
        ...latest.object,
        publications: [
          { ...publication, receipts: [{ stepId: "step-1", receipt: unrelated.receipt }] },
        ],
      },
      latest.body,
      latest.checksum,
    );
    await expect(
      inspectPublication(framework, { ownerId: owner.id, id: plan.id }),
    ).rejects.toMatchObject({ code: "SOURCE_CONFLICT" });
    await expect(
      resumePlan(framework, {
        ownerId: owner.id,
        id: plan.id,
        requestId: "resume-unrelated-receipt",
      }),
    ).rejects.toMatchObject({ code: "SOURCE_CONFLICT" });
    await expect(framework.get("work_item", "task-1")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await framework.list("work_item")).total).toBe(2);
  });
});
