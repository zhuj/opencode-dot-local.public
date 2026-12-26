import { expect, test } from "bun:test";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Schema } from "effect";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../../test/helpers/object-fields-fixture.ts";
import { BaseObjectSchema } from "../../../../base-schema.ts";
import { defineConfig } from "../../../../lib/config.ts";
import { FrameworkError } from "../../../../lib/errors.ts";
import { ObjectRegistry } from "../../../../lib/registry.ts";
import type {
  ObjectDefinition,
  ObjectFacade,
  ObjectListResult,
  StoredObject,
} from "../../../../lib/types.ts";
import { memoryDefinition } from "../../../memory/registry.ts";
import { purgeDeletedObject, withWorkflowGuards } from "../../../workflows/mutations.ts";
import { previewPlan, publishPlan } from "../../../workflows/plans.ts";
import type { PlanContract } from "../../../workflows/workflow-record-schemas.ts";
import { planProgress } from "../../mutations.ts";
import { createTasksRegistry } from "../../registry.ts";
import { loadTaskInventory } from "../inventory.ts";
import { createTask, transitionTask, updateTaskQueue } from "../mutations.ts";
import { seedQueue, taskResult, withTasksClient } from "./fixture.ts";

/** A legacy plugin can implement guarded CRUD without the newer durable mutation protocol. */
function legacyFacade(definitions = createTasksRegistry().definitions) {
  const registry = new ObjectRegistry(definitions);
  const sources = new Map<string, StoredObject>();
  const deletions: string[] = [];
  let revision = 0;
  const key = (type: string, id: string) => JSON.stringify([type, id.toLowerCase()]);
  const current = (type: string, id: string) => {
    const source = sources.get(key(type, id));
    if (!source) throw new FrameworkError("NOT_FOUND", "The source does not exist.");
    return source;
  };
  const save = (type: string, object: unknown, body: string) => {
    const decoded = registry.decode(type, object);
    const source = {
      type,
      object: decoded,
      body,
      path: `${registry.get(type).directory}/${decoded.id}.md`,
      checksum: (++revision).toString(16).padStart(64, "0"),
    };
    sources.set(key(type, decoded.id), source);
    return source;
  };
  const facade: ObjectFacade = {
    definitions,
    config: defineConfig({ writes: { checksumGuard: true } }),
    async create(type, object, body = "") {
      return save(type, object, body);
    },
    async get(type, id) {
      return current(type, id);
    },
    async update(type, id, object, body, expectedChecksum) {
      if (current(type, id).checksum !== expectedChecksum)
        throw new FrameworkError("CHECKSUM_CONFLICT", "The revision changed.");
      return save(type, object, body);
    },
    async delete(type, id, expectedChecksum) {
      deletions.push(key(type, id));
      if (current(type, id).checksum !== expectedChecksum)
        throw new FrameworkError("CHECKSUM_CONFLICT", "The revision changed.");
      sources.delete(key(type, id));
      return { type, id, deleted: true };
    },
    async list(type, options = {}) {
      const objects = [...sources.values()].filter((source) => source.type === type);
      const offset = options.offset ?? 0;
      return {
        objects: objects.slice(offset, offset + (options.limit ?? 100)),
        total: objects.length,
      };
    },
    async search() {
      throw new Error("Unused fixture capability");
    },
    async relations() {
      throw new Error("Unused fixture capability");
    },
    async resync() {
      throw new Error("Unused fixture capability");
    },
    status() {
      return {};
    },
    async close() {},
  };
  return { facade, deletions };
}

test("no-mutate project deletion fails closed before inspecting sources", async () => {
  const { facade, deletions } = legacyFacade();
  const project = await facade.create(
    "project",
    fieldsObject("project", { id: "empty-project", name: "empty-project" }),
  );
  const guarded = withWorkflowGuards(facade);
  await expect(guarded.delete("project", project.object.id, "stale")).rejects.toMatchObject({
    code: "CAPABILITY_UNAVAILABLE",
  });
  await expect(
    guarded.delete("project", project.object.id, project.checksum),
  ).rejects.toMatchObject({ code: "CAPABILITY_UNAVAILABLE" });
  guarded.sourceGraph = async () => ({
    nodes: [],
    complete: false,
    observedAt: new Date().toISOString(),
    consistency: "non-transactional",
    issues: [{ code: "INCOMPLETE", message: "An unreadable source could own a queue." }],
  });
  await expect(
    guarded.delete("project", project.object.id, project.checksum),
  ).rejects.toMatchObject({ code: "CAPABILITY_UNAVAILABLE" });
  expect(deletions).toHaveLength(0);
});

test("an unrelated custom work_item schema keeps its own claim and task fields when task_queue is registered", async () => {
  const CustomWorkSchema = Schema.Struct({
    ...BaseObjectSchema.fields,
    claim: Schema.String,
    claimFence: Schema.Number,
    task: Schema.String,
  });
  const definitions: readonly ObjectDefinition[] = createTasksRegistry().definitions.map(
    (definition) =>
      definition.name === "work_item"
        ? {
            name: "work_item",
            directory: "custom-work",
            description: "Unrelated plugin records",
            schema: CustomWorkSchema,
          }
        : definition,
  );
  const { facade } = legacyFacade(definitions);
  const guarded = withWorkflowGuards(facade);
  const now = new Date();
  const custom = await guarded.create("work_item", {
    id: "custom-record",
    name: "custom-record",
    title: "Custom claim",
    description: "A claim is ordinary plugin data",
    createdAt: now,
    updatedAt: now,
    retiredAt: null,
    tags: {},
    metadata: {},
    claim: "authored assertion",
    claimFence: 7,
    task: "unrelated meaning",
  });
  const updated = await guarded.update(
    "work_item",
    custom.object.id,
    {
      ...custom.object,
      claim: "changed assertion",
      claimFence: 8,
      task: "changed meaning",
    },
    "Updated custom body",
    custom.checksum,
  );
  expect(updated.object).toMatchObject({
    claim: "changed assertion",
    claimFence: 8,
    task: "changed meaning",
  });
  expect(updated.body).toBe("Updated custom body");
  await expect(
    guarded.delete("work_item", updated.object.id, updated.checksum),
  ).rejects.toMatchObject({
    code: "CAPABILITY_UNAVAILABLE",
  });
  expect(await guarded.get("work_item", updated.object.id)).toEqual(updated);
});

test("compatibility deletes never remove a replacement queued task at the same id", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const legacy = await planProgress(framework, {
      name: "reused-id",
      title: "Legacy record",
      outcome: "Earlier caller intent",
    });
    const staleChecksum = legacy.checksum;
    // Replace the legacy source with a queued task at the same ID between the
    // caller's read and the delete's lock-held re-check. The delete must not
    // remove the replacement task, and the source must remain untouched.
    await framework.delete("work_item", legacy.id, staleChecksum);
    const tombstone = (await framework.list("work_item", { visibility: "hidden" })).objects.find(
      ({ object }) => object.id === legacy.id,
    );
    if (!tombstone) throw new Error("Missing work item tombstone.");
    await purgeDeletedObject(framework, {
      type: "work_item",
      id: legacy.id,
      expectedChecksum: tombstone.checksum,
      cutoff: Date.now(),
    });
    const created = taskResult(
      await createTask(framework, {
        requestId: "replacement-create",
        name: legacy.id,
        queueId: queue.object.id,
        title: "Replacement task",
        description: "Another caller owns this new record",
      }),
    );
    const replacement = taskResult(
      await transitionTask(framework, {
        requestId: "replacement-cancel",
        id: created.object.id,
        expectedChecksum: created.checksum,
        note: "Explicit cancellation",
        status: "cancelled",
      }),
    );
    await expect(framework.delete("work_item", legacy.id, staleChecksum)).rejects.toMatchObject({
      code: "CHECKSUM_CONFLICT",
    });
    expect((await framework.get("work_item", legacy.id)).checksum).toBe(replacement.checksum);
  });
});

test("closed task deletion still requires an active queue", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const created = taskResult(
      await createTask(framework, {
        requestId: "archive-delete-create",
        name: "archived-task",
        queueId: queue.object.id,
        title: "Closed task",
        description: "Archive applies to every task mutation",
      }),
    );
    const closed = taskResult(
      await transitionTask(framework, {
        requestId: "archive-delete-close",
        id: created.object.id,
        expectedChecksum: created.checksum,
        note: "Closed before archiving",
        status: "cancelled",
      }),
    );
    await updateTaskQueue(framework, {
      requestId: "archive-delete-queue",
      id: queue.object.id,
      expectedChecksum: queue.checksum,
      note: "Preserve archived records",
      status: "archived",
    });
    await expect(
      framework.delete("work_item", closed.object.id, closed.checksum),
    ).rejects.toMatchObject({ code: "TASK_QUEUE_ARCHIVED" });
    expect((await framework.get("work_item", closed.object.id)).checksum).toBe(closed.checksum);
  });
});

test("legacy progress and generic creates cannot add invisible children to a managed task", async () => {
  await withTasksClient(async ({ framework, client }) => {
    const queue = await seedQueue(framework);
    const parent = taskResult(
      await createTask(framework, {
        requestId: "mixed-parent-create",
        name: "mixed-parent",
        queueId: queue.object.id,
        title: "Managed parent",
        description: "Every child must participate in its queue",
      }),
    );
    const plan = {
      name: "legacy-child",
      title: "Legacy child",
      outcome: "Must not disappear from task traversal",
      parentId: parent.object.id,
    };
    await expect(
      planProgress(framework, { ...plan, requestId: "mixed-child-durable" }),
    ).rejects.toMatchObject({ code: "TASK_MIXED_HIERARCHY" });
    await expect(planProgress(framework, plan)).rejects.toMatchObject({
      code: "TASK_MIXED_HIERARCHY",
    });
    const { task: _task, ...ordinary } = parent.object;
    const candidate = {
      ...ordinary,
      id: "generic-legacy-child",
      name: "generic-legacy-child",
      relations: { parent: parent.object.id, dependencies: [] },
    };
    await expect(framework.create("work_item", candidate)).rejects.toMatchObject({
      code: "TASK_MIXED_HIERARCHY",
    });
    const mcp = await client.callTool({
      name: "work_item_create",
      arguments: {
        object: {
          ...candidate,
          createdAt: candidate.createdAt.toISOString(),
          updatedAt: candidate.updatedAt.toISOString(),
        },
        body: "",
      },
    });
    expect(mcp.structuredContent).toMatchObject({ error: { code: "TASK_MIXED_HIERARCHY" } });
    expect((await framework.list("work_item")).total).toBe(1);
    expect((await framework.get("work_item", parent.object.id)).checksum).toBe(parent.checksum);
  });
});

test("legacy hierarchy semantics remain available while new managed IDs cannot inherit hidden legacy children", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const legacyParent = await planProgress(framework, {
      requestId: "ordinary-parent",
      name: "ordinary-parent",
      title: "Legacy parent",
      outcome: "Keep the existing workflow hierarchy",
    });
    const ordinaryChild = await planProgress(framework, {
      requestId: "ordinary-child",
      name: "ordinary-child",
      title: "Legacy child",
      outcome: "Ordinary children remain supported",
      parentId: legacyParent.id,
    });
    expect(ordinaryChild.relations.parent).toBe(legacyParent.id);
    const unresolved = await planProgress(framework, {
      requestId: "unresolved-parent-child",
      name: "unresolved-child",
      title: "Legacy unresolved parent",
      outcome: "Preserve existing incomplete-reference semantics",
      parentId: "future-managed",
    });
    expect(unresolved.relations.parent).toBe("future-managed");
    await expect(
      createTask(framework, {
        requestId: "capture-mixed-parent",
        name: "future-managed",
        queueId: queue.object.id,
        title: "Managed replacement",
        description: "Cannot adopt an invisible ordinary child",
      }),
    ).rejects.toMatchObject({ code: "TASK_MIXED_HIERARCHY" });
    await expect(framework.get("work_item", "future-managed")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

test("plan publication rejects a managed owner before creating a manifest or invisible legacy children", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const owner = taskResult(
      await createTask(framework, {
        requestId: "queued-plan-owner",
        name: "queued-plan-owner",
        queueId: queue.object.id,
        title: "Managed plan owner",
        description: "Use task-aware child creation",
      }),
    );
    const plan: PlanContract = {
      id: "queued-owner-decomposition",
      title: "Proposed decomposition",
      baseline: "A managed owner keeps queued children",
      requiredCriteria: [],
      tasks: [
        {
          correlationId: "step-one",
          id: "unpublished-child",
          title: "First slice",
          outcome: "Complete one slice",
          acceptance: ["The behavior is verified"],
          acceptanceItems: [{ id: "verified", text: "The behavior is verified" }],
          verification: ["Run the focused behavior check"],
          body: "Implement the proposed slice.",
          dependencies: [],
          externalDependencies: [],
        },
      ],
    };
    const preview = await previewPlan(framework, { ownerId: owner.object.id, plan });
    expect(preview.valid).toBe(false);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({ code: "TASK_QUEUED_PLAN_UNSUPPORTED", severity: "error" }),
    );
    await expect(
      publishPlan(framework, {
        ownerId: owner.object.id,
        requestId: "unsupported-queued-plan",
        plan,
      }),
    ).rejects.toMatchObject({ code: "PLAN_INVALID" });
    const after = await framework.get("work_item", owner.object.id);
    expect(after.checksum).toBe(owner.checksum);
    expect(after.object).not.toHaveProperty("publications");
    await expect(framework.get("work_item", "unpublished-child")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await framework.list("work_item")).total).toBe(1);
  });
});

test("plan publication rejects a plan task targeting an existing queued task", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const legacyOwner = await planProgress(framework, {
      requestId: "legacy-owner",
      name: "legacy-owner",
      title: "Legacy plan owner",
      outcome: "Ordinary legacy work keeps plan semantics",
    });
    const managedTarget = taskResult(
      await createTask(framework, {
        requestId: "queued-plan-target",
        name: "queued-plan-target",
        queueId: queue.object.id,
        title: "Managed plan target",
        description: "Plans cannot rewrite queued tasks",
      }),
    );
    const plan: PlanContract = {
      id: "queued-target-revision",
      title: "Proposed revision",
      baseline: "A revision targeting a managed task is unsupported",
      requiredCriteria: [],
      tasks: [
        {
          correlationId: "revise-target",
          id: managedTarget.object.id,
          title: "Revise the managed task",
          outcome: "Publish the revision",
          acceptance: ["The revision is verified"],
          acceptanceItems: [{ id: "verified", text: "The revision is verified" }],
          verification: ["Run the focused check"],
          body: "Attempt to revise through the plan protocol.",
          expectedChecksum: managedTarget.checksum,
          revisionNote: "Attempted through the plan protocol",
          dependencies: [],
          externalDependencies: [],
        },
      ],
    };
    const preview = await previewPlan(framework, { ownerId: legacyOwner.id, plan });
    expect(preview.valid).toBe(false);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({ code: "TASK_QUEUED_PLAN_UNSUPPORTED", severity: "error" }),
    );
    await expect(
      publishPlan(framework, {
        ownerId: legacyOwner.id,
        requestId: "queued-target-publish",
        plan,
      }),
    ).rejects.toMatchObject({ code: "PLAN_INVALID" });
    const after = await framework.get("work_item", managedTarget.object.id);
    expect(after.checksum).toBe(managedTarget.checksum);
  });
});

test("a legacy record referenced by a task edge cannot be deleted", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const legacy = await planProgress(framework, {
      requestId: "edge-legacy",
      name: "edge-legacy",
      title: "Legacy target",
      outcome: "A task edge may name it after a hand edit",
    });
    await createTask(framework, {
      requestId: "edge-task",
      name: "edge-task",
      queueId: queue.object.id,
      title: "Task with edge",
      description: "Hand-edited source points at the legacy record",
    });
    const sourceGraph = framework.sourceGraph?.bind(framework);
    if (sourceGraph === undefined) throw new Error("Expected a source graph in the fixture.");
    framework.sourceGraph = async (signal?: AbortSignal) => {
      const snapshot = await sourceGraph(signal);
      return {
        ...snapshot,
        nodes: snapshot.nodes.map((node) =>
          node.type === "work_item" && node.id === "edge-task"
            ? {
                ...node,
                header: {
                  ...node.header,
                  relations: {
                    ...(node.header.relations as Record<string, unknown>),
                    dependencies: [
                      {
                        targetType: "work_item",
                        targetId: "edge-legacy",
                        type: "FS",
                        lagDays: 0,
                      },
                    ],
                  },
                },
              }
            : node,
        ),
      };
    };
    try {
      await expect(framework.delete("work_item", legacy.id, legacy.checksum)).rejects.toMatchObject(
        { code: "TASK_REFERENCED" },
      );
    } finally {
      framework.sourceGraph = sourceGraph;
    }
    // A broken inventory that references the record still fails closed, with the inventory verdict.
    framework.sourceGraph = async () => ({
      nodes: [],
      complete: false,
      observedAt: new Date().toISOString(),
      consistency: "non-transactional",
      issues: [{ code: "INCOMPLETE", message: "The sources could not be inspected." }],
    });
    try {
      await expect(framework.delete("work_item", legacy.id, legacy.checksum)).rejects.toMatchObject(
        { code: "TASK_GRAPH_INCOMPLETE" },
      );
    } finally {
      framework.sourceGraph = sourceGraph;
    }
  });
});

test("custom facades that report list issues yield incomplete task inventories", async () => {
  const { facade } = legacyFacade();
  const baseList = facade.list.bind(facade);
  facade.list = async (type, options = {}) => {
    const page = await baseList(type, options);
    return {
      ...page,
      issues: [{ path: "custom/list.md", code: "BENIGN", message: "A benign list diagnostic." }],
    } as ObjectListResult;
  };
  const inventory = await loadTaskInventory(facade);
  expect(inventory.complete).toBe(false);
  expect(inventory.issues.map((issue) => issue.code)).toContain("BENIGN");
});

test.each(["native graph", "scoped list"])(
  "%s task writes ignore duplicate identities in unrelated memory",
  async (mode) => {
    await withObjectFieldsClient(
      async ({ framework }) => {
        const queue = await seedQueue(framework);
        const memory = await framework.create(
          "memory",
          fieldsObject("memory", {
            category: "testing",
            status: "active",
            scope: [],
            labels: [],
            confidence: "high",
            relations: {
              buildsOn: [],
              supersedes: [],
              contradicts: [],
              relatedTo: [],
              implements: [],
              constrains: [],
              motivatedBy: [],
              validatedBy: [],
            },
          }),
        );
        await copyFile(
          path.join(framework.config.root, memory.path),
          path.join(framework.config.root, memoryDefinition.directory, "duplicate.md"),
        );
        expect(await framework.sourceGraph()).toMatchObject({
          complete: false,
          issues: expect.arrayContaining([expect.objectContaining({ code: "DUPLICATE_ID" })]),
        });
        if (mode === "scoped list")
          Object.defineProperty(framework, "sourceGraph", { value: undefined });

        const result = await createTask(framework, {
          requestId: "scoped-create-task",
          name: "scoped-task",
          queueId: queue.object.id,
          title: "Task with unrelated source damage",
          description: "A memory conflict cannot own a task edge",
        });

        expect(taskResult(result).object.id).toBe("scoped-task");
      },
      [...createTasksRegistry().definitions, memoryDefinition],
    );
  },
);

test.each(["project", "task_queue", "work_item"])(
  "a duplicate %s identity blocks structural task writes",
  async (type) => {
    await withTasksClient(async ({ framework }) => {
      const queue = await seedQueue(framework);
      const task = taskResult(
        await createTask(framework, {
          requestId: "duplicate-scope-task",
          name: "duplicate-scope-task",
          queueId: queue.object.id,
          title: "Existing task",
          description: "Source to duplicate in the work-item case",
        }),
      );
      const source =
        type === "project"
          ? await framework.get(type, "project-a")
          : type === "task_queue"
            ? queue
            : task;
      const root = framework.config.root;
      await copyFile(
        path.join(root, source.path),
        path.join(root, path.dirname(source.path), "duplicate.md"),
      );

      expect(await loadTaskInventory(framework)).toMatchObject({
        acquisitionComplete: false,
        complete: false,
        issues: expect.arrayContaining([
          expect.objectContaining({ code: "TASK_SOURCE_AMBIGUOUS", type }),
        ]),
      });
      await expect(
        createTask(framework, {
          requestId: "blocked-by-duplicate",
          name: "blocked-by-duplicate",
          queueId: queue.object.id,
          title: "Blocked by duplicate",
          description: "Any task-relevant identity conflict leaves the inventory incomplete",
        }),
      ).rejects.toMatchObject({
        code: type === "work_item" ? "TASK_GRAPH_INCOMPLETE" : "DUPLICATE_ID",
      });
    });
  },
);

test("an unreadable source in a relevant directory and a truncated task inventory fail closed", async () => {
  await withTasksClient(async ({ framework }) => {
    const queue = await seedQueue(framework);
    const workDirectory = createTasksRegistry().get("work_item").directory;
    await writeFile(
      path.join(framework.config.root, workDirectory, "unclassified.md"),
      Buffer.from([0xff]),
    );

    expect(await loadTaskInventory(framework, { maxScan: 1 })).toMatchObject({
      acquisitionComplete: false,
      complete: false,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: "ENCODING" }),
        expect.objectContaining({ code: "TASK_SCAN_LIMIT" }),
      ]),
    });
    // The unreadable file makes the work_item scan incomplete, so the
    // mutation probe cannot establish that the new id is absent and refuses
    // with SCAN before the inventory guard can report TASK_GRAPH_INCOMPLETE.
    await expect(
      createTask(framework, {
        requestId: "blocked-by-unreadable",
        name: "blocked-by-unreadable",
        queueId: queue.object.id,
        title: "Blocked by unreadable source",
        description: "A partial directory observation cannot support structural writes",
      }),
    ).rejects.toMatchObject({ code: "SCAN" });
  });
});

test("a custom full graph with an unclassified omission stays incomplete without a second scan", async () => {
  const { facade } = legacyFacade();
  const issue = { code: "READ", message: "A source could not be classified." };
  facade.sourceGraph = async () => ({
    nodes: [],
    issues: [issue],
    complete: false,
    observedAt: new Date().toISOString(),
    consistency: "non-transactional",
  });
  facade.list = async () => {
    throw new Error("Do not retry the observation with list");
  };

  expect(await loadTaskInventory(facade)).toMatchObject({ complete: false, issues: [issue] });
});

test("list-only inventory keeps a constant page size across continuations within budget", async () => {
  const limits: number[] = [];
  const stored = (index: number) => ({
    type: "project",
    object: { id: `p-${index}` },
    path: `p-${index}.md`,
    checksum: "x",
    partial: true,
  });
  const facade = {
    list: async (type: string, options: { limit?: number; cursor?: string }) => {
      limits.push(options.limit ?? -1);
      if (type !== "project") return { objects: [], total: 0, complete: true };
      if (options.cursor === undefined)
        return {
          objects: Array.from({ length: 1000 }, (_, i) => stored(i)),
          total: 1500,
          complete: true,
          continuation: { offset: 1000, cursor: "page-2" },
        };
      // Mirror the real list contract: a continuation pins its page size.
      if (options.cursor === "page-2" && options.limit !== 1000)
        throw new Error(
          "CURSOR_MISMATCH: Keep the original page limit when continuing a snapshot.",
        );
      return {
        objects: Array.from({ length: 500 }, (_, i) => stored(1000 + i)),
        total: 1500,
        complete: true,
      };
    },
  };
  const inventory = await loadTaskInventory(facade as never, { maxScan: 1500 });
  expect(inventory.observed).toBe(1500);
  expect(limits).toContain(1000);
  const codes = inventory.issues.map((issue) => issue.code);
  expect(codes).not.toContain("TASK_SOURCE_UNREADABLE");
  expect(codes).not.toContain("TASK_PAGINATION_STALLED");
});
