import { expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fieldsObject } from "../../../../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../../../../test/helpers/workflow-fixture.ts";
import { createDiagramSource } from "../../../../app/diagram-source.ts";
import type { ObjectMutationResult } from "../../../../lib/mutation-types.ts";
import type { ObjectFacade } from "../../../../lib/types.ts";
import { checksum } from "../../../../lib/vault/checksums.ts";
import { claimWork } from "../../../workflows/claims.ts";
import { mutateWorkflow } from "../../../workflows/mutations.ts";
import { inspectReadyWork } from "../../../workflows/readiness.ts";
import { appendVerificationObservation } from "../../../workflows/verification.ts";
import { planProgress, updateProgress } from "../../mutations.ts";
import { completeWorkItem } from "../../source.ts";
import { stageRevision } from "../contracts.ts";
import { configureTaskProjectRoot } from "../membership.ts";
import {
  createTask,
  createTaskQueue,
  mutateTaskChecklist,
  mutateTaskRelation,
  transitionTask,
  updateTask,
  updateTaskQueue,
} from "../mutations.ts";
import { inspectTaskReadiness } from "../reads.ts";
import type { TaskCreateRequest } from "../requests.ts";

function source(result: ObjectMutationResult) {
  if ("deleted" in result.result) throw new Error("Expected a stored source.");
  return result.result;
}

async function queue(facade: ObjectFacade, id = "delivery", projectId = "project") {
  await facade.create("project", fieldsObject("project", { id: projectId }));
  return source(
    await createTaskQueue(facade, {
      requestId: `queue-${id}`,
      name: id,
      projectId,
      title: id,
    }),
  );
}

async function task(facade: ObjectFacade, id: string, extra: Partial<TaskCreateRequest> = {}) {
  return completeWorkItem(
    source(
      await createTask(facade, {
        requestId: `create-${id}`,
        name: id,
        queueId: "delivery",
        title: id,
        description: `Deliver ${id}`,
        ...extra,
      }),
    ),
  );
}

async function transition(
  facade: ObjectFacade,
  id: string,
  status: "active" | "planned" | "completed" | "cancelled",
  requestId = `${id}-${status}`,
) {
  const current = await facade.get("work_item", id);
  return completeWorkItem(
    source(
      await transitionTask(facade, {
        requestId,
        id,
        expectedChecksum: current.checksum,
        status,
        note: `Explicitly ${status}`,
      }),
    ),
  );
}

async function support(facade: ObjectFacade, directory: string, id: string) {
  const input = "export const accepted = true;\n";
  const artifact = "Inspected behavior matches the criterion.\n";
  await writeFile(path.join(directory, "subject.ts"), input);
  await writeFile(path.join(directory, "result.txt"), artifact);
  const stored = completeWorkItem(await facade.get("work_item", id));
  const object = appendVerificationObservation(stored.object, {
    id: `observed-${id}`,
    recordedAt: new Date().toISOString(),
    kind: "observed",
    state: "passed",
    criteria: (stored.object.acceptanceItems ?? []).map((criterion) => ({
      type: "work_acceptance",
      id: criterion.id,
      revision: criterion.revision,
    })),
    provenance: {
      probe: "Focused fixture inspection",
      workingTree: "dirty",
      inputsComplete: true,
      inputs: [{ root: "project", path: "subject.ts", checksum: checksum(input) }],
    },
    artifacts: [{ root: "project", path: "result.txt", checksum: checksum(artifact) }],
  });
  return completeWorkItem(
    await facade.update("work_item", id, object, stored.body, stored.checksum),
  );
}

test("generic, durable object and editor writes cannot remove task ownership or bypass completion", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    const stored = await task(fixture.framework, "guarded");
    const { task: _task, ...legacy } = stored.object;
    await expect(
      fixture.framework.update("work_item", "guarded", legacy, stored.body, stored.checksum),
    ).rejects.toMatchObject({ code: "TASK_CONTRACT_REQUIRED" });
    await expect(
      mutateWorkflow(fixture.framework, {
        requestId: "replace-without-queue",
        type: "work_item",
        id: "guarded",
        expectedChecksum: stored.checksum,
        payload: { operation: "replace", object: legacy },
        change: () => ({ object: legacy, body: stored.body }),
      }),
    ).rejects.toMatchObject({ code: "TASK_CONTRACT_REQUIRED" });
    await expect(
      fixture.framework.update(
        "work_item",
        "guarded",
        {
          ...stored.object,
          task: { ...stored.object.task, queueId: "another" },
        },
        stored.body,
        stored.checksum,
      ),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_IMMUTABLE" });
    await expect(
      updateProgress(fixture.framework, {
        id: "guarded",
        expectedChecksum: stored.checksum,
        status: "completed",
      }),
    ).rejects.toMatchObject({ code: "TASK_DOD_UNVERIFIED" });
    const editor = await createDiagramSource({
      config: fixture.framework.config,
      projectRoot: fixture.directory,
      definitions: fixture.framework.definitions,
      facade: fixture.framework,
    });
    try {
      const document = await editor.get("work_item", "guarded");
      await expect(
        editor.replace({
          type: "work_item",
          id: "guarded",
          object: { ...document.object, status: "completed" },
          body: document.body,
          expectedChecksum: document.checksum,
        }),
      ).rejects.toMatchObject({ code: "TASK_DOD_UNVERIFIED" });
      expect((await fixture.framework.get("work_item", "guarded")).checksum).toBe(stored.checksum);
      const queueDocument = await editor.get("task_queue", "delivery");
      const edited = await editor.replace({
        type: "task_queue",
        id: "delivery",
        object: { ...queueDocument.object, title: "Renamed queue" },
        body: queueDocument.body,
        expectedChecksum: queueDocument.checksum,
      });
      expect(edited.object.title).toBe("Renamed queue");
    } finally {
      await editor.close();
    }
  } finally {
    await fixture.close();
  }
});

test("task graph permits cross-queue project links but rejects scope errors and mixed completion deadlocks", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await createTaskQueue(fixture.framework, {
      requestId: "second-queue",
      name: "support",
      projectId: "project",
      title: "Support",
    });
    await queue(fixture.framework, "foreign", "another-project");
    const a = await task(fixture.framework, "a");
    const b = await task(fixture.framework, "b", { queueId: "support" });
    const foreign = await task(fixture.framework, "foreign-task", { queueId: "foreign" });
    await mutateTaskRelation(fixture.framework, {
      requestId: "a-start-b",
      id: "a",
      expectedChecksum: a.checksum,
      note: "Wait for prerequisite",
      action: "add",
      kind: "is-blocked-by",
      targetId: "b",
    });
    await expect(
      mutateTaskRelation(fixture.framework, {
        requestId: "b-finish-a",
        id: "b",
        expectedChecksum: b.checksum,
        note: "Mixed cycle",
        action: "add",
        kind: "requires-to-finish",
        targetId: "a",
      }),
    ).rejects.toMatchObject({ code: "TASK_DEPENDENCY_CYCLE" });
    await expect(
      mutateTaskRelation(fixture.framework, {
        requestId: "foreign-link",
        id: foreign.object.id,
        expectedChecksum: foreign.checksum,
        note: "Wrong project",
        action: "add",
        kind: "relates",
        targetId: "a",
      }),
    ).rejects.toMatchObject({ code: "TASK_RELATION_PROJECT" });
    await expect(
      task(fixture.framework, "wrong-parent", { queueId: "support", parentId: "a" }),
    ).rejects.toMatchObject({ code: "TASK_PARENT_QUEUE" });
    const parent = await task(fixture.framework, "parent");
    const child = await task(fixture.framework, "child", { parentId: parent.object.id });
    await expect(
      mutateTaskRelation(fixture.framework, {
        requestId: "child-start-parent",
        id: child.object.id,
        expectedChecksum: child.checksum,
        note: "Parent waits for child",
        action: "add",
        kind: "is-blocked-by",
        targetId: parent.object.id,
      }),
    ).rejects.toMatchObject({ code: "TASK_DEPENDENCY_CYCLE" });
    await mutateTaskRelation(fixture.framework, {
      requestId: "parent-info-child",
      id: parent.object.id,
      expectedChecksum: parent.checksum,
      note: "Informational",
      action: "add",
      kind: "relates",
      targetId: child.object.id,
    });
    await mutateTaskRelation(fixture.framework, {
      requestId: "child-info-parent",
      id: child.object.id,
      expectedChecksum: child.checksum,
      note: "Reverse informational",
      action: "add",
      kind: "relates",
      targetId: parent.object.id,
    });
    expect((await fixture.framework.get("work_item", "b")).checksum).toBe(b.checksum);
  } finally {
    await fixture.close();
  }
});

test("archives and deletes preserve project, queue and task ownership without orphaning references", async () => {
  const fixture = await workflowFixture();
  try {
    const q = await queue(fixture.framework);
    const target = await task(fixture.framework, "target");
    await expect(
      updateTaskQueue(fixture.framework, {
        requestId: "archive-open",
        id: "delivery",
        expectedChecksum: q.checksum,
        status: "archived",
        note: "Archive",
      }),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_OPEN_WORK" });
    await expect(
      fixture.framework.delete("work_item", "target", target.checksum),
    ).rejects.toMatchObject({ code: "TASK_NOT_CLOSED" });
    const project = await fixture.framework.get("project", "project");
    await expect(
      fixture.framework.delete("project", "project", project.checksum),
    ).rejects.toMatchObject({ code: "TASK_PROJECT_NOT_EMPTY" });
    await task(fixture.framework, "reference", { relatesTo: ["target"] });
    const cancelledTarget = await transition(fixture.framework, "target", "cancelled");
    const cancelledReference = await transition(fixture.framework, "reference", "cancelled");
    await expect(
      fixture.framework.delete("work_item", "target", cancelledTarget.checksum),
    ).rejects.toMatchObject({ code: "TASK_REFERENCED" });
    const archived = source(
      await updateTaskQueue(fixture.framework, {
        requestId: "archive-closed",
        id: "delivery",
        expectedChecksum: q.checksum,
        status: "archived",
        note: "Closed all work",
      }),
    );
    await expect(task(fixture.framework, "later")).rejects.toMatchObject({
      code: "TASK_QUEUE_ARCHIVED",
    });
    await expect(
      fixture.framework.delete("task_queue", "delivery", archived.checksum),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_NOT_EMPTY" });
    await updateTaskQueue(fixture.framework, {
      requestId: "reopen-queue",
      id: "delivery",
      expectedChecksum: archived.checksum,
      status: "active",
      note: "Remove references",
    });
    const unlinked = source(
      await mutateTaskRelation(fixture.framework, {
        requestId: "unlink",
        id: "reference",
        expectedChecksum: cancelledReference.checksum,
        note: "Remove outgoing reference",
        action: "remove",
        kind: "relates",
        targetId: "target",
      }),
    );
    await fixture.framework.delete("work_item", "target", cancelledTarget.checksum);
    await fixture.framework.delete("work_item", "reference", unlinked.checksum);
    const emptyQueue = await fixture.framework.get("task_queue", "delivery");
    await fixture.framework.delete("task_queue", "delivery", emptyQueue.checksum);
    await fixture.framework.delete("project", "project", project.checksum);
  } finally {
    await fixture.close();
  }
});

test("completion requires current DoD, stages, children and finish dependencies while dates remain server-owned", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await task(fixture.framework, "prerequisite", {
      dod: [{ id: "verified", text: "Prerequisite verified" }],
    });
    await task(fixture.framework, "parent", {
      dod: [{ id: "verified", text: "Parent verified" }],
      stages: [{ id: "implementation", text: "Implement behavior" }],
      requiresToFinish: ["prerequisite"],
    });
    await task(fixture.framework, "child", { parentId: "parent" });
    const active = await transition(fixture.framework, "parent", "active");
    expect(typeof active.object.task?.startedAt).toBe("string");
    await support(fixture.framework, fixture.directory, "parent");
    await expect(
      transition(fixture.framework, "parent", "completed", "pending-stage"),
    ).rejects.toMatchObject({ code: "TASK_FINISH_BLOCKED" });
    let parent = completeWorkItem(await fixture.framework.get("work_item", "parent"));
    parent = completeWorkItem(
      source(
        await mutateTaskChecklist(fixture.framework, {
          requestId: "stage-done",
          id: "parent",
          expectedChecksum: parent.checksum,
          note: "Implementation inspected",
          list: "stages",
          action: "set-status",
          entryId: "implementation",
          status: "done",
          evidence: "Reviewed changed behavior",
        }),
      ),
    );
    await expect(
      transition(fixture.framework, "parent", "completed", "open-child"),
    ).rejects.toMatchObject({ code: "TASK_CHILDREN_OPEN" });
    await transition(fixture.framework, "child", "cancelled");
    await expect(
      transition(fixture.framework, "parent", "completed", "finish-dependency"),
    ).rejects.toMatchObject({ code: "TASK_DEPENDENCY_INCOMPLETE" });
    await support(fixture.framework, fixture.directory, "prerequisite");
    await transition(fixture.framework, "prerequisite", "completed");
    expect((await inspectTaskReadiness(fixture.framework, { id: "parent" })).finish.state).toBe(
      "ready",
    );
    const completed = await transition(fixture.framework, "parent", "completed");
    expect(typeof completed.object.task?.completedAt).toBe("string");
    expect(completed.object.task?.startedAt).toBe(active.object.task?.startedAt);
    await expect(
      transition(fixture.framework, "child", "planned", "reopen-child"),
    ).rejects.toMatchObject({ code: "TASK_PARENT_CLOSED" });
    await expect(
      mutateTaskChecklist(fixture.framework, {
        requestId: "revise-done",
        id: "parent",
        expectedChecksum: completed.checksum,
        note: "New acceptance wording",
        list: "dod",
        action: "revise",
        entryId: "verified",
        text: "A different condition",
      }),
    ).rejects.toMatchObject({ code: "TASK_REOPEN_REQUIRED" });
    const reopened = await transition(fixture.framework, "parent", "planned");
    expect(reopened.object.task?.completedAt).toBeNull();
    expect(reopened.object.task?.startedAt).toBe(active.object.task?.startedAt);
    await writeFile(path.join(fixture.directory, "subject.ts"), "changed input\n");
    await expect(
      transition(fixture.framework, "parent", "completed", "stale-dod"),
    ).rejects.toMatchObject({ code: "TASK_DOD_UNVERIFIED" });
    expect((await fixture.framework.get("work_item", "parent")).checksum).toBe(reopened.checksum);
  } finally {
    await fixture.close();
  }
});

test("scheduled tasks cannot be claimed or activated through workflow compatibility routes", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    const future = await task(fixture.framework, "future", {
      scheduledAt: "2099-01-01T00:00:00.000Z",
    });
    await expect(
      claimWork(fixture.framework, { requestId: "claim-future", id: "future", owner: "worker" }),
    ).rejects.toMatchObject({ code: "WORK_NOT_READY" });
    await expect(
      updateProgress(fixture.framework, {
        id: "future",
        expectedChecksum: future.checksum,
        status: "active",
      }),
    ).rejects.toMatchObject({ code: "TASK_NOT_READY" });
    const available = source(
      await updateTask(fixture.framework, {
        requestId: "clear-schedule",
        id: "future",
        expectedChecksum: future.checksum,
        note: "Start now",
        scheduledAt: null,
      }),
    );
    const active = await transition(fixture.framework, "future", "active");
    expect(active.checksum).not.toBe(available.checksum);
    const candidate = {
      ...active.object,
      task: { ...active.object.task, startedAt: "2000-01-01T00:00:00.000Z" },
    };
    const unchangedDate = completeWorkItem(
      await fixture.framework.update(
        "work_item",
        "future",
        candidate,
        active.body,
        active.checksum,
      ),
    );
    expect(unchangedDate.object.task?.startedAt).toBe(active.object.task?.startedAt);
    const cancelled = await transition(fixture.framework, "future", "cancelled");
    await expect(transition(fixture.framework, "future", "completed")).rejects.toMatchObject({
      code: "TASK_REOPEN_REQUIRED",
    });
    expect((await fixture.framework.get("work_item", "future")).checksum).toBe(cancelled.checksum);
  } finally {
    await fixture.close();
  }
});

test("completion cannot bypass a reopened transitive start prerequisite", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await task(fixture.framework, "c", { dod: [{ id: "done", text: "C verified" }] });
    await support(fixture.framework, fixture.directory, "c");
    await transition(fixture.framework, "c", "completed");
    await task(fixture.framework, "b", {
      dependencies: ["c"],
      dod: [{ id: "done", text: "B verified" }],
    });
    await support(fixture.framework, fixture.directory, "b");
    await transition(fixture.framework, "b", "completed");
    await task(fixture.framework, "a", {
      dependencies: ["b"],
      dod: [{ id: "done", text: "A verified" }],
    });
    await support(fixture.framework, fixture.directory, "a");
    await transition(fixture.framework, "c", "active", "reopen-c");
    expect((await inspectTaskReadiness(fixture.framework, { id: "a" })).finish.state).toBe(
      "blocked",
    );
    const before = await fixture.framework.get("work_item", "a");
    await expect(transition(fixture.framework, "a", "completed")).rejects.toMatchObject({
      code: "TASK_START_DEPENDENCIES_UNREADY",
    });
    expect((await fixture.framework.get("work_item", "a")).checksum).toBe(before.checksum);
  } finally {
    await fixture.close();
  }
});

test("structural task guards reject invalid writes and leave sources unchanged", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    const before = await fixture.framework.get("task_queue", "delivery");

    // TASK_QUEUE_PROJECT_IMMUTABLE: the owning project cannot move.
    await expect(
      fixture.framework.update(
        "task_queue",
        "delivery",
        { ...before.object, relations: { project: "somewhere-else" } },
        before.body,
        before.checksum,
      ),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_PROJECT_IMMUTABLE" });
    expect((await fixture.framework.get("task_queue", "delivery")).checksum).toBe(before.checksum);

    // TASK_SELF_RELATION: a task cannot be its own parent.
    await expect(
      task(fixture.framework, "self-parent", { parentId: "self-parent" }),
    ).rejects.toMatchObject({
      code: "TASK_SELF_RELATION",
    });

    const rel = await task(fixture.framework, "rel-self");
    // TASK_SELF_RELATION: a task cannot relate to itself.
    await expect(
      mutateTaskRelation(fixture.framework, {
        requestId: "rel-self-add",
        id: "rel-self",
        expectedChecksum: rel.checksum,
        note: "Reject a self relation",
        action: "add",
        kind: "relates",
        targetId: "rel-self",
      }),
    ).rejects.toMatchObject({ code: "TASK_SELF_RELATION" });
    expect((await fixture.framework.get("work_item", "rel-self")).checksum).toBe(rel.checksum);

    // TASK_RELATION_UNRESOLVED: typed relations must resolve to queued tasks.
    await expect(
      mutateTaskRelation(fixture.framework, {
        requestId: "rel-unresolved-add",
        id: "rel-self",
        expectedChecksum: rel.checksum,
        note: "Reject a dangling relation",
        action: "add",
        kind: "relates",
        targetId: "missing-task",
      }),
    ).rejects.toMatchObject({ code: "TASK_RELATION_UNRESOLVED" });
    expect((await fixture.framework.get("work_item", "rel-self")).checksum).toBe(rel.checksum);

    // TASK_CONVERSION_REQUIRED: a legacy record cannot silently become a queued task.
    const planned = await planProgress(fixture.framework, {
      name: "legacy-record",
      title: "Legacy record",
      outcome: "Earlier caller intent",
    });
    const legacy = completeWorkItem(await fixture.framework.get("work_item", planned.id));
    const donor = await task(fixture.framework, "donor-task");
    await expect(
      fixture.framework.update(
        "work_item",
        legacy.object.id,
        { ...legacy.object, task: donor.object.task },
        legacy.body,
        legacy.checksum,
      ),
    ).rejects.toMatchObject({ code: "TASK_CONVERSION_REQUIRED" });
    expect((await fixture.framework.get("work_item", legacy.object.id)).checksum).toBe(
      legacy.checksum,
    );

    // TASK_STAGE_REVISION: a stage contract cannot change while keeping done evidence.
    const staged = await task(fixture.framework, "staged", {
      stages: [{ id: "implement", text: "Implement" }],
    });
    const done = completeWorkItem(
      source(
        await mutateTaskChecklist(fixture.framework, {
          requestId: "stage-done",
          id: "staged",
          expectedChecksum: staged.checksum,
          note: "Implementation verified",
          list: "stages",
          action: "set-status",
          entryId: "implement",
          status: "done",
          evidence: "Reviewed the diff against the criterion",
        }),
      ),
    );
    const tamperedStage = {
      ...done.object.task!.stages[0],
      text: "Implement and verify",
      revision: stageRevision("Implement and verify", true),
    };
    await expect(
      fixture.framework.update(
        "work_item",
        staged.object.id,
        {
          ...done.object,
          task: { ...done.object.task, stages: [tamperedStage] },
        },
        done.body,
        done.checksum,
      ),
    ).rejects.toMatchObject({ code: "TASK_STAGE_REVISION" });
    expect((await fixture.framework.get("work_item", staged.object.id)).checksum).toBe(
      done.checksum,
    );
  } finally {
    await fixture.close();
  }
});

test("completion requires criterion evidence saved before the status change", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await task(fixture.framework, "bundled", {
      dod: [{ id: "done", text: "Bundled criterion accepted" }],
    });
    const input = "export const accepted = true;\n";
    const artifact = "Inspected behavior matches the criterion.\n";
    await writeFile(path.join(fixture.directory, "subject.ts"), input);
    await writeFile(path.join(fixture.directory, "result.txt"), artifact);
    const stored = completeWorkItem(await fixture.framework.get("work_item", "bundled"));
    const ledger = appendVerificationObservation(stored.object, {
      id: "observed-bundled",
      recordedAt: new Date().toISOString(),
      kind: "observed",
      state: "passed",
      criteria: (stored.object.acceptanceItems ?? []).map((criterion) => ({
        type: "work_acceptance",
        id: criterion.id,
        revision: criterion.revision,
      })),
      provenance: {
        probe: "Focused fixture inspection",
        workingTree: "dirty",
        inputsComplete: true,
        inputs: [{ root: "project", path: "subject.ts", checksum: checksum(input) }],
      },
      artifacts: [{ root: "project", path: "result.txt", checksum: checksum(artifact) }],
    });
    // One bundled write that carries both the verification ledger and the status change is rejected.
    await expect(
      fixture.framework.update(
        "work_item",
        "bundled",
        { ...ledger, status: "completed" },
        stored.body,
        stored.checksum,
      ),
    ).rejects.toMatchObject({ code: "TASK_VERIFY_BEFORE_COMPLETE" });
    expect((await fixture.framework.get("work_item", "bundled")).checksum).toBe(stored.checksum);
    // The documented two-step sequence succeeds: the ledger is saved first, then completion.
    await fixture.framework.update("work_item", "bundled", ledger, stored.body, stored.checksum);
    const completed = await transition(fixture.framework, "bundled", "completed");
    expect(completed.object.status).toBe("completed");
  } finally {
    await fixture.close();
  }
});

test("task updates and transitions fail closed on archived queues, retired projects and unverifiable owners", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await task(fixture.framework, "frozen");
    // Archiving the queue freezes every task mutation against it.
    // Only a closed queue may archive, so close the task first; the archive must still freeze it.
    const closed = await transition(fixture.framework, "frozen", "cancelled", "frozen-close");
    // Archiving the queue freezes every task mutation against it.
    const queueCurrent = await fixture.framework.get("task_queue", "delivery");
    await updateTaskQueue(fixture.framework, {
      requestId: "freeze-queue",
      id: "delivery",
      expectedChecksum: queueCurrent.checksum,
      note: "Freeze the queue",
      status: "archived",
    });
    await expect(
      updateTask(fixture.framework, {
        requestId: "frozen-update",
        id: "frozen",
        expectedChecksum: closed.checksum,
        note: "Update after archive",
        nextAction: "Wait",
      }),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_ARCHIVED" });
    await expect(
      transition(fixture.framework, "frozen", "active", "frozen-activate"),
    ).rejects.toMatchObject({
      code: "TASK_QUEUE_ARCHIVED",
    });
    expect((await fixture.framework.get("work_item", "frozen")).checksum).toBe(closed.checksum);
    // Restoring the queue lets the project retire freeze the same mutations.
    const archivedQueue = await fixture.framework.get("task_queue", "delivery");
    await updateTaskQueue(fixture.framework, {
      requestId: "restore-queue",
      id: "delivery",
      expectedChecksum: archivedQueue.checksum,
      note: "Restore the queue",
      status: "active",
    });
    const projectCurrent = await fixture.framework.get("project", "project");
    await fixture.framework.update(
      "project",
      "project",
      { ...projectCurrent.object, retiredAt: new Date() },
      projectCurrent.body,
      projectCurrent.checksum,
    );
    const beforeRetire = closed;
    await expect(
      updateTask(fixture.framework, {
        requestId: "retired-update",
        id: "frozen",
        expectedChecksum: beforeRetire.checksum,
        note: "Update after retirement",
        nextAction: "Wait",
      }),
    ).rejects.toMatchObject({ code: "TASK_PROJECT_RETIRED" });
    await expect(
      transition(fixture.framework, "frozen", "active", "retired-activate"),
    ).rejects.toMatchObject({ code: "TASK_PROJECT_RETIRED" });
    expect((await fixture.framework.get("work_item", "frozen")).checksum).toBe(
      beforeRetire.checksum,
    );
    // Restoring the project, a partial queue source still fails closed.
    const retiredProject = await fixture.framework.get("project", "project");
    await fixture.framework.update(
      "project",
      "project",
      { ...retiredProject.object, retiredAt: null },
      retiredProject.body,
      retiredProject.checksum,
    );
    const originalGet = fixture.framework.get.bind(fixture.framework);
    fixture.framework.get = (async (type: string, id: string, signal?: AbortSignal) => {
      const observed = await originalGet(type, id, signal);
      return type === "task_queue" ? { ...observed, partial: true } : observed;
    }) as typeof fixture.framework.get;
    try {
      await expect(
        updateTask(fixture.framework, {
          requestId: "unverified-update",
          id: "frozen",
          expectedChecksum: beforeRetire.checksum,
          note: "Update against a partial queue",
          nextAction: "Wait",
        }),
      ).rejects.toMatchObject({ code: "TASK_QUEUE_UNVERIFIED" });
      await expect(
        transition(fixture.framework, "frozen", "active", "unverified-activate"),
      ).rejects.toMatchObject({ code: "TASK_QUEUE_UNVERIFIED" });
    } finally {
      fixture.framework.get = originalGet;
    }
    // And a partial project source fails closed as well.
    fixture.framework.get = (async (type: string, id: string, signal?: AbortSignal) => {
      const observed = await originalGet(type, id, signal);
      return type === "project" ? { ...observed, partial: true } : observed;
    }) as typeof fixture.framework.get;
    try {
      await expect(
        updateTask(fixture.framework, {
          requestId: "unverified-project-update",
          id: "frozen",
          expectedChecksum: beforeRetire.checksum,
          note: "Update against a partial project",
          nextAction: "Wait",
        }),
      ).rejects.toMatchObject({ code: "TASK_PROJECT_UNVERIFIED" });
    } finally {
      fixture.framework.get = originalGet;
    }
    expect((await fixture.framework.get("work_item", "frozen")).checksum).toBe(
      beforeRetire.checksum,
    );
  } finally {
    await fixture.close();
  }
});

test("cancelling a completed task preserves its completion timestamp", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await task(fixture.framework, "keep-date", { dod: [{ id: "done", text: "Verified" }] });
    await support(fixture.framework, fixture.directory, "keep-date");
    const completed = await transition(
      fixture.framework,
      "keep-date",
      "completed",
      "keep-date-complete",
    );
    expect(completed.object.task!.completedAt).toEqual(expect.any(String));
    const cancelled = await transition(
      fixture.framework,
      "keep-date",
      "cancelled",
      "keep-date-cancel",
    );
    expect(cancelled.object.status).toBe("cancelled");
    expect(cancelled.object.task!.completedAt).toBe(completed.object.task!.completedAt);
  } finally {
    await fixture.close();
  }
});

test("generic readiness ignores the configured task project root while task readiness uses it", async () => {
  const fixture = await workflowFixture();
  try {
    await queue(fixture.framework);
    await task(fixture.framework, "evidence-source", { dod: [{ id: "done", text: "Verified" }] });
    await support(fixture.framework, fixture.directory, "evidence-source");
    await transition(fixture.framework, "evidence-source", "completed", "evidence-source-complete");
    await task(fixture.framework, "root-scope", {
      dependencies: ["evidence-source"],
      dod: [{ id: "done", text: "Root scope verified" }],
    });
    // Hosts that configure a task project root: the tasks surface assesses it, the generic surface does not.
    configureTaskProjectRoot(fixture.framework, fixture.directory);
    const generic = await inspectReadyWork(fixture.framework, "root-scope");
    expect(generic.dependencies.find((entry) => entry.id === "evidence-source")?.state).toBe(
      "indeterminate",
    );
    expect(generic.reasons.map((reason) => reason.code)).toContain("DEPENDENCY_VERIFICATION_GAP");
    const taskView = await inspectTaskReadiness(fixture.framework, { id: "root-scope" });
    expect(taskView.start.dependencies.find((entry) => entry.id === "evidence-source")?.state).toBe(
      "ready",
    );
    expect(taskView.start.reasons.map((reason) => reason.code)).not.toContain(
      "DEPENDENCY_VERIFICATION_GAP",
    );
  } finally {
    await fixture.close();
  }
});
