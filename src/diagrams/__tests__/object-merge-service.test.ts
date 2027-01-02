import "reflect-metadata";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DomainError, type ModelSnapshot, type Operation } from "../contracts.js";
import { parseDocument } from "../domain.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { nativeId } from "../dot-local/source-identities.js";
import { ModelEvolutionService } from "../model-evolution/service.js";
import type { ObjectMergeRequest, ObjectMergeResolutions } from "../object-merge/contracts.js";
import { planObjectMerge } from "../object-merge/index.js";
import { ObjectMergeJournal } from "../object-merge/journal.js";
import type { NativePreparedMerge } from "../object-merge/native-contracts.js";
import {
  type NativeObjectMergeAdapter,
  type ObjectMergePlan,
  ObjectMergeService,
  objectMergePlanDigest,
} from "../object-merge/service.js";
import { ModelService } from "../service.js";
import { checksumDocument, FileModelRepository } from "../storage.js";
import { evolutionDigest } from "../view-evolution/state.js";

const guards = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
const code = (expected: string) => (error: unknown) =>
  error instanceof DomainError && error.code === expected;
async function setup(options: Record<string, unknown> = {}) {
  const directory = await mkdtemp(join(tmpdir(), "object-merge-service-"));
  const repository = new FileModelRepository(directory),
    models = new ModelService(repository);
  let snapshot = await models.createModel({
    id: "identities",
    name: "Identity review",
    profileId: "mindmap",
  });
  const profile = models.getModelProfile(snapshot.document);
  const topic = profile.nodeTypes.find((type) => (type.localTypeId ?? type.id) === "topic")!.id;
  const concept = profile.nodeTypes.find((type) => (type.localTypeId ?? type.id) === "concept")!.id;
  const same = profile.edgeTypes.find((type) => type.universalKind === "is-the-same")!.id;
  const related = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  snapshot = await models.apply("identities", {
    ...guards(snapshot),
    operations: [
      ...["a", "b", "c"].map((id) => ({
        kind: "createEntity" as const,
        entity: { id, type: topic, label: id.toUpperCase(), properties: {} },
      })),
      {
        kind: "createEntity",
        entity: { id: "context", type: concept, label: "Context", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "b-context",
          type: related,
          sourceId: "b",
          targetId: "context",
          properties: {},
        },
      },
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: ["a", "b", "c", "context"],
        includeRelations: true,
      },
      { kind: "createView", viewId: "second", name: "Second view" },
      {
        kind: "includeObjects",
        viewId: "second",
        entityIds: ["b", "context"],
        relationshipIds: ["b-context"],
      },
      {
        kind: "addNodeOccurrence",
        viewId: "second",
        occurrence: { id: "repeat-b", entityId: "b", x: 700, y: 550, width: 160, height: 80 },
      },
    ],
  });
  const artifactDirectory = join(directory, ".model-evolution");
  const service = new ObjectMergeService(models, { artifactDirectory, ...options });
  const apply = async (operations: Operation[]) => {
    snapshot = await models.getModel("identities");
    return (snapshot = await models.apply("identities", { ...guards(snapshot), operations }));
  };
  return {
    directory,
    artifactDirectory,
    models,
    repository,
    service,
    same,
    related,
    apply,
    get snapshot() {
      return snapshot;
    },
    async close() {
      await models.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
async function resolvedMerge(
  service: ObjectMergeService,
  snapshot: ModelSnapshot,
): Promise<ObjectMergePlan> {
  const request: ObjectMergeRequest = {
    ...guards(snapshot),
    groups: [{ survivorId: "a", memberIds: ["b"] }],
  };
  const first = await service.previewMerge(snapshot.document.id, request);
  const resolutions: ObjectMergeResolutions = Object.fromEntries(
    first.conflicts.map((conflict) => [
      conflict.id,
      conflict.allowedChoices.includes("member")
        ? {
            choice: "member",
            memberId:
              conflict.values.find((value) => value.memberId === "a")?.memberId ??
              conflict.values[0]!.memberId,
          }
        : conflict.allowedChoices.includes("retain")
          ? { choice: "retain" }
          : { choice: "drop" },
    ]),
  );
  const result = await service.previewMerge(snapshot.document.id, { ...request, resolutions });
  assert.equal(
    result.canApply,
    true,
    JSON.stringify({ diagnostics: result.diagnostics, conflicts: result.conflicts }),
  );
  return result;
}

test("equivalence union is heterogeneous; detach removes every crossing assertion rather than one triangle edge", async () => {
  const f = await setup();
  try {
    const base = f.snapshot;
    const plan = await f.service.previewEquivalence("identities", {
      ...guards(base),
      action: "join",
      memberIds: ["a", "b", "c", "context"],
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    assert.equal((await f.models.getModel("identities")).checksum, base.checksum);
    const joined = await f.service.apply(
      "identities",
      { planId: plan.planId, requestId: "join" },
      "equivalence",
    );
    const typeGroup = (await f.service.getClass("identities", "context")).class;
    assert.deepEqual(typeGroup.memberIds, ["a", "b", "c", "context"]);
    assert.equal(typeGroup.mergeGroups.length, 1);
    assert.deepEqual(typeGroup.mergeGroups[0].memberIds, ["a", "b", "c"]);
    const crossing = await f.apply([
      {
        kind: "createRelationship",
        relationship: {
          id: "extra-b-c",
          type: f.same,
          sourceId: "b",
          targetId: "c",
          properties: {},
        },
      },
    ]);
    const detach = await f.service.previewEquivalence("identities", {
      ...guards(crossing),
      action: "detach",
      memberIds: ["b"],
    });
    assert.equal(detach.canApply, true, JSON.stringify(detach.diagnostics));
    await f.service.apply(
      "identities",
      { planId: detach.planId, requestId: "detach" },
      "equivalence",
    );
    assert.deepEqual((await f.service.getClass("identities", "b")).class.memberIds, ["b"]);
    assert.deepEqual((await f.service.getClass("identities", "a")).class.memberIds, [
      "a",
      "c",
      "context",
    ]);
    assert(joined.snapshot.document.entities.b);
  } finally {
    await f.close();
  }
});

test("merge preview is read-only; exact all-view effects, aliases, publication, durable replay and historical artifacts survive", async () => {
  const f = await setup();
  try {
    const base = f.snapshot,
      bytes = await readFile(join(f.directory, "identities.json"));
    const evolution = new ModelEvolutionService(f.models, {
      artifactDirectory: f.artifactDirectory,
    });
    const captured = await evolution.captureSnapshot("identities", {
      ...guards(base),
      name: "Before merge",
      scope: { kind: "model" },
    });
    const scenario = await evolution.createScenario(captured.id, { name: "Unchanged alternative" });
    const originalCapture = await readFile(join(f.artifactDirectory, `${captured.id}.json`));
    const originalScenario = await readFile(join(f.artifactDirectory, `${scenario.id}.json`));
    const preliminary = await f.service.previewMerge("identities", {
      ...guards(base),
      groups: [{ survivorId: "a", memberIds: ["b"] }],
    });
    assert.equal(preliminary.canApply, false);
    assert(preliminary.conflicts.some((value) => value.path.includes("label")));
    await assert.rejects(
      () => f.service.apply("identities", { planId: preliminary.planId, requestId: "blocked" }),
      code("OBJECT_MERGE_BLOCKED"),
    );
    const plan = await resolvedMerge(f.service, base);
    assert.deepEqual(await readFile(join(f.directory, "identities.json")), bytes);
    assert.equal(plan.planDigest, objectMergePlanDigest(plan));
    assert.equal(plan.proposed.revision, base.document.revision + 1);
    assert(plan.changes.some((change) => change.kind === "view" && change.id === "second"));
    let publication: ModelSnapshot | undefined;
    const stop = f.models.subscribe((_id, snapshot) => {
      publication = snapshot;
    });
    const [applied, concurrent] = await Promise.all([
      f.service.apply("identities", { planId: plan.planId, requestId: "merge-once" }, "merge"),
      f.service.apply("identities", { planId: plan.planId, requestId: "merge-once" }, "merge"),
    ]);
    stop();
    assert.equal(applied.replayed, false);
    assert.equal(concurrent.replayed, true);
    assert.deepEqual(applied.before, base);
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    assert.deepEqual(publication?.document, plan.proposed);
    assert.equal(applied.snapshot.document.identityAliases?.entities.b, "a");
    assert.equal(applied.snapshot.document.relationships["b-context"].sourceId, "a");
    for (const view of Object.values(applied.snapshot.document.views))
      assert(!Object.values(view.nodes).some((node) => node.entityId === "b"));
    assert.deepEqual(
      await readFile(join(f.artifactDirectory, `${captured.id}.json`)),
      originalCapture,
    );
    assert.deepEqual(
      await readFile(join(f.artifactDirectory, `${scenario.id}.json`)),
      originalScenario,
    );
    const later = await f.apply([
      { kind: "updateEntity", entityId: "c", label: "A later independent change" },
    ]);
    const restarted = new ObjectMergeService(f.models, { artifactDirectory: f.artifactDirectory });
    const replayed = await restarted.apply("identities", {
      planId: plan.planId,
      requestId: "merge-once",
    });
    assert.equal(replayed.replayed, true);
    assert.deepEqual(replayed.receipt, applied.receipt);
    assert.deepEqual(
      replayed.snapshot,
      applied.snapshot,
      "A receipt replay is the original command snapshot, not a later GET.",
    );
    assert.equal((await f.models.getModel("identities")).checksum, later.checksum);
    assert.deepEqual((await restarted.getClass("identities", "b")).class.memberIds, ["a"]);
    await assert.rejects(
      () => restarted.apply("identities", { planId: preliminary.planId, requestId: "merge-once" }),
      code("OBJECT_MERGE_REQUEST_REUSED"),
    );
    const exact = await restarted.getPlanPage("identities", plan.planId, {
      section: "json",
      limit: 100_000,
    });
    assert.equal(JSON.parse(String(exact.text)).planDigest, plan.planDigest);
  } finally {
    await f.close();
  }
});

test("stale models, vocabulary drift, expired plans and byte bounds reject before semantic writes", async () => {
  let now = Date.now();
  const f = await setup({ now: () => now, planTtlMs: 100 });
  try {
    const first = await resolvedMerge(f.service, f.snapshot);
    const current = await f.apply([
      { kind: "updateEntity", entityId: "c", label: "Changed outside the plan" },
    ]);
    await assert.rejects(
      () => f.service.apply("identities", { planId: first.planId, requestId: "stale" }),
      code("CONFLICT"),
    );
    const second = await resolvedMerge(f.service, current);
    const original = f.models.getModelProfile.bind(f.models);
    f.models.getModelProfile = (document) => ({
      ...original(document),
      description: "Vocabulary changed after review",
    });
    await assert.rejects(
      () => f.service.apply("identities", { planId: second.planId, requestId: "profile-change" }),
      code("CONFLICT"),
    );
    f.models.getModelProfile = original;
    now += 101;
    await assert.rejects(
      () => f.service.apply("identities", { planId: second.planId, requestId: "expired" }),
      code("OBJECT_MERGE_PLAN_EXPIRED"),
    );
    const bounded = new ObjectMergeService(f.models, {
      artifactDirectory: join(f.directory, "tiny"),
      maxEntryBytes: 1024,
    });
    await assert.rejects(() => resolvedMerge(bounded, current), code("OBJECT_MERGE_PREVIEW_LIMIT"));
    assert.equal((await f.models.getModel("identities")).checksum, current.checksum);
  } finally {
    await f.close();
  }
});

test("an interrupted receipt write recovers the exact committed file state after service restart without repeating the merge", async () => {
  const f = await setup();
  try {
    const plan = await resolvedMerge(f.service, f.snapshot);
    const write = f.service.journal.write.bind(f.service.journal);
    f.service.journal.write = async (...args: Parameters<typeof write>) => {
      if (args[0] === "receipt") throw new Error("Simulated receipt storage outage");
      return write(...args);
    };
    await assert.rejects(
      () => f.service.apply("identities", { planId: plan.planId, requestId: "recover-me" }),
      code("OBJECT_MERGE_OUTCOME_UNKNOWN"),
    );
    const committed = await f.models.getModel("identities");
    assert.deepEqual(committed.document, plan.proposed);
    const restarted = new ObjectMergeService(f.models, { artifactDirectory: f.artifactDirectory });
    const recovered = await restarted.apply("identities", {
      planId: plan.planId,
      requestId: "recover-me",
    });
    assert.equal(recovered.replayed, true);
    assert.equal(recovered.snapshot.checksum, committed.checksum);
    assert.equal(
      (await f.models.getModel("identities")).document.revision,
      committed.document.revision,
    );
    assert(
      (await restarted.getReceipt("identities", "recover-me"))?.checksum === committed.checksum,
    );
  } finally {
    await f.close();
  }
});

test("native-capable repositories prepare even authored roots and preserve a confirmed commit when projection is pending", async () => {
  const f = await setup();
  let preparations = 0,
    writes = 0;
  try {
    const adapter: NativeObjectMergeAdapter = {
      async prepareObjectMerge(modelId, request) {
        preparations++;
        const before = await f.models.getModel(modelId),
          profile = f.models.getModelProfile(before.document);
        const plan = planObjectMerge(before.document, profile, request);
        if (!plan.valid) return { plan };
        const document = parseDocument({
          ...plan.proposed,
          revision: before.document.revision + Number(plan.changed),
        });
        const proposed = { document, checksum: checksumDocument(document) };
        const prepared: NativePreparedMerge = {
          version: 1,
          modelId,
          before,
          proposed,
          profileDigest: evolutionDigest(profile),
          workspaceId: "test",
          preparedAt: new Date().toISOString(),
          nativeReadSetDigest: "f".repeat(64),
          nativeChanges: [],
          changes: [],
          peers: [],
          digest: "e".repeat(64),
        };
        return {
          plan: {
            ...plan,
            proposed: document,
            retainedViewChanges: [
              { viewId: "retained", before: { nodeId: "b" }, after: { nodeId: "a" } },
            ],
            peerChanges: [
              {
                modelId: "peer",
                before: { ...before, document: { ...before.document, id: "peer" } },
                proposed: { ...proposed, document: { ...document, id: "peer" } },
                viewChanges: [],
                effects: [],
              },
            ],
          },
          prepared,
          proposedChecksum: proposed.checksum,
        };
      },
      async applyPreparedObjectMerge(modelId, { prepared }) {
        writes++;
        const saved = await f.repository.transact(
          modelId,
          prepared.before.document.revision,
          prepared.before.checksum,
          () => structuredClone(prepared.proposed.document),
        );
        return {
          before: prepared.before,
          receipt: { revision: saved.document.revision, checksum: saved.checksum },
          replayed: false,
          projection: { status: "pending", code: "TEST_INDEX_OFFLINE" },
        };
      },
    };
    const service = new ObjectMergeService(f.models, {
      artifactDirectory: f.artifactDirectory,
      nativeAdapter: adapter,
    });
    const plan = await resolvedMerge(service, f.snapshot),
      count = preparations;
    assert.equal(plan.native, true);
    const summary = await service.getPlanPage("identities", plan.planId);
    assert.equal((summary.counts as { peerChanges: number }).peerChanges, 1);
    assert.deepEqual(
      (await service.getPlanPage("identities", plan.planId, { section: "peerChanges" })).rows,
      plan.peerChanges,
    );
    assert.deepEqual(
      (await service.getPlanPage("identities", plan.planId, { section: "retainedViewChanges" }))
        .rows,
      plan.retainedViewChanges,
    );
    const applied = await service.apply("identities", {
      planId: plan.planId,
      requestId: "native-commit",
    });
    assert.equal(preparations, count, "Apply must not replan native effects.");
    assert.equal(writes, 1);
    assert.equal(applied.native, true);
    assert.equal(applied.projection?.status, "pending");
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    assert.equal(applied.snapshot.persistence?.source, "committed");
    await service.apply("identities", { planId: plan.planId, requestId: "native-commit" });
    assert.equal(writes, 1);
  } finally {
    await f.close();
  }
});

test("journal rejects symlink records and reserves receipt capacity before another command is admitted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "merge-journal-"));
  try {
    const journal = new ObjectMergeJournal({
      artifactDirectory: directory,
      maxReceipts: 1,
      maxPending: 2,
    });
    await journal.write("receipt", "model", "one", { value: "confirmed" });
    await assert.rejects(
      () => journal.write("intent", "model", "two", { reservedReceiptBytes: 100 }),
      code("OBJECT_MERGE_STORAGE_LIMIT"),
    );
    const receipt = (await readdir(journal.directory)).find((file) => file.startsWith("receipt-"))!;
    const bytes = await readFile(join(journal.directory, receipt));
    await writeFile(join(directory, "external.json"), bytes);
    await rm(join(journal.directory, receipt));
    await symlink(join(directory, "external.json"), join(journal.directory, receipt));
    await assert.rejects(
      () => journal.read("receipt", "model", "one"),
      code("OBJECT_MERGE_STORAGE_INVALID"),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("class discovery and absent journal reads create no artifacts; write policy rejects before preview or apply storage", async () => {
  const f = await setup();
  try {
    const files = await readdir(f.directory);
    assert.equal((await f.service.listClasses("identities")).total, 0);
    assert.deepEqual((await f.service.getClass("identities", "a")).class.memberIds, ["a"]);
    assert.equal(await f.service.getReceipt("identities", "not-written"), null);
    await assert.rejects(
      () => lstat(f.artifactDirectory),
      (error) => (error as NodeJS.ErrnoException).code === "ENOENT",
    );
    assert.deepEqual(await readdir(f.directory), files);
    const repository = f.repository as FileModelRepository & {
      assertEvolutionArtifactWrite(id: string): Promise<void>;
    };
    repository.assertEvolutionArtifactWrite = async () => {
      throw new DomainError(
        "READ_ONLY_PROFILE",
        "Artifacts cannot be written in this profile.",
        [],
        403,
      );
    };
    await assert.rejects(
      () =>
        f.service.previewEquivalence("identities", {
          ...guards(f.snapshot),
          action: "join",
          memberIds: ["a", "b"],
        }),
      code("READ_ONLY_PROFILE"),
    );
    await assert.rejects(
      () =>
        f.service.previewMerge("identities", {
          ...guards(f.snapshot),
          groups: [{ survivorId: "a", memberIds: ["b"] }],
        }),
      code("READ_ONLY_PROFILE"),
    );
    await assert.rejects(
      () => f.service.apply("identities", { planId: "missing", requestId: "not-admitted" }),
      code("READ_ONLY_PROFILE"),
    );
    assert.deepEqual(await readdir(f.directory), files);
    assert.equal((await f.models.getModel("identities")).checksum, f.snapshot.checksum);
  } finally {
    await f.close();
  }
});

test("journal recovers a proven dead owner and never steals a live, foreign or replaced lease", async () => {
  const directory = await mkdtemp(join(tmpdir(), "merge-journal-lease-"));
  try {
    let clock = 0;
    const journal = new ObjectMergeJournal({
      artifactDirectory: directory,
      leaseRetryRuntime: {
        now: () => clock,
        wait: async (milliseconds) => {
          clock += milliseconds;
        },
        random: () => 0.5,
      },
    });
    const key = "apply:identities",
      leaseDirectory = join(
        journal.directory,
        ".leases",
        `apply-${evolutionDigest(key).slice(0, 1)}`,
        ".transactions",
      );
    const lease = join(leaseDirectory, "write.lock");
    await mkdir(leaseDirectory, { recursive: true, mode: 0o700 });
    const child = spawnSync(process.execPath, ["-e", "process.exit(0)"]);
    assert.equal(child.status, 0);
    assert(child.pid > 0);
    assert.throws(
      () => process.kill(child.pid, 0),
      (error) => (error as NodeJS.ErrnoException).code === "ESRCH",
    );
    await writeFile(
      lease,
      JSON.stringify({ host: hostname(), pid: child.pid, nonce: randomUUID() }),
    );
    let writes = 0;
    await journal.lock(key, async () => {
      writes++;
      await journal.write("receipt", "identities", "recovered", { confirmed: true });
    });
    assert.equal(writes, 1);
    assert.deepEqual(await journal.read("receipt", "identities", "recovered"), { confirmed: true });
    await assert.rejects(
      () => lstat(lease),
      (error) => (error as NodeJS.ErrnoException).code === "ENOENT",
    );
    for (const host of [hostname(), "a-different-host.invalid"]) {
      const owner = JSON.stringify({ host, pid: process.pid, nonce: randomUUID() });
      await writeFile(lease, owner);
      await assert.rejects(
        () =>
          journal.lock(key, async () => {
            writes++;
          }),
        code("OBJECT_MERGE_BUSY"),
      );
      assert.equal(await readFile(lease, "utf8"), owner);
      await rm(lease);
    }
    const replacement = JSON.stringify({ host: hostname(), pid: process.pid, nonce: randomUUID() });
    await assert.rejects(
      () =>
        journal.lock(key, async () => {
          await writeFile(lease, replacement);
        }),
      code("SOURCE_LOCK_LOST"),
    );
    assert.equal(await readFile(lease, "utf8"), replacement);
    assert.equal(writes, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("native project equivalence uses the exact prepared repository path without rewriting native records", async () => {
  const directory = await mkdtemp(join(tmpdir(), "equivalence-prepared-"));
  const repository = new DotLocalRepository([join(directory, "storage")], undefined, {
    indexIdleMs: 60_000,
  });
  const models = new ModelService(repository);
  try {
    const [model] = await models.listModels(),
      stamp = "2026-01-01T00:00:00.000Z";
    for (const id of ["left", "right"])
      await repository.createSource(model.id, {
        type: "project",
        object: {
          id,
          name: id,
          title: id,
          description: "",
          createdAt: stamp,
          updatedAt: stamp,
          retiredAt: null,
          tags: {},
          metadata: {},
          relations: { partOf: null },
        },
        body: `Preserve ${id} source text.`,
      });
    const left = await repository.getSource(model.id, "project", "left"),
      right = await repository.getSource(model.id, "project", "right");
    const service = new ObjectMergeService(models, {
      artifactDirectory: await repository.evolutionArtifactDirectory(),
      nativeAdapter: repository,
    });
    const before = await models.getModel(model.id);
    const plan = await service.previewEquivalence(model.id, {
      ...guards(before),
      action: "join",
      memberIds: [nativeId("project", "left"), nativeId("project", "right")],
    });
    assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
    const applied = await service.apply(
      model.id,
      { planId: plan.planId, requestId: "prepared-equivalence" },
      "equivalence",
    );
    assert.deepEqual(applied.snapshot.document, plan.proposed);
    assert.equal((await models.getModel(model.id)).checksum, applied.snapshot.checksum);
    assert.equal((await repository.getSource(model.id, "project", "left")).checksum, left.checksum);
    assert.equal(
      (await repository.getSource(model.id, "project", "right")).checksum,
      right.checksum,
    );
    const reloaded = new ObjectMergeService(models, {
      artifactDirectory: await repository.evolutionArtifactDirectory(),
      nativeAdapter: repository,
    });
    assert.equal(
      (await reloaded.apply(model.id, { planId: plan.planId, requestId: "prepared-equivalence" }))
        .replayed,
      true,
    );
  } finally {
    await models.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});
