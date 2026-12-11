import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FrameworkError } from "../../../../lib/errors.ts";
import type { SourceGraphSnapshot } from "../../../../lib/source-graph.ts";
import type {
  BaseObject,
  ObjectFacade,
  ObjectListResult,
  ReadObject,
  StoredObject,
} from "../../../../lib/types.ts";
import { checksum } from "../../../../lib/vault/checksums.ts";
import { acceptanceRevision } from "../../../workflows/contracts.ts";
import { createTasksRegistry } from "../../registry.ts";
import { fsWorkItemDependency } from "../../schemas.ts";
import { stageRevision, type TaskContract } from "../contracts.ts";
import { loadTaskInventory, type TaskSource } from "../inventory.ts";
import { getTask, inspectTaskReadiness, queryTasks, taskTree } from "../reads.ts";

const timestamp = "2026-11-17T12:00:00.000Z";
const now = new Date(timestamp);
const base = (id: string): BaseObject => ({
  id,
  name: id,
  title: id,
  description: `Description for ${id}`,
  createdAt: now,
  updatedAt: now,
  retiredAt: null,
  tags: {},
  metadata: {},
});
const stored = <T extends BaseObject>(type: string, object: T, body = ""): StoredObject<T> => ({
  type,
  object,
  body,
  path: `${type}/${object.id}.md`,
  checksum: checksum(JSON.stringify(object) + body),
});
const project = (id = "project") => stored("project", { ...base(id), relations: { partOf: null } });
const queue = (id = "queue", projectId = "project", status: "active" | "archived" = "active") =>
  stored("task_queue", { ...base(id), status, relations: { project: projectId } });
function task(
  id: string,
  overrides: Partial<TaskSource["object"]> = {},
  fields: Partial<TaskContract> = {},
): StoredObject<TaskSource["object"]> {
  return stored("work_item", {
    ...base(id),
    outcome: "Deliver the requested outcome",
    acceptance: [],
    acceptanceItems: [],
    status: "planned",
    nextAction: "Inspect the next requirement",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: { parent: null, dependencies: [] },
    task: {
      version: 1,
      queueId: "queue",
      kind: "task",
      deadline: null,
      scheduledAt: null,
      startedAt: null,
      completedAt: null,
      stages: [],
      requiresToFinish: [],
      relatesTo: [],
      ...fields,
    },
    ...overrides,
  });
}

function harness(sources: readonly ReadObject[], changes: Partial<SourceGraphSnapshot> = {}) {
  let scans = 0;
  let reads = 0;
  const byId = new Map(sources.map((source) => [`${source.type}:${source.object.id}`, source]));
  const snapshot: SourceGraphSnapshot = {
    nodes: sources.map((source) => ({
      type: source.type,
      id: source.object.id,
      header: { ...source.object },
      source: { path: source.path, checksum: source.checksum },
      partial: source.partial === true,
      references: [],
    })),
    complete: true,
    issues: [],
    observedAt: timestamp,
    consistency: "non-transactional",
    ...changes,
  };
  const facade = {
    definitions: createTasksRegistry().definitions,
    async sourceGraph(signal?: AbortSignal) {
      signal?.throwIfAborted();
      scans++;
      return snapshot;
    },
    async get(type: string, id: string) {
      reads++;
      const source = byId.get(`${type}:${id}`);
      if (!source) throw new FrameworkError("NOT_FOUND", "Missing fixture source.");
      return source;
    },
    async list() {
      throw new Error("sourceGraph should be used instead of list");
    },
  } as unknown as ObjectFacade;
  return { facade, byId, snapshot, counts: () => ({ scans, reads }) };
}

test("inventory and query cover more than 10k tasks in one source observation", async () => {
  const sources = Array.from({ length: 10_050 }, (_, index) =>
    task(`task-${String(index).padStart(5, "0")}`, index === 10_049 ? { owner: "tail-owner" } : {}),
  );
  const fixture = harness([project(), queue(), ...sources.reverse()]);
  const result = await queryTasks(fixture.facade, { owner: "tail-owner" }, { now });
  expect(result.complete).toBe(true);
  expect(result.total).toBe(1);
  expect(result.tasks.map((item) => item.id)).toEqual(["task-10049"]);
  expect(result.scan.inspected).toBe(10_052);
  expect(fixture.counts()).toEqual({ scans: 1, reads: 0 });
});

test("duplicate identities remain ambiguous even when the duplicate falls outside maxScan", async () => {
  const duplicate = task("ambiguous");
  const fixture = harness([
    project(),
    queue(),
    duplicate,
    {
      ...duplicate,
      path: "work_item/duplicate.md",
      object: { ...duplicate.object, task: undefined },
    } as unknown as ReadObject,
  ]);
  const inventory = await loadTaskInventory(fixture.facade, { maxScan: 3 });
  expect(inventory.tasks.has("ambiguous")).toBe(false);
  expect(inventory.complete).toBe(false);
  expect(inventory.issues.map((issue) => issue.code)).toContain("TASK_SOURCE_AMBIGUOUS");
  expect(inventory.issues.map((issue) => issue.code)).toContain("TASK_SCAN_LIMIT");
  const result = await queryTasks(fixture.facade, {}, { inventory, now });
  expect(result.total).toBeNull();
  await expect(getTask(fixture.facade, { id: "ambiguous" }, { inventory })).rejects.toMatchObject({
    code: "TASK_INVENTORY_INCOMPLETE",
  });
});

test("a ten-thousand-level hierarchy is inspected iteratively and its preview remains bounded", async () => {
  const sources = Array.from({ length: 10_001 }, (_, index) =>
    task(`level-${index}`, {
      relations: { parent: index === 0 ? null : `level-${index - 1}`, dependencies: [] },
    }),
  );
  const fixture = harness([project(), queue(), ...sources]);
  const result = await taskTree(
    fixture.facade,
    { id: "level-10000", depth: 0, limit: 32 },
    { now },
  );
  expect(result.sourceComplete).toBe(true);
  expect(result.nodes.length).toBe(32);
  expect(result.truncated).toBe(true);
  expect(result.omissions.nodeLimitReached).toBe(true);
  expect(fixture.counts()).toEqual({ scans: 1, reads: 0 });
});

test("partial queues and unresolved membership cannot produce a complete inventory", async () => {
  const fixture = harness([project(), queue(), task("orphan")]);
  const nodes = fixture.snapshot.nodes.map((node) =>
    node.type === "task_queue" ? { ...node, partial: true } : node,
  );
  const broken = harness([], { nodes });
  const inventory = await loadTaskInventory(broken.facade);
  expect(inventory.tasks.has("orphan")).toBe(true);
  expect(inventory.queues.size).toBe(0);
  expect(inventory.complete).toBe(false);
  expect(inventory.issues.map((issue) => issue.code)).toEqual(
    expect.arrayContaining(["TASK_SOURCE_PARTIAL", "TASK_QUEUE_UNRESOLVED"]),
  );
});

test("legacy hierarchy links stay visible as incomplete task context while legacy prerequisites remain valid", async () => {
  const { task: _childTask, ...child } = task("legacy-child", {
    relations: { parent: "MANAGED", dependencies: [] },
  }).object;
  const { task: _dependentTask, ...dependent } = task("legacy-dependent", {
    relations: { parent: null, dependencies: [fsWorkItemDependency("MANAGED")] },
  }).object;
  const legacyChild = stored("work_item", child);
  const legacyDependent = stored("work_item", dependent);
  const fixture = harness([project(), queue(), task("managed"), legacyChild, legacyDependent]);
  const inventory = await loadTaskInventory(fixture.facade);
  expect(inventory.legacyChildren.get("managed")).toEqual(["legacy-child"]);
  expect(inventory.legacyDependents.get("managed")).toEqual(["legacy-dependent"]);
  expect(inventory.tasks.has("legacy-child")).toBe(false);
  expect(inventory.complete).toBe(false);
  expect(inventory.issues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "TASK_LEGACY_CHILD", id: "legacy-child" }),
    ]),
  );
  const detail = await getTask(fixture.facade, { id: "managed" }, { inventory, now });
  expect(detail.legacyChildCount).toBe(1);
  expect(detail.legacyChildren).toMatchObject({
    ids: ["legacy-child"],
    editableThroughTasks: false,
  });
  const tree = await taskTree(fixture.facade, { id: "managed" }, { inventory, now });
  expect(tree.complete).toBe(false);
  expect(tree.nodes.some((node) => node.id === "legacy-child")).toBe(false);
  expect(tree.issues.some((issue) => issue.code === "TASK_LEGACY_CHILD")).toBe(true);
  const readiness = await inspectTaskReadiness(
    fixture.facade,
    { id: "managed" },
    { inventory, now },
  );
  expect(readiness.sourceComplete).toBe(false);
  expect(readiness.start.unknown).toBe(true);
  expect(readiness.finish.unknown).toBe(true);
  // Independent native workflows can reference a task as a prerequisite, and old
  // missing parent pointers remain readable. The indexes protect future creates/deletes.
  const independent = await loadTaskInventory(
    harness([project(), queue(), task("managed"), legacyDependent]).facade,
  );
  expect(independent.complete).toBe(true);
  expect(independent.legacyDependents.get("managed")).toEqual(["legacy-dependent"]);
  const missingParent = await loadTaskInventory(harness([project(), queue(), legacyChild]).facade);
  expect(missingParent.complete).toBe(true);
  expect(missingParent.legacyChildren.get("managed")).toEqual(["legacy-child"]);
});

test("query filters before deterministic pagination and excludes closed tasks from overdue", async () => {
  const deadline = "2026-11-01T00:00:00.000Z";
  const fixture = harness([
    project(),
    queue(),
    queue("other"),
    task("z", { owner: "me" }, { kind: "bug", deadline }),
    task(
      "b",
      { owner: "me", relations: { parent: "z", dependencies: [] } },
      { kind: "bug", deadline },
    ),
    task("a", { owner: "me" }, { kind: "bug", deadline }),
    task("done", { status: "completed", owner: "me" }, { kind: "bug", deadline }),
    task("cancelled", { status: "cancelled", owner: "me" }, { kind: "bug", deadline }),
    task("elsewhere", { owner: "me" }, { queueId: "other", kind: "bug", deadline }),
  ]);
  const result = await queryTasks(
    fixture.facade,
    {
      queueId: "QUEUE",
      projectId: "project",
      parentId: null,
      kind: "bug",
      owner: "me",
      overdue: true,
      limit: 1,
      offset: 1,
    },
    { now },
  );
  expect(result.tasks.map((item) => item.id)).toEqual(["z"]);
  expect(result.total).toBe(2);
  expect(result.page).toEqual({ offset: 1, limit: 1, hasMore: false, nextOffset: null });
});

test("task tree includes ancestors, queue membership and one-hop typed task relationships", async () => {
  const fixture = harness([
    project(),
    queue(),
    queue("second"),
    task("parent"),
    task(
      "focus",
      { relations: { parent: "parent", dependencies: [fsWorkItemDependency("blocking")] } },
      { requiresToFinish: ["finishing"], relatesTo: ["related"] },
    ),
    task("child", { relations: { parent: "focus", dependencies: [] } }),
    task("blocking"),
    task("finishing", {}, { queueId: "second" }),
    task("related"),
  ]);
  const result = await taskTree(fixture.facade, { id: "focus", depth: 1, limit: 20 }, { now });
  expect(result.nodes.map((node) => node.id)).toEqual(
    expect.arrayContaining([
      "focus",
      "parent",
      "child",
      "queue",
      "project",
      "blocking",
      "finishing",
      "related",
    ]),
  );
  expect(result.edges.map((edge) => edge.kind)).toEqual(
    expect.arrayContaining([
      "parent",
      "queue-task",
      "is-blocked-by",
      "requires-to-finish",
      "relates",
    ]),
  );
  expect(result.nodes.find((node) => node.id === "finishing")?.context).toBe(true);
  const bounded = await taskTree(fixture.facade, { id: "focus", depth: 0, limit: 2 }, { now });
  expect(bounded.nodes.length).toBeLessThanOrEqual(2);
  expect(bounded.truncated).toBe(true);
  expect(bounded.complete).toBe(false);
  expect(bounded.sourceComplete).toBe(true);
});

test("inventory detects mixed hierarchy/prerequisite deadlocks without recursive traversal", async () => {
  const fixture = harness([
    project(),
    queue(),
    task("parent"),
    task("child", {
      relations: { parent: "parent", dependencies: [fsWorkItemDependency("parent")] },
    }),
  ]);
  const inventory = await loadTaskInventory(fixture.facade);
  expect(inventory.complete).toBe(false);
  expect(inventory.issues.map((issue) => issue.code)).toContain("TASK_DEPENDENCY_CYCLE");
});

test("fallback uses bounded pages and refuses stalled continuation", async () => {
  const sources = [
    project(),
    queue(),
    ...Array.from({ length: 1100 }, (_, index) => task(`task-${index}`)),
  ];
  let lists = 0;
  const facade = {
    definitions: [],
    async list(type: string, options: { offset?: number; limit?: number }) {
      lists++;
      const matching = sources.filter((source) => source.type === type);
      const offset = options.offset ?? 0;
      const limit = options.limit ?? 50;
      return { objects: matching.slice(offset, offset + limit), total: matching.length };
    },
  } as unknown as ObjectFacade;
  const inventory = await loadTaskInventory(facade);
  expect(inventory.complete).toBe(true);
  expect(inventory.tasks.size).toBe(1100);
  expect(lists).toBe(4);
  const stalled = {
    definitions: [],
    async list(): Promise<ObjectListResult> {
      return {
        objects: [],
        total: null,
        complete: false,
        observedCount: 0,
        issues: [],
        continuation: { offset: 0 },
      };
    },
  } as unknown as ObjectFacade;
  const incomplete = await loadTaskInventory(stalled);
  expect(incomplete.complete).toBe(false);
  expect(incomplete.issues.some((issue) => issue.code === "TASK_PAGINATION_STALLED")).toBe(true);
});

test("getTask omits tokens, bounds content, and rejects changed source revisions", async () => {
  const item = task("large", {
    claim: {
      token: "secret-token",
      owner: "agent",
      fence: 1,
      expiresAt: "2026-12-01T00:00:00.000Z",
    },
    description: "a".repeat(100_000),
  });
  const large = stored("work_item", item.object, "b".repeat(100_000));
  const fixture = harness([project(), queue(), large]);
  const result = await getTask(fixture.facade, { id: "large", includeBody: true }, { now });
  expect(result.content.omittedCharacters).toBeGreaterThan(0);
  expect(JSON.stringify(result).length).toBeLessThan(40_000);
  expect(JSON.stringify(result)).not.toContain("secret-token");
  fixture.byId.set("work_item:large", { ...large, checksum: "changed" });
  await expect(getTask(fixture.facade, { id: "large" })).rejects.toMatchObject({
    code: "SOURCE_CHANGED",
  });
});

test("readiness separates scheduling from finish, and required skipped stages remain unfinished", async () => {
  const fixture = harness([
    project(),
    queue(),
    task(
      "scheduled",
      {},
      {
        scheduledAt: "2026-12-01T00:00:00.000Z",
        stages: [
          {
            id: "review",
            text: "Review",
            required: true,
            revision: stageRevision("Review", true),
            status: "skipped",
            note: "Still required",
          },
        ],
      },
    ),
    task("child", { relations: { parent: "scheduled", dependencies: [] } }),
  ]);
  const result = await inspectTaskReadiness(fixture.facade, { id: "scheduled" }, { now });
  expect(result.start.state).toBe("blocked");
  expect(result.start.reasons.some((reason) => reason.code === "TASK_SCHEDULED")).toBe(true);
  expect(result.finish.state).toBe("blocked");
  expect(result.finish.reasons.map((reason) => reason.code)).toEqual(
    expect.arrayContaining(["TASK_STAGES_INCOMPLETE", "TASK_CHILDREN_OPEN", "TASK_DOD_UNDEFINED"]),
  );
  expect(result.finish.reasons.some((reason) => reason.code === "TASK_SCHEDULED")).toBe(false);
  expect(result.finish.unknown).toBe(true);
});

test("finish requires current DoD and prerequisite evidence while an owned claim only holds start", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "dot-local-task-reads-"));
  try {
    const input = "export const value = 42;\n";
    const output = "Check passed\n";
    await writeFile(path.join(directory, "input.ts"), input);
    await writeFile(path.join(directory, "result.txt"), output);
    const criterion = {
      id: "verified",
      text: "The outcome passes its check",
      revision: acceptanceRevision("The outcome passes its check"),
    };
    const verified = (
      id: string,
      status: "active" | "completed",
      fields: Partial<TaskContract> = {},
      overrides: Partial<TaskSource["object"]> = {},
    ) =>
      task(
        id,
        {
          status,
          acceptance: [criterion.text],
          acceptanceItems: [criterion],
          verificationObservations: [
            {
              id: "check",
              recordedAt: timestamp,
              kind: "observed",
              state: "passed",
              criteria: [
                { type: "work_acceptance", id: criterion.id, revision: criterion.revision },
              ],
              provenance: {
                command: "bun test",
                workingTree: "dirty",
                inputsComplete: true,
                inputs: [{ root: "project", path: "input.ts", checksum: checksum(input) }],
              },
              artifacts: [{ root: "project", path: "result.txt", checksum: checksum(output) }],
            },
          ],
          ...overrides,
        },
        fields,
      );
    const root = verified(
      "root",
      "active",
      { requiresToFinish: ["finish"] },
      {
        relations: { parent: null, dependencies: [fsWorkItemDependency("start")] },
        claim: {
          token: "claim-token",
          owner: "agent",
          fence: 1,
          expiresAt: "2026-12-01T00:00:00.000Z",
        },
      },
    );
    const sources = [
      project(),
      queue(),
      root,
      verified(
        "start",
        "completed",
        {},
        { relations: { parent: null, dependencies: [fsWorkItemDependency("transitive")] } },
      ),
      verified("transitive", "completed"),
      verified("finish", "completed"),
      task("cancelled-child", {
        status: "cancelled",
        relations: { parent: "root", dependencies: [] },
      }),
    ];
    const fixture = harness(sources);
    const ready = await inspectTaskReadiness(
      fixture.facade,
      { id: "root" },
      { now, projectRoot: directory },
    );
    expect(ready.start.state).toBe("blocked");
    expect(ready.start.reasons.some((reason) => reason.code === "CLAIMED")).toBe(true);
    expect(ready.finish).toMatchObject({ state: "ready", reasons: [] });
    expect(ready.finish.children.closed).toBe(1);
    expect(ready.finish.dod?.currentPassingSupport).toBe(true);
    const reopened = harness(
      sources.map((source) =>
        source.object.id === "transitive" ? verified("transitive", "active") : source,
      ),
    );
    const transitive = await inspectTaskReadiness(
      reopened.facade,
      { id: "root" },
      { now, projectRoot: directory },
    );
    expect(transitive.finish.state).toBe("blocked");
    expect(transitive.finish.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "DEPENDENCY_INCOMPLETE", id: "transitive" }),
      ]),
    );
    await writeFile(path.join(directory, "input.ts"), "changed input");
    const stale = await inspectTaskReadiness(
      fixture.facade,
      { id: "root" },
      { now, projectRoot: directory },
    );
    expect(stale.finish.state).toBe("indeterminate");
    expect(stale.finish.dod?.currentPassingSupport).toBe(false);
    expect(stale.finish.dependencies[0]?.state).toBe("indeterminate");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("read cancellation and bounds are enforced before source inspection", async () => {
  const fixture = harness([project(), queue()]);
  const controller = new AbortController();
  controller.abort();
  await expect(loadTaskInventory(fixture.facade, {}, controller.signal)).rejects.toThrow();
  await expect(queryTasks(fixture.facade, { maxScan: 20_001 })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
  });
  await expect(
    taskTree(fixture.facade, { projectId: "project", queueId: "queue" }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  expect(fixture.counts().scans).toBe(0);
});
