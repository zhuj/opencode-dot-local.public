import "reflect-metadata";
import { expect, test } from "bun:test";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { PlanningTaskMutationResult } from "#diagram/dot-local/storage-contracts.js";
import { startServer } from "#diagram/server/api.js";
import { planningNativeFixture } from "../../test/helpers/planning-native-fixture.ts";
import { updateTaskQueue } from "../subsystems/progress/queue/mutations.ts";

function created(result: PlanningTaskMutationResult) {
  if (!result.source) throw new Error("Expected a projected native task");
  return result;
}

test("planning task creation uses the native task contract and preserves durable retries across repository reopen", async () => {
  const runtime = await planningNativeFixture();
  const { repository, modelId, queueId, framework } = runtime;
  let reopened: DotLocalRepository | undefined;
  try {
    const request = {
      requestId: "planning-create-task",
      queueId,
      name: "native-task",
      title: "Plan the work",
      description: "A canonical work item shared by every planning scope.",
      kind: "story" as const,
      owner: "Ada",
      body: "# Native task\n",
      stages: [{ id: "design", text: "Review the design" }],
      dod: [{ id: "accepted", text: "The outcome is accepted" }],
    };
    const first = created(await repository.createPlanningTask(modelId, request));
    expect(first.mutationReceipt.requestId).toBe(request.requestId);
    expect(first.mutationReceipt.type).toBe("work_item");
    expect(first.mutationReceipt.checksum).toBe(first.source!.checksum);
    expect(first.source!.object).toMatchObject({
      id: "native-task",
      title: request.title,
      description: request.description,
      outcome: request.description,
      status: "planned",
      owner: "Ada",
      verification: { state: "pending" },
      task: {
        queueId,
        kind: "story",
        deadline: null,
        scheduledAt: null,
        startedAt: null,
        completedAt: null,
        stages: [{ id: "design", text: "Review the design", required: true, status: "pending" }],
      },
    });
    expect(first.source!.body).toBe(request.body);
    expect(first.snapshot!.document.entities[first.source!.entityId]?.properties).toMatchObject({
      sourceType: "work_item",
      sourceId: "native-task",
      sourceChecksum: first.source!.checksum,
      taskQueueId: queueId,
    });
    const stored = await framework.get("work_item", "native-task");
    expect(stored.checksum).toBe(first.source!.checksum);
    expect(stored.body).toBe(request.body);

    await repository.close();
    reopened = new DotLocalRepository(runtime.host.storagePaths, undefined, runtime.host);
    const retry = created(await reopened.createPlanningTask(modelId, request));
    expect(retry.mutationReceipt).toEqual(first.mutationReceipt);
    expect(retry.source).toEqual(first.source);
    expect(retry.snapshot!.checksum).toBe(first.snapshot!.checksum);
    expect((await reopened.listSources(modelId, { type: "work_item" })).total).toBe(1);
    await expect(
      reopened.createPlanningTask(modelId, { ...request, title: "Different intent" }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });
    expect((await framework.get("work_item", "native-task")).checksum).toBe(stored.checksum);
  } finally {
    await reopened?.close();
    await runtime.close();
  }
});

test("planning task creation keeps queue workflow guards and writes no task into an archived queue", async () => {
  const runtime = await planningNativeFixture();
  try {
    const queue = await runtime.framework.get("task_queue", runtime.queueId);
    await updateTaskQueue(runtime.framework, {
      requestId: "archive-planning-queue",
      id: runtime.queueId,
      expectedChecksum: queue.checksum,
      note: "This queue is closed for new work.",
      status: "archived",
    });
    await expect(
      runtime.repository.createPlanningTask(runtime.modelId, {
        requestId: "planning-archived-task",
        queueId: runtime.queueId,
        name: "archived-task",
        title: "Unavailable task",
        description: "Creation must respect the active queue rule.",
      }),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_ARCHIVED" });
    await expect(runtime.framework.get("work_item", "archived-task")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  } finally {
    await runtime.close();
  }
});

test("planning task creation rejects projection capacity before native source or receipt publication", async () => {
  const runtime = await planningNativeFixture({ projectionLimits: { entities: 2 } });
  try {
    const before = await runtime.repository.get(runtime.modelId);
    await expect(
      runtime.repository.createPlanningTask(runtime.modelId, {
        requestId: "planning-capacity-task",
        queueId: runtime.queueId,
        name: "capacity-task",
        title: "Too much projected work",
        description: "A task must fit before its native source is committed.",
      }),
    ).rejects.toMatchObject({ code: "PROJECTION_CAPACITY", status: 413 });
    await expect(runtime.framework.get("work_item", "capacity-task")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await runtime.repository.get(runtime.modelId)).checksum).toBe(before.checksum);
  } finally {
    await runtime.close();
  }
});

test("a committed planning task retains its native receipt when projection fails and retries do not create it twice", async () => {
  const runtime = await planningNativeFixture();
  const create = runtime.mount.framework.createTask;
  const brokenView = join(runtime.storage, "views", "invalid.yaml");
  try {
    runtime.mount.framework.createTask = async (...args) => {
      const result = await create(...args);
      await writeFile(brokenView, "id: invalid\nname: [unterminated\n");
      return result;
    };
    const request = {
      requestId: "planning-projection-blocked",
      queueId: runtime.queueId,
      name: "committed-task",
      title: "Saved native task",
      description: "The source receipt survives a later projection failure.",
    };
    const first = await runtime.repository.createPlanningTask(runtime.modelId, request);
    expect(first).toMatchObject({
      committed: true,
      projection: { status: "blocked" },
      receipt: { type: "work_item", id: "committed-task" },
    });
    const stored = await runtime.framework.get("work_item", "committed-task");
    expect(first.mutationReceipt.checksum).toBe(stored.checksum);
    runtime.mount.framework.createTask = create;
    const retry = await runtime.repository.createPlanningTask(runtime.modelId, request);
    expect(retry).toMatchObject({ committed: true, projection: { status: "blocked" } });
    expect(retry.mutationReceipt).toEqual(first.mutationReceipt);
    expect((await runtime.framework.get("work_item", "committed-task")).checksum).toBe(
      stored.checksum,
    );
    expect(
      (await runtime.repository.listSources(runtime.modelId, { type: "work_item" })).total,
    ).toBe(1);
    await unlink(brokenView);
    await runtime.repository.reconcile(runtime.modelId);
    const repaired = created(await runtime.repository.createPlanningTask(runtime.modelId, request));
    expect(repaired.mutationReceipt).toEqual(first.mutationReceipt);
    expect(repaired.source!.checksum).toBe(stored.checksum);
  } finally {
    runtime.mount.framework.createTask = create;
    await unlink(brokenView).catch(() => undefined);
    await runtime.close();
  }
});

test("planning task HTTP uses the exact native request contract and preserves its receipt", async () => {
  const runtime = await planningNativeFixture();
  const app = await startServer({
    ...runtime.host,
    storagePaths: runtime.host.storagePaths,
    port: 0,
  });
  try {
    const endpoint = `${app.url}/api/storages/${runtime.modelId}/planning/tasks`;
    const request = {
      requestId: "planning-http-task",
      queueId: runtime.queueId,
      name: "http-task",
      title: "Task from Gantt",
      description: "Use the shared task workflow from the planning interface.",
    };
    const post = (value: unknown, suffix = "") =>
      fetch(endpoint + suffix, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify(value),
      });
    expect((await fetch(endpoint)).status).toBe(405);
    expect((await post({ ...request, unexpected: true })).status).toBe(400);
    expect((await post({ ...request, requestId: undefined })).status).toBe(400);
    expect((await post(request, "?unexpected=true")).status).toBe(400);
    expect(
      (
        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        })
      ).status,
    ).toBe(403);
    const response = await post(request);
    expect(response.status).toBe(201);
    const first = created((await response.json()) as PlanningTaskMutationResult);
    expect(first.source!.object).toMatchObject({
      id: "http-task",
      task: { queueId: runtime.queueId },
      status: "planned",
    });
    expect(first.mutationReceipt.requestId).toBe(request.requestId);
    const repeated = await post(request);
    expect(repeated.status).toBe(201);
    expect(((await repeated.json()) as PlanningTaskMutationResult).mutationReceipt).toEqual(
      first.mutationReceipt,
    );
    expect((await post({ ...request, title: "Conflicting request" })).status).toBe(409);
    expect((await runtime.framework.get("work_item", "http-task")).checksum).toBe(
      first.source!.checksum,
    );
  } finally {
    await app.close();
    await runtime.close();
  }
});
