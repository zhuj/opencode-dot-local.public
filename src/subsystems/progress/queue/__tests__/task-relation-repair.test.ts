import { expect, test } from "bun:test";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ObjectFacade, ReadObject, StoredObject } from "../../../../lib/types.ts";
import { claimWork } from "../../../workflows/claims.ts";
import { planProgress } from "../../mutations.ts";
import { createTasksRegistry } from "../../registry.ts";
import { fsWorkItemDependency } from "../../schemas.ts";
import type { TaskWorkItem } from "../checklists.ts";
import { loadTaskInventory } from "../inventory.ts";
import { createTask, mutateTaskRelation } from "../mutations.ts";
import type { TaskRelationRequest } from "../requests.ts";
import { seedQueue, taskResult, withTasksClient } from "./fixture.ts";

const missing = "missing-target";
const kept = "kept-target";
const kinds = ["is-blocked-by", "requires-to-finish", "relates"] as const;
type RelationKind = TaskRelationRequest["kind"];

function withTargets(item: TaskWorkItem, kind: RelationKind, ids: readonly string[]): TaskWorkItem {
  if (kind === "is-blocked-by")
    return {
      ...item,
      relations: { ...item.relations, dependencies: ids.map(fsWorkItemDependency) },
    };
  return {
    ...item,
    task: { ...item.task, [kind === "relates" ? "relatesTo" : "requiresToFinish"]: ids },
  };
}

async function writeImportedTask(
  root: string,
  source: StoredObject<TaskWorkItem>,
  item: TaskWorkItem,
) {
  const header = createTasksRegistry().encode("work_item", item);
  await writeFile(
    path.join(root, source.path),
    `---\n${JSON.stringify(header)}\n---\n${source.body}`,
  );
}

async function seedTasks(facade: ObjectFacade) {
  const queue = await seedQueue(facade);
  const seed = async (name: string, queueId = queue.object.id) =>
    taskResult(
      await createTask(facade, {
        requestId: `seed-${name}`,
        name,
        queueId,
        title: name,
        description: "A source used to test guarded task repair",
        body: "Original body\n",
      }),
    );
  const source = await seed("edge-owner");
  await seed(kept);
  return { source, seed };
}

function removal(source: ReadObject, kind: RelationKind): TaskRelationRequest {
  return {
    requestId: "remove-dangling",
    id: source.object.id,
    expectedChecksum: source.checksum,
    action: "remove",
    kind,
    targetId: missing,
    note: "Remove the source-authored dangling edge",
  };
}

test.each(kinds)("removes and replays exactly the diagnosed dangling %s edge", async (kind) => {
  await withTasksClient(async ({ framework }) => {
    const { source } = await seedTasks(framework);
    await writeImportedTask(
      framework.config.root,
      source,
      withTargets(source.object, kind, [kept, missing]),
    );
    const before = await framework.get("work_item", source.object.id);
    const request = removal(before, kind);
    expect(await loadTaskInventory(framework)).toMatchObject({
      acquisitionComplete: true,
      complete: false,
      issues: [{ code: "TASK_RELATION_UNRESOLVED", danglingRelation: { kind, targetId: missing } }],
    });

    const result = await mutateTaskRelation(framework, request);

    const repaired = taskResult(result);
    expect(repaired.body).toBe(before.body);
    expect(repaired.object).toEqual({
      ...withTargets(source.object, kind, [kept]),
      updatedAt: expect.any(Date),
      checkpoints: [expect.objectContaining({ note: request.note })],
    });
    expect(repaired.checksum).not.toBe(before.checksum);
    expect(await mutateTaskRelation(framework, request)).toEqual(result);
    expect(await loadTaskInventory(framework)).toMatchObject({ complete: true, issues: [] });
  });
});

test("dangling relation repair still requires the current checksum and claim", async () => {
  await withTasksClient(async ({ framework }) => {
    const { source } = await seedTasks(framework);
    const claimed = taskResult(
      await claimWork(framework, {
        requestId: "claim-before-source-edit",
        id: source.object.id,
        owner: "worker",
      }),
    );
    await writeImportedTask(
      framework.config.root,
      claimed,
      withTargets(claimed.object, "relates", [missing]),
    );
    const before = await framework.get("work_item", source.object.id);
    const request = removal(before, "relates");

    await expect(
      mutateTaskRelation(framework, { ...request, expectedChecksum: claimed.checksum }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    await expect(mutateTaskRelation(framework, request)).rejects.toMatchObject({
      code: "STALE_CLAIM",
    });
    expect((await framework.get("work_item", source.object.id)).checksum).toBe(before.checksum);
  });
});

test.each(["unreadable", "ambiguous", "legacy", "cross-project", "another dangling edge"])(
  "refuses ordinary dangling relation repair with %s evidence",
  async (fault) => {
    await withTasksClient(async ({ framework }) => {
      const { source, seed } = await seedTasks(framework);
      const root = framework.config.root;
      if (fault === "ambiguous") {
        const target = await seed(missing);
        await copyFile(
          path.join(root, target.path),
          path.join(root, path.dirname(target.path), "target-copy.md"),
        );
      } else if (fault === "legacy") {
        await planProgress(framework, {
          requestId: "legacy-target",
          name: missing,
          title: "Legacy target",
          outcome: "Not a queued task",
        });
      } else if (fault === "cross-project") {
        const other = await seedQueue(framework, "other");
        await seed(missing, other.object.id);
      } else if (fault === "unreadable") {
        await writeFile(
          path.join(root, path.dirname(source.path), "unreadable.md"),
          Buffer.from([0xff]),
        );
      }
      const targets = fault === "another dangling edge" ? [missing, "also-missing"] : [missing];
      await writeImportedTask(root, source, withTargets(source.object, "relates", targets));
      const before = await framework.get("work_item", source.object.id);

      // Unreadable evidence makes the scan incomplete, so the mutation layer
      // refuses on identity grounds (SCAN) before the inventory guard runs;
      // the other faults are readable and reach the inventory verdict.
      await expect(mutateTaskRelation(framework, removal(before, "relates"))).rejects.toMatchObject(
        {
          code: fault === "unreadable" ? "SCAN" : "TASK_GRAPH_INCOMPLETE",
        },
      );
      expect((await framework.get("work_item", source.object.id)).checksum).toBe(before.checksum);
    });
  },
);

test("does not use a dangling edge diagnosis from a different owner revision", async () => {
  await withTasksClient(async ({ framework }) => {
    const { source } = await seedTasks(framework);
    const root = framework.config.root;
    await writeImportedTask(root, source, withTargets(source.object, "relates", [missing]));
    const revision = await framework.sourceGraph();
    await writeImportedTask(root, source, {
      ...withTargets(source.object, "relates", [missing]),
      title: "Another revision",
    });
    const before = await framework.get("work_item", source.object.id);
    framework.sourceGraph = async () => revision;

    await expect(mutateTaskRelation(framework, removal(before, "relates"))).rejects.toMatchObject({
      code: "TASK_GRAPH_INCOMPLETE",
    });
  });
});

test("unchecked transforms and attempts to add an invalid edge do not receive repair authority", async () => {
  await withTasksClient(async ({ framework }) => {
    const { source } = await seedTasks(framework);
    await writeImportedTask(
      framework.config.root,
      source,
      withTargets(source.object, "relates", [missing]),
    );
    const before = await framework.get("work_item", source.object.id);

    await expect(
      framework.mutate({
        requestId: "unchecked-edge-removal",
        type: "work_item",
        id: before.object.id,
        payload: { operation: "remove-relation" },
        change: () => ({ object: source.object, body: before.body }),
      }),
    ).rejects.toMatchObject({ code: "TASK_GRAPH_INCOMPLETE" });
    await expect(
      mutateTaskRelation(framework, {
        ...removal(before, "relates"),
        action: "add",
        targetId: "another-missing",
      }),
    ).rejects.toMatchObject({ code: "TASK_GRAPH_INCOMPLETE" });
    expect((await framework.get("work_item", source.object.id)).checksum).toBe(before.checksum);
  });
});

test("completed tasks still require reopening to change their dependency contract", async () => {
  await withTasksClient(async ({ framework }) => {
    const { source } = await seedTasks(framework);
    await writeImportedTask(framework.config.root, source, {
      ...withTargets(source.object, "requires-to-finish", [missing]),
      status: "completed",
    });
    const before = await framework.get("work_item", source.object.id);

    await expect(
      mutateTaskRelation(framework, removal(before, "requires-to-finish")),
    ).rejects.toMatchObject({
      code: "TASK_REOPEN_REQUIRED",
    });
  });
});
