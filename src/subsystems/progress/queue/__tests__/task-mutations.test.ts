import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { checksum } from "../../../../lib/vault/checksums.ts";
import { claimWork } from "../../../workflows/claims.ts";
import { acceptanceRevision } from "../../../workflows/contracts.ts";
import { mutateWorkflow } from "../../../workflows/mutations.ts";
import {
  appendVerificationObservation,
  assessVerification,
} from "../../../workflows/verification.ts";
import { fsWorkItemDependency } from "../../schemas.ts";
import { completeWorkItem } from "../../source.ts";
import { stageRevision } from "../contracts.ts";
import {
  createTask,
  createTaskQueue,
  mutateTaskChecklist,
  mutateTaskRelation,
  transitionTask,
  updateTask,
  updateTaskQueue,
} from "../mutations.ts";
import { queueResult, seedQueue, taskResult, withTasksClient } from "./fixture.ts";

test("task creation uses canonical work-item storage and stable retry receipts without generated payload dates", async () => {
  await withTasksClient(async ({ framework, directory }) => {
    const queue = await seedQueue(framework);
    const request = {
      requestId: "create-once",
      queueId: queue.object.id,
      title: "Deliver a focused task",
      description: "The intended outcome",
      stages: [{ id: "implement", text: "Implement the change" }],
      dod: [{ id: "verified", text: "Focused behavior passes" }],
      body: "# Implementation\n",
    };
    const first = await createTask(framework, request);
    const source = taskResult(first);
    expect(source.object.id).toMatch(/^task-[a-f0-9]{32}$/u);
    expect(source.object).toMatchObject({
      title: request.title,
      description: request.description,
      outcome: request.description,
      status: "planned",
      verification: { state: "pending" },
      acceptance: ["Focused behavior passes"],
      acceptanceItems: [
        {
          id: "verified",
          text: "Focused behavior passes",
          revision: acceptanceRevision("Focused behavior passes"),
        },
      ],
      task: {
        version: 1,
        queueId: queue.object.id,
        kind: "task",
        deadline: null,
        scheduledAt: null,
        startedAt: null,
        completedAt: null,
        stages: [
          {
            id: "implement",
            status: "pending",
            required: true,
            revision: stageRevision("Implement the change", true),
          },
        ],
      },
    });
    expect(await createTask(framework, request)).toEqual(first);
    expect(source.path).toContain("work-items");
    expect(await readFile(path.join(directory, "objects", source.path), "utf8")).toContain(
      "# Implementation",
    );
    expect((await framework.get("work_item", source.object.id)).checksum).toBe(source.checksum);
    await expect(
      createTask(framework, { ...request, title: "A different intent" }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
});

test("task revisions preserve omitted content and always enforce checksums even in compatibility mode", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const source = taskResult(
      await createTask(framework, {
        requestId: "create-edit",
        name: "editable",
        queueId: queue.object.id,
        title: "Original",
        description: "Original outcome",
        body: "Original Markdown",
        owner: "owner-a",
        deadline: "2026-12-10T17:00:00Z",
        kind: "bug",
        stages: [{ id: "stage-a", text: "Inspect failure" }],
        dod: [{ id: "dod-a", text: "Regression check passes" }],
      }),
    );
    const request = {
      requestId: "rename-once",
      id: source.object.id,
      expectedChecksum: source.checksum,
      note: "Clarified the task title",
      title: "Refined title",
    };
    const changed = await updateTask(framework, request);
    const revised = taskResult(changed);
    expect(revised.object).toEqual({
      ...source.object,
      title: request.title,
      updatedAt: expect.any(Date),
      checkpoints: [
        {
          id: expect.any(String),
          note: request.note,
          recordedAt: expect.any(String),
          verificationState: "pending",
        },
      ],
    });
    expect(revised.body).toBe(source.body);
    expect(await updateTask(framework, request)).toEqual(changed);
    await expect(
      updateTask(framework, { ...request, requestId: "stale-write", title: "Stale" }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    const cleared = taskResult(
      await updateTask(framework, {
        requestId: "clear-explicit",
        id: revised.object.id,
        expectedChecksum: revised.checksum,
        note: "Remove scheduling and ownership while revising the goal",
        owner: null,
        deadline: null,
        scheduledAt: null,
        body: "",
        description: "Refined outcome",
      }),
    );
    expect(cleared.object).not.toHaveProperty("owner");
    expect(cleared.object.task.deadline).toBeNull();
    expect(cleared.object.task.stages).toEqual(source.object.task.stages);
    expect(cleared.object.description).toBe("Refined outcome");
    expect(cleared.object.outcome).toBe("Refined outcome");
    expect(cleared.body).toBe("");
  });
});

test("stage edits keep stable identities and invalidate evidence whenever the stage contract changes", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    let source = taskResult(
      await createTask(framework, {
        requestId: "create-stage",
        name: "stage-task",
        queueId: queue.object.id,
        title: "Stage workflow",
        description: "Keep evidence scoped to a stage revision",
        stages: [
          { id: "implement", text: "Implement" },
          { id: "review", text: "Review", required: false },
        ],
      }),
    );
    const baseline = {
      id: source.object.id,
      expectedChecksum: source.checksum,
      list: "stages" as const,
      entryId: "implement",
      action: "set-status" as const,
      status: "done" as const,
      note: "Implemented the stage",
    };
    expect(() =>
      mutateTaskChecklist(framework, { ...baseline, requestId: "missing-evidence" }),
    ).toThrow("explicit evidence");
    source = taskResult(
      await mutateTaskChecklist(framework, {
        ...baseline,
        requestId: "finish-stage",
        evidence: "Reviewed the implementation diff",
      }),
    );
    expect(source.object.task.stages[0]).toMatchObject({
      status: "done",
      evidence: "Reviewed the implementation diff",
    });
    source = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "revise-stage",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Changed the stage contract",
        list: "stages",
        action: "revise",
        entryId: "implement",
        text: "Implement and verify",
      }),
    );
    expect(source.object.task.stages[0]).toEqual({
      id: "implement",
      text: "Implement and verify",
      required: true,
      revision: stageRevision("Implement and verify", true),
      status: "pending",
    });
    source = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "skip-optional-stage",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Owner waived this optional review",
        list: "stages",
        action: "set-status",
        entryId: "review",
        status: "skipped",
      }),
    );
    expect(source.object.task.stages[1]).toMatchObject({
      status: "skipped",
      note: "Owner waived this optional review",
    });
    await expect(
      mutateTaskChecklist(framework, {
        requestId: "wrong-order",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Attempted partial order",
        list: "stages",
        action: "reorder",
        order: ["review"],
      }),
    ).rejects.toThrow("every current entry ID");
    const reordered = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "stage-order",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Make review visible first",
        list: "stages",
        action: "reorder",
        order: ["review", "implement"],
      }),
    );
    expect(reordered.object.task.stages.map((stage) => stage.id)).toEqual(["review", "implement"]);
    expect(() =>
      mutateTaskChecklist(framework, {
        requestId: "irrelevant-field",
        id: source.object.id,
        expectedChecksum: reordered.checksum,
        note: "Rejected surplus fields",
        list: "stages",
        action: "remove",
        entryId: "review",
        evidence: "Must not be ignored",
      }),
    ).toThrow("not accepted");
  });
});

test("DoD edits reuse canonical acceptance and preserve historical observations while invalidating revised wording", async () => {
  await withTasksClient(async ({ framework, directory }) => {
    const queue = await seedQueue(framework);
    let source = taskResult(
      await createTask(framework, {
        requestId: "create-dod",
        name: "dod-task",
        queueId: queue.object.id,
        title: "Criterion evidence",
        description: "Keep one acceptance ledger",
        dod: [{ id: "first", text: "Original condition" }],
      }),
    );
    const subject = "export const verified = true;\n";
    const result = "focused check passed\n";
    await writeFile(path.join(directory, "subject.ts"), subject);
    await writeFile(path.join(directory, "result.txt"), result);
    source = taskResult(
      await mutateWorkflow(framework, {
        requestId: "record-dod-evidence",
        type: "work_item",
        id: source.object.id,
        expectedChecksum: source.checksum,
        payload: { operation: "test-observation" },
        change: (current) => {
          if (!current) throw new Error("Missing test source");
          const item = completeWorkItem(current).object;
          return {
            object: appendVerificationObservation(item, {
              id: "observed-first",
              recordedAt: new Date().toISOString(),
              kind: "observed",
              state: "passed",
              criteria: [
                {
                  type: "work_acceptance",
                  id: "first",
                  revision: item.acceptanceItems![0]!.revision,
                },
              ],
              provenance: {
                command: "focused check",
                workingTree: "dirty",
                inputsComplete: true,
                inputs: [{ root: "project", path: "subject.ts", checksum: checksum(subject) }],
              },
              artifacts: [{ root: "project", path: "result.txt", checksum: checksum(result) }],
            }),
            body: current.body,
          };
        },
      }),
    );
    expect(
      (await assessVerification(framework, source.object.id, { projectRoot: directory }))
        .currentPassingSupport,
    ).toBe(true);
    expect(() =>
      mutateTaskChecklist(framework, {
        requestId: "manual-dod",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Cannot infer verification",
        list: "dod",
        action: "set-status",
        entryId: "first",
        status: "done",
        evidence: "A manual checkbox",
      }),
    ).toThrow("progress_record_verification");
    const beforeObservations = source.object.verificationObservations;
    source = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "revise-dod",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Owner clarified acceptance",
        list: "dod",
        action: "revise",
        entryId: "first",
        text: "Revised condition",
      }),
    );
    expect(source.object.acceptance).toEqual(["Revised condition"]);
    expect(source.object.acceptanceItems).toEqual([
      { id: "first", text: "Revised condition", revision: acceptanceRevision("Revised condition") },
    ]);
    expect(source.object.verificationObservations).toEqual(beforeObservations);
    expect(
      (await assessVerification(framework, source.object.id, { projectRoot: directory }))
        .currentPassingSupport,
    ).toBe(false);
  });
});

test("typed task relations preserve distinct start, finish and informational semantics", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const secondQueue = queueResult(
      await createTaskQueue(framework, {
        requestId: "second-queue",
        projectId: queue.object.relations.project,
        name: "queue-b",
        title: "Second queue",
      }),
    );
    let source = taskResult(
      await createTask(framework, {
        requestId: "create-owner",
        name: "owner",
        queueId: queue.object.id,
        title: "Owner",
        description: "Own explicit relations",
      }),
    );
    const target = taskResult(
      await createTask(framework, {
        requestId: "create-target",
        name: "target",
        queueId: secondQueue.object.id,
        title: "Target",
        description: "Related task",
      }),
    );
    for (const kind of ["is-blocked-by", "requires-to-finish", "relates"] as const)
      source = taskResult(
        await mutateTaskRelation(framework, {
          requestId: `add-${kind}`,
          id: source.object.id,
          expectedChecksum: source.checksum,
          note: `Declare ${kind}`,
          action: "add",
          kind,
          targetId: target.object.id,
        }),
      );
    expect(source.object.relations.dependencies).toEqual([fsWorkItemDependency(target.object.id)]);
    expect(source.object.task.requiresToFinish).toEqual([target.object.id]);
    expect(source.object.task.relatesTo).toEqual([target.object.id]);
    expect((await framework.get("work_item", target.object.id)).checksum).toBe(target.checksum);
    source = taskResult(
      await mutateTaskRelation(framework, {
        requestId: "remove-blocking",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Only finishing must wait",
        action: "remove",
        kind: "is-blocked-by",
        targetId: target.object.id,
      }),
    );
    expect(source.object.relations.dependencies).toEqual([]);
    expect(source.object.task.requiresToFinish).toEqual([target.object.id]);
    await expect(
      mutateTaskRelation(framework, {
        requestId: "missing-link",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Already removed",
        action: "remove",
        kind: "is-blocked-by",
        targetId: target.object.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

test("workflow claims fence task mutations and transitions use server dates with retry-safe checkpoints", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const planned = taskResult(
      await createTask(framework, {
        requestId: "claim-task-create",
        name: "claimed-task",
        queueId: queue.object.id,
        title: "Claimed task",
        description: "Preserve the claim protocol",
      }),
    );
    const claimed = taskResult(
      await claimWork(framework, {
        requestId: "claim-task",
        id: planned.object.id,
        owner: "worker",
      }),
    );
    const transition = {
      requestId: "activate-task",
      id: claimed.object.id,
      expectedChecksum: claimed.checksum,
      status: "active" as const,
      note: "Begin implementation",
    };
    await expect(transitionTask(framework, transition)).rejects.toMatchObject({
      code: "STALE_CLAIM",
    });
    const active = await transitionTask(framework, {
      ...transition,
      claimToken: claimed.object.claim!.token,
    });
    const source = taskResult(active);
    expect(source.object.task.startedAt).toEqual(expect.any(String));
    expect(source.object.task.completedAt).toBeNull();
    expect(source.object.claim).toEqual(claimed.object.claim);
    expect(
      await transitionTask(framework, { ...transition, claimToken: claimed.object.claim!.token }),
    ).toEqual(active);
    expect(source.object.checkpoints).toHaveLength(1);
    const cancelled = taskResult(
      await transitionTask(framework, {
        requestId: "cancel-task",
        id: source.object.id,
        expectedChecksum: source.checksum,
        status: "cancelled",
        note: "Explicitly cancelled by owner",
        claimToken: claimed.object.claim!.token,
      }),
    );
    expect(cancelled.object.task.startedAt).toBe(source.object.task.startedAt);
    expect(cancelled.object.task.completedAt).toBeNull();
    expect(cancelled.object.verification.state).toBe("pending");
  });
});

test("queue updates preserve project ownership and enforce optimistic concurrency in compatibility mode", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const archived = queueResult(
      await updateTaskQueue(framework, {
        requestId: "archive-queue",
        id: queue.object.id,
        expectedChecksum: queue.checksum,
        note: "All tasks are closed",
        status: "archived",
        description: "",
      }),
    );
    expect(archived.object.relations).toEqual(queue.object.relations);
    await expect(
      updateTaskQueue(framework, {
        requestId: "stale-queue-update",
        id: queue.object.id,
        expectedChecksum: queue.checksum,
        note: "Stale update",
        title: "Stale title",
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    const reopened = queueResult(
      await updateTaskQueue(framework, {
        requestId: "unarchive-queue",
        id: queue.object.id,
        expectedChecksum: archived.checksum,
        note: "Queue is available again",
        status: "active",
      }),
    );
    expect(reopened.object.status).toBe("active");
  });
});

test("checklists support add, remove and reorder round trips on both lists", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    let source = taskResult(
      await createTask(framework, {
        requestId: "checklist-roundtrip",
        name: "checklist-roundtrip",
        queueId: queue.object.id,
        title: "Checklist lists",
        description: "Exercise add and remove on stage and DoD checklists",
        stages: [{ id: "implement", text: "Implement" }],
        dod: [{ id: "criterion", text: "First criterion" }],
      }),
    );
    source = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "checklist-finish",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Implementation verified",
        list: "stages",
        action: "set-status",
        entryId: "implement",
        status: "done",
        evidence: "Reviewed the diff",
      }),
    );
    source = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "checklist-add-stage",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Add the review stage",
        list: "stages",
        action: "add",
        entryId: "review",
        text: "Review the change",
      }),
    );
    expect(source.object.task.stages.map((stage) => stage.id)).toEqual(["implement", "review"]);
    await expect(
      mutateTaskChecklist(framework, {
        requestId: "checklist-duplicate-add",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Reject a duplicate entry",
        list: "stages",
        action: "add",
        entryId: "review",
        text: "Review again",
      }),
    ).rejects.toMatchObject({ code: "ENTRY_CONFLICT" });
    expect((await framework.get("work_item", source.object.id)).checksum).toBe(source.checksum);
    const reordered = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "checklist-reorder",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Put the review stage first",
        list: "stages",
        action: "reorder",
        order: ["review", "implement"],
      }),
    );
    expect(reordered.object.task.stages.map((stage) => stage.id)).toEqual(["review", "implement"]);
    expect(reordered.object.task.stages[1]).toMatchObject({
      status: "done",
      evidence: "Reviewed the diff",
    });
    const removed = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "checklist-remove",
        id: source.object.id,
        expectedChecksum: reordered.checksum,
        note: "Drop the review stage",
        list: "stages",
        action: "remove",
        entryId: "review",
      }),
    );
    expect(removed.object.task.stages.map((stage) => stage.id)).toEqual(["implement"]);
    expect(removed.object.task.stages[0]).toMatchObject({
      status: "done",
      evidence: "Reviewed the diff",
    });
    source = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "checklist-add-dod",
        id: source.object.id,
        expectedChecksum: removed.checksum,
        note: "Add a second criterion",
        list: "dod",
        action: "add",
        entryId: "criterion-2",
        text: "Second criterion",
      }),
    );
    expect(source.object.acceptanceItems?.map((criterion) => criterion.id)).toEqual([
      "criterion",
      "criterion-2",
    ]);
    await expect(
      mutateTaskChecklist(framework, {
        requestId: "checklist-duplicate-dod",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Reject a duplicate criterion",
        list: "dod",
        action: "add",
        entryId: "criterion-2",
        text: "Duplicate criterion",
      }),
    ).rejects.toMatchObject({ code: "ENTRY_CONFLICT" });
    const dodRemoved = taskResult(
      await mutateTaskChecklist(framework, {
        requestId: "checklist-remove-dod",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "Drop the second criterion",
        list: "dod",
        action: "remove",
        entryId: "criterion-2",
      }),
    );
    expect(dodRemoved.object.acceptanceItems?.map((criterion) => criterion.id)).toEqual([
      "criterion",
    ]);
  });
});
