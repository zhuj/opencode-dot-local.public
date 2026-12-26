import assert from "node:assert/strict";
import test from "node:test";
import {
  createEditorActivityReporter,
  type EditorActivityClock,
} from "../client/editor-activity.js";

class Clock implements EditorActivityClock {
  time = 0;
  serial = 0;
  jobs = new Map<number, { at: number; run: () => void }>();
  now() {
    return this.time;
  }
  timer(run: () => void, delay: number) {
    const id = ++this.serial;
    this.jobs.set(id, { at: this.time + delay, run });
    return id;
  }
  clearTimer(id: number) {
    this.jobs.delete(id);
  }
  async advance(amount: number) {
    const end = this.time + amount;
    for (;;) {
      const next = [...this.jobs]
        .filter(([, job]) => job.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      this.jobs.delete(next[0]);
      this.time = next[1].at;
      next[1].run();
      await settle();
    }
    this.time = end;
    await settle();
  }
}
async function settle() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

test("continuous pointer activity sends bounded heartbeats and one quiet hint", async () => {
  const clock = new Clock(),
    sent: Array<[string, boolean, number]> = [];
  const reporter = createEditorActivityReporter({
    clock,
    async send(id, active) {
      sent.push([id, active, clock.now()]);
    },
  });
  reporter.setModel("a");
  reporter.activity();
  await settle();
  for (let i = 0; i < 250; i++) {
    await clock.advance(10);
    reporter.activity();
    await settle();
  }
  assert.deepEqual(sent, [
    ["a", true, 0],
    ["a", true, 1000],
    ["a", true, 2000],
  ]);
  await clock.advance(249);
  assert.equal(sent.length, 3);
  await clock.advance(1);
  assert.deepEqual(sent.at(-1), ["a", false, 2750]);
  reporter.dispose();
  assert.equal(clock.jobs.size, 0);
});

test("a slow activity channel coalesces superseded hints without reordering idle after resumed input", async () => {
  const clock = new Clock(),
    sent: Array<[string, boolean]> = [];
  let release!: () => void;
  const reporter = createEditorActivityReporter({
    clock,
    async send(id, active) {
      sent.push([id, active]);
      if (sent.length === 1)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
    },
  });
  reporter.setModel("a");
  reporter.activity();
  await settle();
  await clock.advance(250); // Idle is queued behind a held request.
  reporter.activity();
  await settle(); // New input supersedes that idle hint.
  assert.deepEqual(sent, [["a", true]]);
  release();
  await settle();
  assert.deepEqual(sent, [
    ["a", true],
    ["a", true],
  ]);
  await clock.advance(250);
  assert.deepEqual(sent.at(-1), ["a", false]);
  reporter.dispose();
});

test("navigation releases the previous model and hint failures do not block the next model", async () => {
  const clock = new Clock(),
    sent: Array<[string, boolean]> = [];
  const reporter = createEditorActivityReporter({
    clock,
    async send(id, active) {
      sent.push([id, active]);
      if (sent.length === 1) throw new Error("offline");
    },
  });
  reporter.setModel("a");
  reporter.activity();
  await settle();
  reporter.setModel("b");
  reporter.activity();
  await settle();
  assert.deepEqual(sent, [
    ["a", true],
    ["a", false],
    ["b", true],
  ]);
  reporter.dispose();
  await settle();
  assert.deepEqual(sent.at(-1), ["b", false]);
  assert.equal(clock.jobs.size, 0);
});
