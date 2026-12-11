import assert from "node:assert/strict";
import test from "node:test";
import { EditHistory } from "../client/edit-history.js";
import type { IdleWorkScope, IdleWorkTask } from "../client/idle-work.js";
import { JsonByteCount } from "../client/json-byte-count.js";
import type { ModelSnapshot } from "../contracts.js";
import { ProfileRegistry } from "../profiles.js";

class Work implements IdleWorkScope {
  jobs = new Map<string, (task: IdleWorkTask) => void | Promise<void>>();
  version = 0;
  schedule(key: string, work: (task: IdleWorkTask) => void | Promise<void>) {
    this.jobs.set(key, work);
    this.version++;
  }
  cancel(key: string) {
    this.jobs.delete(key);
    this.version++;
  }
  dispose() {
    this.jobs.clear();
    this.version++;
  }
  async run(interruptAfter = Infinity) {
    const job = this.jobs.get("budget");
    if (!job) return;
    const version = this.version,
      controller = new AbortController();
    let checkpoints = 0;
    const current = () => !controller.signal.aborted && version === this.version;
    try {
      await job({
        signal: controller.signal,
        isCurrent: current,
        checkpoint: async () => {
          if (++checkpoints >= interruptAfter) controller.abort();
          if (!current()) throw new DOMException("Interrupted", "AbortError");
        },
      });
      if (current()) this.jobs.delete("budget");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
    }
  }
}

function snapshot(revision: number, notes = ""): ModelSnapshot {
  return {
    checksum: String(revision).padStart(64, "0"),
    document: {
      schemaVersion: 1,
      id: "history",
      name: "History",
      revision,
      profile: { id: "mindmap", version: "1.0.0" },
      entities: {
        item: { id: "item", label: `Item ${revision}`, type: "topic", properties: { notes } },
      },
      relationships: {},
      views: {},
    },
  };
}

test("JSON byte accounting matches encoded JSON, including escaped and split Unicode", () => {
  const values = [
    null,
    false,
    true,
    -0,
    1e-20,
    NaN,
    Infinity,
    ["x", undefined, undefined, "尾"],
    {
      escaped: '\n\t\r\b\f\u0000"\\',
      unicode: "é中😀\ud800x\udc00",
      omitted: undefined,
      nested: [{ a: 12.34, b: null }],
    },
    `${"x".repeat(4095)}😀\ud800`,
  ];
  for (const value of values) {
    const count = new JsonByteCount(value);
    while (!count.done) count.step(7);
    assert.equal(count.size, Buffer.byteLength(JSON.stringify(value)));
  }
});

test("one large property is stepped and accounting stops once the retention budget is exceeded", () => {
  const count = new JsonByteCount({ text: "x".repeat(100_000) }, 500);
  count.step(32);
  assert.equal(count.done, false);
  assert.ok(count.size < 100);
  while (!count.done) count.step(32);
  assert.ok(count.size > 500 && count.size < 540);
});

test("a durable acknowledgement reads no model payload and becomes undoable before idle accounting", async () => {
  const work = new Work(),
    messages: string[] = [],
    history = new EditHistory(
      () => {},
      (value) => messages.push(value),
      work,
    );
  const before = snapshot(0, "x".repeat(100_000)),
    after = snapshot(1, "x".repeat(100_000));
  let reads = 0;
  for (const value of [before, after]) {
    const entities = value.document.entities;
    Object.defineProperty(value.document, "entities", {
      enumerable: true,
      get() {
        reads++;
        return entities;
      },
    });
  }
  history.observe(before);
  history.begin("create", before);
  history.accept("create", before.checksum, after);
  assert.equal(reads, 0);
  assert.equal(history.canUndo, true);
  await work.run(3);
  assert.ok(reads > 0);
  assert.equal(history.canUndo, true);
  await work.run();
  assert.equal(reads, 2, "input resumes counters instead of rereading completed members");
  assert.equal(history.canUndo, true);
  assert.deepEqual(messages, []);
  history.reset();
  work.dispose();
});

test("a matched unsequenced source receipt stays undoable through its later indexed freshness event", () => {
  const work = new Work(),
    messages: string[] = [],
    history = new EditHistory(
      () => {},
      (message) => messages.push(message),
      work,
    );
  const before = { ...snapshot(0), projectionEpoch: "cache", projectionGeneration: 10 };
  const after: ModelSnapshot = {
    ...snapshot(1),
    persistence: { source: "committed", index: "pending" },
  };
  history.observe(before);
  history.begin("own", before);
  history.accept("own", before.checksum, after);
  assert.equal(history.canUndo, true);
  history.observe(after);
  history.observe({
    ...after,
    projectionEpoch: "cache",
    projectionGeneration: 11,
    persistence: { source: "committed", index: "fresh" },
  });
  assert.equal(history.canUndo, true);
  assert.deepEqual(messages, []);
  history.reset();
  work.dispose();
});

test("a delayed indexed acknowledgement cannot move history behind a newer rollback to the same checksum", () => {
  const work = new Work(),
    history = new EditHistory(
      () => {},
      () => {},
      work,
    );
  const before = { ...snapshot(0), projectionEpoch: "cache", projectionGeneration: 10 };
  const after = { ...snapshot(1), projectionEpoch: "cache", projectionGeneration: 11 };
  history.observe(before);
  history.begin("own", before);
  history.observe({ ...before, projectionGeneration: 12 });
  history.accept("own", before.checksum, after);
  assert.equal(history.canUndo, false);
  history.reset();
  work.dispose();
});

test("the byte budget prunes oversized history after acknowledgement without changing saved state", async () => {
  const work = new Work(),
    messages: string[] = [],
    history = new EditHistory(
      () => {},
      (value) => messages.push(value),
      work,
    );
  const before = snapshot(0, "x".repeat(3_100_000)),
    after = snapshot(1, "x".repeat(3_100_000));
  history.observe(before);
  history.begin("large", before);
  history.accept("large", before.checksum, after);
  assert.equal(history.canUndo, true);
  assert.deepEqual(messages, []);
  await work.run();
  assert.equal(history.canUndo, false);
  assert.match(messages[0], /saved successfully/);
  assert.equal(after.document.revision, 1);
  history.reset();
  work.dispose();
});

test("reset and newer acknowledged edits cannot receive a stale idle budget result", async () => {
  const work = new Work(),
    messages: string[] = [],
    history = new EditHistory(
      () => {},
      (value) => messages.push(value),
      work,
    );
  const before = snapshot(0, "x".repeat(3_100_000)),
    after = snapshot(1, "x".repeat(3_100_000));
  history.observe(before);
  history.begin("old", before);
  history.accept("old", before.checksum, after);
  await work.run(2);
  const fresh = snapshot(7),
    next = snapshot(8);
  history.reset(fresh);
  history.begin("new", fresh);
  history.accept("new", fresh.checksum, next);
  await work.run();
  assert.equal(history.canUndo, true);
  assert.deepEqual(messages, []);
  history.reset();
  work.dispose();
});

test("idle trimming after Undo keeps Redo adjacent to the current boundary", async () => {
  const work = new Work(),
    history = new EditHistory(
      () => {},
      () => {},
      work,
    );
  const profile = new ProfileRegistry().get("mindmap");
  let current = snapshot(0, "x".repeat(1_200_000));
  history.observe(current);
  for (let index = 1; index <= 4; index++) {
    const next = snapshot(index, "x".repeat(1_200_000));
    history.begin(`edit-${index}`, current);
    history.accept(`edit-${index}`, current.checksum, next);
    current = next;
  }
  const replay = async (direction: "undo" | "redo") => {
    await history.replay(direction, current, profile, async (operations) => {
      const label = operations.find(
        (operation) => operation.kind === "updateEntity" && operation.entityId === "item",
      );
      assert.ok(label?.kind === "updateEntity" && typeof label.label === "string");
      const next = snapshot(
        current.document.revision + 1,
        current.document.entities.item.properties.notes as string,
      );
      next.document.entities.item.label = label.label;
      current = next;
      return next;
    });
  };
  await replay("undo");
  await replay("undo");
  await replay("undo");
  assert.equal(current.document.entities.item.label, "Item 1");
  await work.run();
  assert.equal(history.canRedo, true);
  await replay("redo");
  assert.equal(
    current.document.entities.item.label,
    "Item 2",
    "Redo must not skip a trimmed transition",
  );
  await replay("undo");
  assert.equal(
    current.document.entities.item.label,
    "Item 1",
    "Undo must return to the same boundary",
  );
  history.reset();
  work.dispose();
});
