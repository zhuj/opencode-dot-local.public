import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  createCriterion,
  type PublicationFixture,
  withPublicationFixture,
} from "../../../../test/helpers/workflow-publication-fixture.ts";
import { planProgress } from "../../progress/mutations.ts";
import { fsWorkItemDependency } from "../../progress/schemas.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { previewPlan, publishPlan } from "../plans.ts";
import type { PlanContract, PlanTask } from "../workflow-record-schemas.ts";

function step(id: string, changes: Partial<PlanTask> = {}): PlanTask {
  return {
    correlationId: id,
    id,
    title: `Deliver ${id}`,
    outcome: `Demonstrate ${id}`,
    acceptance: [`Observe ${id}`],
    verification: [`Check ${id}`],
    body: `Implement ${id}.`,
    dependencies: [],
    externalDependencies: [],
    ...changes,
  };
}

function contract(tasks: readonly PlanTask[]): PlanContract {
  return {
    id: "serial-plan",
    title: "Publish the accepted work",
    baseline: "Apply tasks in the stored execution order.",
    requiredCriteria: [],
    tasks,
  };
}

function createWork({ framework }: PublicationFixture, name: string, dependencies: string[] = []) {
  return planProgress(framework, {
    name,
    title: `Work on ${name}`,
    outcome: name,
    dependencies: dependencies.map(fsWorkItemDependency),
  });
}

async function serialFixture(fixture: PublicationFixture) {
  const owner = await createWork(fixture, "phase");
  const a = await createWork(fixture, "task-a");
  const b = await createWork(fixture, "task-b", [a.id]);
  const x = await createWork(fixture, "outside-x", [b.id]);
  return {
    owner,
    x,
    c: step("task-c"),
    add: step(a.id, {
      expectedChecksum: a.checksum,
      revisionNote: "Add the new dependency.",
      externalDependencies: [x.id],
    }),
    clear: step(b.id, { expectedChecksum: b.checksum, revisionNote: "Drop the old dependency." }),
  };
}

async function guardedPublish(fixture: PublicationFixture, plan: PlanContract, ownerId: string) {
  const { directory, framework } = fixture;
  const owner = await framework.get("work_item", ownerId);
  const ownerPath = path.join(directory, "objects", owner.path);
  // Even a no-op request binding could change these bytes through reserialization.
  const before = (await readFile(ownerPath, "utf8")).replace(
    /^---\n/u,
    "---\n# Keep this comment.\n",
  );
  await writeFile(ownerPath, before);
  const preview = await previewPlan(framework, { ownerId, plan });
  const outcome = await publishPlan(framework, { ownerId, requestId: "publish-serial", plan }).then(
    (result) => ({
      previewValid: preview.valid,
      state: result.state,
      savedIds: result.savedIds,
      diagnostic: "diagnostic" in result ? result.diagnostic : undefined,
    }),
    (error: unknown) => error,
  );
  expect(outcome).toMatchObject({ code: "PLAN_INVALID" });
  expect(preview.valid).toBe(false);
  expect(await readFile(ownerPath, "utf8")).toBe(before);
  await expect(framework.get("work_item", "task-c")).rejects.toMatchObject({ code: "NOT_FOUND" });
  return preview;
}

test("N22-05 rejects a cycle introduced midway through publication before binding or writes", async () => {
  await withPublicationFixture(async (fixture) => {
    const { owner, c, add, clear } = await serialFixture(fixture);
    const preview = await guardedPublish(fixture, contract([c, add, clear]), owner.id);
    expect(preview.order).toEqual([c.correlationId, add.correlationId, clear.correlationId]);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({
        code: "CYCLE",
        field: "relations.dependencies",
        repairOwner: { type: "work_item", id: add.id },
      }),
    );

    // The safe order must work with the same request id: the rejected plan never bound it.
    const safe = contract([c, clear, add]);
    const result = await publishPlan(fixture.framework, {
      ownerId: owner.id,
      requestId: "publish-serial",
      plan: safe,
    });
    expect(result.state).toBe("published");
    expect(result.receipts.map(({ stepId }) => stepId)).toEqual([
      c.correlationId,
      clear.correlationId,
      add.correlationId,
    ]);
  });
});

test("N22-05 rejects a create blocked by an unrelated invalid work item before binding or writes", async () => {
  await withPublicationFixture(async (fixture) => {
    const owner = await createWork(fixture, "phase");
    const existing = await createWork(fixture, "task-b");
    await writeFile(
      path.join(fixture.directory, "objects", "work-items", "bad-sibling.md"),
      "---\nid: bad-sibling\n---\nReadable, invalid work-item source.\n",
    );
    const preview = await guardedPublish(fixture, contract([step("task-c")]), owner.id);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({
        code: "SOURCE_CONFLICT",
        repairOwner: { type: "work_item", id: "task-c" },
      }),
    );

    // No creation scan is required to revise a verified source under the same conditions.
    const revision = contract([
      step(existing.id, { expectedChecksum: existing.checksum, revisionNote: "Clarify the work." }),
    ]);
    const result = await publishPlan(fixture.framework, {
      ownerId: owner.id,
      requestId: "publish-serial",
      plan: revision,
    });
    expect(result.state).toBe("published");
  });
});

test("N22-05 allows repair before a step that would reach an existing cycle across relation kinds", async () => {
  await withPublicationFixture(async (fixture) => {
    const { framework } = fixture;
    const { owner, x, c, add, clear } = await serialFixture(fixture);
    const bridge = await planProgress(framework, {
      name: "external-bridge",
      title: "Reach the existing cycle via a parent pointer",
      outcome: "Support the planned work",
      parentId: x.id,
    });
    const b = completeWorkItem(await framework.get("work_item", clear.id));
    const corrupt = await framework.update(
      "work_item",
      b.object.id,
      {
        ...b.object,
        relations: { ...b.object.relations, dependencies: [fsWorkItemDependency(x.id)] },
      },
      b.body,
      b.checksum,
    );
    const reachesCycle = { ...add, externalDependencies: [bridge.id] };
    const repair = { ...clear, expectedChecksum: corrupt.checksum };
    const preview = await guardedPublish(fixture, contract([c, reachesCycle, repair]), owner.id);
    expect(preview.findings).toContainEqual(
      expect.objectContaining({
        code: "CYCLE",
        field: "relations.dependencies",
        repairOwner: { type: "work_item", id: add.id },
      }),
    );
    const result = await publishPlan(framework, {
      ownerId: owner.id,
      requestId: "publish-serial",
      plan: contract([c, repair, reachesCycle]),
    });
    expect(result.state).toBe("published");
  });
});

test("a clean work-item create ignores unrelated invalid sources of another type", async () => {
  await withPublicationFixture(async (fixture) => {
    const { directory, framework } = fixture;
    const owner = await createWork(fixture, "phase");
    const criterion = await createCriterion(framework);
    await writeFile(path.join(directory, "objects", criterion.path), "Invalid criterion source.\n");
    expect((await framework.list("scenario_acceptance_criteria")).issues).not.toHaveLength(0);

    const result = await publishPlan(framework, {
      ownerId: owner.id,
      requestId: "unrelated-criterion",
      plan: contract([step("task-c")]),
    });
    expect(result.state).toBe("published");
  });
});

test("a revision-only plan is not blocked by an unrelated duplicate work-item identity", async () => {
  await withPublicationFixture(async (fixture) => {
    const { directory, framework } = fixture;
    const owner = await createWork(fixture, "phase");
    const original = await createWork(fixture, "task-b");
    const unrelated = await createWork(fixture, "unrelated-duplicate");
    const source = path.join(directory, "objects", unrelated.path);
    await writeFile(path.join(path.dirname(source), "copy.md"), await readFile(source));
    const create = await guardedPublish(fixture, contract([step("task-c")]), owner.id);
    expect(create.findings).toContainEqual(expect.objectContaining({ code: "SOURCE_CONFLICT" }));
    const plan = contract([
      step(original.id, { expectedChecksum: original.checksum, revisionNote: "Clarify the work." }),
    ]);

    const result = await publishPlan(framework, {
      ownerId: owner.id,
      requestId: "publish-serial",
      plan,
    });

    expect(result.state).toBe("published");
  });
});

test("preview reports the source revision used only by an intermediate step", async () => {
  await withPublicationFixture(async (fixture) => {
    const { framework } = fixture;
    const owner = await createWork(fixture, "phase");
    const a = await createWork(fixture, "task-a");
    const transient = await createWork(fixture, "transient-dependency");
    const b = await createWork(fixture, "task-b", [transient.id]);
    const x = await createWork(fixture, "outside-x", [b.id]);
    const plan = contract([
      step(a.id, {
        expectedChecksum: a.checksum,
        revisionNote: "Add the new dependency.",
        externalDependencies: [x.id],
      }),
      step(b.id, { expectedChecksum: b.checksum, revisionNote: "Drop the old dependency." }),
    ]);

    const preview = await previewPlan(framework, { ownerId: owner.id, plan });

    expect(preview.valid).toBe(true);
    expect(preview.sources.filter(({ id }) => id === transient.id)).toEqual([
      { type: "work_item", id: transient.id, checksum: transient.checksum, path: transient.path },
    ]);
  });
});
