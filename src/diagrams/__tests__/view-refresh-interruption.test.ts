import assert from "node:assert/strict";
import test from "node:test";
import { ViewRefreshScheduler } from "../view-refresh-scheduler.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function within<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Refresh did not advance")), 3000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test("foreground activity aborts an active optional refresh and resumes once the model is quiet", async () => {
  const first = deferred<AbortSignal>(),
    second = deferred<void>(),
    errors: unknown[] = [];
  let calls = 0;
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["model"],
      report: (error) => errors.push(error),
      async refresh(_id, signal) {
        calls++;
        if (calls === 1) {
          first.resolve(signal);
          await new Promise<void>((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
          );
        } else second.resolve();
      },
    },
    { idleMs: 60_000, changeDelayMs: 5 },
  );
  try {
    scheduler.start();
    const signal = await within(first.promise);
    scheduler.begin("model");
    assert(signal.aborted);
    scheduler.end("model");
    await within(second.promise);
    assert.equal(calls, 2);
    assert.deepEqual(errors, []);
  } finally {
    await scheduler.close();
  }
});

test("activity for another model does not abort an unrelated active refresh; close drains it", async () => {
  const started = deferred<AbortSignal>();
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["one"],
      report: (error) => {
        throw error;
      },
      async refresh(_id, signal) {
        started.resolve(signal);
        await new Promise<void>((resolve) =>
          signal.addEventListener("abort", () => resolve(), { once: true }),
        );
      },
    },
    { idleMs: 60_000, changeDelayMs: 5 },
  );
  scheduler.start();
  const signal = await within(started.promise);
  scheduler.touch("two");
  assert.equal(signal.aborted, false);
  await scheduler.close();
  assert.equal(signal.aborted, true);
});

test("one editor going idle cannot release another editor active on the same model", async () => {
  const initial = deferred<void>(),
    refreshed = deferred<void>();
  let calls = 0;
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["model"],
      report: (error) => {
        throw error;
      },
      async refresh() {
        if (++calls === 1) initial.resolve();
        else refreshed.resolve();
      },
    },
    { idleMs: 60_000, changeDelayMs: 5 },
  );
  try {
    scheduler.start();
    await within(initial.promise);
    scheduler.noteEditorActivity("model", "one", true);
    scheduler.noteEditorActivity("model", "two", true);
    scheduler.changed("model");
    scheduler.noteEditorActivity("model", "one", false);
    await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(calls, 1, "another live lease keeps optional work paused");
    scheduler.noteEditorActivity("model", "two", false);
    await within(refreshed.promise);
    assert.equal(calls, 2);
  } finally {
    await scheduler.close();
  }
});

test("a disconnected editor lease expires and cannot leave optional refresh permanently suspended", async () => {
  const initial = deferred<void>(),
    refreshed = deferred<void>();
  let calls = 0;
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["model"],
      report: (error) => {
        throw error;
      },
      async refresh() {
        if (++calls === 1) initial.resolve();
        else refreshed.resolve();
      },
    },
    { idleMs: 60_000, changeDelayMs: 5 },
  );
  try {
    scheduler.start();
    await within(initial.promise);
    const start = Date.now();
    scheduler.noteEditorActivity("model", "disconnected", true);
    scheduler.changed("model");
    await within(refreshed.promise);
    assert(Date.now() - start >= 1_950, "the active lease is respected before its bounded expiry");
    assert.equal(calls, 2);
  } finally {
    await scheduler.close();
  }
});
