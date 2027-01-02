import assert from "node:assert/strict";
import test from "node:test";
import { deletionPresent, deletionTargets } from "../client/deletion-preview.js";
import { canRebaseQueuedOperations, MutationQueue } from "../client/mutation-queue.js";
import type { ModelSnapshot, Operation } from "../contracts.js";

function fixture(): ModelSnapshot {
  return {
    checksum: "base",
    document: {
      schemaVersion: 1,
      id: "m",
      name: "Model",
      revision: 1,
      profile: { id: "mindmap", version: "1" },
      entities: {
        a: { id: "a", type: "topic", label: "A", properties: { color: "blue" } },
        b: { id: "b", type: "topic", label: "B", properties: {} },
      },
      relationships: {
        ab: { id: "ab", type: "link", sourceId: "a", targetId: "b", properties: {} },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            a1: { id: "a1", entityId: "a", x: 0, y: 0, width: 100, height: 60 },
            a2: { id: "a2", entityId: "a", x: 200, y: 0, width: 100, height: 60 },
            b1: { id: "b1", entityId: "b", x: 400, y: 0, width: 100, height: 60 },
          },
          edges: {
            edge: {
              id: "edge",
              relationshipId: "ab",
              sourceOccurrenceId: "a1",
              targetOccurrenceId: "b1",
            },
          },
        },
      },
    },
  };
}

test("pending deletion distinguishes one occurrence from all occurrences and its incident relationships", () => {
  const base = fixture(),
    saved = structuredClone(base);
  const local = deletionTargets(
    [{ kind: "removeOccurrence", viewId: "main", occurrenceId: "a1" }],
    base,
    "main",
  );
  assert.deepEqual([...local.nodeIds], ["a1"]);
  assert.deepEqual([...local.edgeIds], ["edge"]);
  assert.equal(local.entityIds.size, 0);
  assert.equal(local.relationshipIds.size, 0);
  const canonical = deletionTargets(
    [{ kind: "deleteEntity", entityId: "a", cascade: true }],
    base,
    "main",
  );
  assert.deepEqual([...canonical.nodeIds], ["a1", "a2"]);
  assert.deepEqual([...canonical.relationshipIds], ["ab"]);
  const next = structuredClone(base);
  next.checksum = "next";
  delete next.document.entities.a;
  delete next.document.relationships.ab;
  delete next.document.views.main.nodes.a1;
  delete next.document.views.main.nodes.a2;
  delete next.document.views.main.edges.edge;
  assert.equal(deletionPresent(canonical, base, "main"), true);
  assert.equal(deletionPresent(canonical, next, "main"), false);
  assert.deepEqual(
    base,
    saved,
    "Preview calculation must not mutate the source snapshot or history.",
  );
});

test("queued independent creates and untouched-property updates rebase, conflicting changes do not", () => {
  const base = fixture(),
    latest = structuredClone(base);
  latest.checksum = "latest";
  latest.document.revision++;
  latest.document.entities.b.label = "Unrelated new title";
  const creation: Operation[] = [
    { kind: "createEntity", entity: { id: "new", type: "topic", label: "New", properties: {} } },
    {
      kind: "updateNodeOccurrence",
      viewId: "@all",
      occurrenceId: "new",
      bounds: { x: 1, y: 2, width: 100, height: 60 },
    },
  ];
  assert(canRebaseQueuedOperations(base, latest, creation));
  assert(
    canRebaseQueuedOperations(base, latest, [
      { kind: "updateEntity", entityId: "a", label: "Edited A" },
    ]),
  );
  latest.document.entities.a.properties.color = "red";
  assert(
    canRebaseQueuedOperations(base, latest, [
      { kind: "updateEntity", entityId: "a", label: "Edited A" },
    ]),
  );
  assert(
    !canRebaseQueuedOperations(base, latest, [
      { kind: "updateEntity", entityId: "a", properties: { color: "green" } },
    ]),
  );
  assert(
    !canRebaseQueuedOperations(base, latest, [
      { kind: "deleteEntity", entityId: "a", cascade: true },
    ]),
  );
  const fresh = structuredClone(base);
  fresh.checksum = "other";
  fresh.document.relationships.ba = {
    id: "ba",
    type: "link",
    sourceId: "b",
    targetId: "a",
    properties: {},
  };
  assert(
    !canRebaseQueuedOperations(base, fresh, [
      { kind: "deleteEntity", entityId: "a", cascade: true },
    ]),
    "A queued cascade cannot silently delete a concurrently added relationship.",
  );
  delete fresh.document.views.main;
  assert(
    !canRebaseQueuedOperations(base, fresh, [
      { kind: "includeObjects", viewId: "main", entityIds: ["a"] },
    ]),
  );
});

test("bounded queue preserves model order, drains on rejection, and does not serialize different models", async () => {
  const queue = new MutationQueue(3),
    seen: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = queue.enqueue("m", async () => {
    seen.push("first");
    await gate;
    throw new Error("Rejected");
  });
  const observedFirst = first.catch(() => undefined);
  const second = queue.enqueue("m", async () => {
    seen.push("second");
    return 2;
  });
  const other = queue.enqueue("other", async () => {
    seen.push("other");
    return 3;
  });
  await assert.rejects(
    queue.enqueue("full", async () => 4),
    /queue is full/,
  );
  assert.equal(await other, 3);
  assert.deepEqual(seen, ["first", "other"]);
  release();
  await observedFirst;
  assert.equal(await second, 2);
  await queue.idle("m");
  assert.deepEqual(seen, ["first", "other", "second"]);
  assert.equal(queue.size, 0);
});

for (const rejects of [false, true])
  test(`idle includes dependent writes admitted by a ${rejects ? "rejected" : "confirmed"} receipt completion`, async () => {
    const queue = new MutationQueue();
    let release!: () => void,
      started!: () => void,
      drained = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const nextStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = queue.enqueue("model", async () => {
      if (rejects) throw new Error("Known rejection");
    });
    const completion = first
      .catch(() => undefined)
      .finally(() =>
        queue.enqueue("model", async () => {
          started();
          await gate;
        }),
      );
    const idle = queue.idle("model").then(() => {
      drained = true;
    });
    await nextStarted;
    await Promise.resolve();
    assert.equal(drained, false, "The final layout write still awaits its receipt.");
    release();
    await Promise.all([completion, idle]);
    assert.equal(drained, true);
    assert.equal(queue.size, 0);
  });
