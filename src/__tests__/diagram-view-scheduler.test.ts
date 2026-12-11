import { jest, test } from "bun:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DomainError } from "#diagram/contracts.js";
import { SourceFiles } from "#diagram/dot-local/source-files.js";
import { ViewRefreshScheduler } from "#diagram/view-refresh-scheduler.js";
import { withDeadline } from "../../test/helpers/timing.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Settle the finite async list/refresh/finally chain after advancing timer time.
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

test("view refresh startup, source changes, and long idle coalesce around active edits", async () => {
  jest.useFakeTimers({ now: 10_000 });
  const calls: string[] = [],
    failures: unknown[] = [];
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["model"],
      refresh: async (id) => {
        calls.push(id);
      },
      report: (error) => {
        failures.push(error);
      },
    },
    { idleMs: 100, changeDelayMs: 10 },
  );
  try {
    scheduler.start();
    await settle();
    jest.advanceTimersByTime(0);
    await settle();
    assert.deepEqual(calls, ["model"]);
    scheduler.begin("model");
    scheduler.changed("model");
    scheduler.changed("model");
    scheduler.changed("model");
    jest.advanceTimersByTime(500);
    await settle();
    assert.equal(calls.length, 1, "Background refresh must not run during a tracked edit");
    scheduler.end("model");
    jest.advanceTimersByTime(9);
    await settle();
    assert.equal(calls.length, 1);
    jest.advanceTimersByTime(1);
    await settle();
    assert.equal(calls.length, 2, "A burst of changes should produce one recalculation");
    jest.advanceTimersByTime(90);
    scheduler.touch("model");
    jest.advanceTimersByTime(99);
    await settle();
    assert.equal(calls.length, 2, "Recent foreground activity postpones the long-idle trigger");
    jest.advanceTimersByTime(1);
    await settle();
    assert.equal(calls.length, 3);
    assert.deepEqual(failures, []);
  } finally {
    await scheduler.close();
    jest.useRealTimers();
  }
});

test("a busy derived refresh is deferred quietly while actual repeated failures are logged once", async () => {
  jest.useFakeTimers({ now: 10_000 });
  let calls = 0;
  const errors: unknown[] = [];
  const broken = new DomainError("QUERY_RUNTIME", "Invalid saved query");
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["model"],
      refresh: async () => {
        calls++;
        if (calls === 1) throw new DomainError("VIEW_REFRESH_BUSY", "More edits arrived", [], 503);
        if (calls < 4) throw broken;
      },
      report: (error) => {
        errors.push(error);
      },
    },
    { idleMs: 100, changeDelayMs: 10 },
  );
  try {
    scheduler.start();
    await settle();
    jest.advanceTimersByTime(0);
    await settle();
    assert.equal(calls, 1);
    assert.deepEqual(errors, []);
    jest.advanceTimersByTime(10);
    await settle();
    assert.equal(calls, 2);
    assert.deepEqual(errors, [broken]);
    jest.advanceTimersByTime(100);
    await settle();
    assert.equal(calls, 3);
    assert.deepEqual(errors, [broken]);
    jest.advanceTimersByTime(100);
    await settle();
    assert.equal(calls, 4);
    assert.deepEqual(errors, [broken]);
  } finally {
    await scheduler.close();
    jest.useRealTimers();
  }
});

test("scheduler changes emitted inside a source lease acquire later without inheriting the lease", async () => {
  const directory = await mkdtemp(join(tmpdir(), "view-refresh-scope-"));
  const files = new SourceFiles(join(directory, "storage"));
  const attempted = deferred<void>(),
    completed = deferred<void>(),
    release = deferred<void>();
  const failures: unknown[] = [];
  let acquired = false;
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => [],
      refresh: async () => {
        attempted.resolve();
        try {
          await files.withLock(async () => {
            acquired = true;
          });
        } finally {
          completed.resolve();
        }
      },
      report: (error) => {
        failures.push(error);
      },
    },
    { idleMs: 60_000, changeDelayMs: 1 },
  );
  let writer: Promise<void> | undefined;
  try {
    scheduler.start();
    writer = files.withLock(async () => {
      scheduler.changed("model");
      await withDeadline(attempted.promise, 3000, "The scheduled refresh did not attempt a lease");
      assert.equal(acquired, false, "A subscriber refresh must not join the in-progress write");
      await release.promise;
    });
    await withDeadline(attempted.promise);
    release.resolve();
    await withDeadline(writer);
    await withDeadline(completed.promise);
    await scheduler.close();
    assert.equal(acquired, true);
    assert.deepEqual(failures, []);
  } finally {
    release.resolve();
    await writer?.catch(() => undefined);
    await scheduler.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("closing a view scheduler aborts active work and does not schedule another refresh", async () => {
  const entered = deferred<AbortSignal>();
  let calls = 0;
  const errors: unknown[] = [];
  const scheduler = new ViewRefreshScheduler(
    {
      list: async () => ["model"],
      refresh: async (_id, signal) => {
        calls++;
        entered.resolve(signal);
        await new Promise<void>((resolve) =>
          signal.addEventListener("abort", () => resolve(), { once: true }),
        );
        signal.throwIfAborted();
      },
      report: (error) => {
        errors.push(error);
      },
    },
    { idleMs: 10, changeDelayMs: 1 },
  );
  try {
    scheduler.start();
    const signal = await withDeadline(entered.promise);
    scheduler.changed("model");
    await withDeadline(scheduler.close());
    assert.equal(signal.aborted, true);
    scheduler.changed("model");
    scheduler.start();
    assert.equal(calls, 1);
    assert.deepEqual(errors, []);
  } finally {
    await scheduler.close();
  }
});
