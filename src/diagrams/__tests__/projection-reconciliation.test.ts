import { afterEach, expect, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import type { FileChange, WatchCallbacks, WatchSource } from "../../lib/vault/watcher.ts";
import {
  ProjectionReconciliation,
  type ProjectionReconciliationHooks,
  type ProjectionReconciliationReport,
  type ProjectionReconciliationWarning,
  type PublishedProjectionSources,
} from "../dot-local/projection-reconciliation.js";

const owned: ProjectionReconciliation[] = [];
afterEach(async () => {
  await Promise.all(owned.splice(0).map((lifecycle) => lifecycle.shutdown()));
});

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function eventually(condition: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 1500;
  while (!(await condition())) {
    if (Date.now() >= deadline) throw new Error("The reconciliation assertion did not settle.");
    await delay(5);
  }
}

class TestWatcher implements WatchSource {
  callbacks?: WatchCallbacks;
  started = 0;
  closed = 0;
  async start(callbacks: WatchCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.started++;
  }
  async close(): Promise<void> {
    this.closed++;
    this.callbacks = undefined;
  }
  emit(path: string, event: FileChange["event"] = "change"): void {
    this.callbacks?.onChange({ path, event });
  }
}

function fixture(
  count = 6,
  options: { batchSize?: number; maxPasses?: number; interval?: number } = {},
) {
  const files = new Map(
    Array.from({ length: count }, (_, i) => [`native:objects/${i}.md`, `bytes-${i}`]),
  );
  let published: PublishedProjectionSources | undefined;
  const watcher = new TestWatcher();
  const warnings: ProjectionReconciliationWarning[] = [];
  const changes: ProjectionReconciliationReport[] = [];
  const read: string[] = [];
  let refreshes = 0;
  let active = 0;
  let maxActive = 0;
  let scheduled = 0;
  let tail: Promise<unknown> = Promise.resolve();
  const order: string[] = [];
  const hooks: {
    -readonly [Key in keyof ProjectionReconciliationHooks]: ProjectionReconciliationHooks[Key];
  } = {
    schedule: <T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> => {
      const number = ++scheduled;
      const queued = tail.then(async () => {
        signal.throwIfAborted();
        active++;
        maxActive = Math.max(maxActive, active);
        order.push(`background-${number}`);
        try {
          return await work();
        } finally {
          active--;
        }
      });
      tail = queued.catch(() => undefined);
      return queued;
    },
    inventory: async () => ({ keys: [...files.keys()], complete: true }),
    fingerprint: async (key) => {
      read.push(key);
      return files.get(key) ?? null;
    },
    published: () => published,
    refresh: async () => {
      refreshes++;
      const fingerprints = new Map(files);
      const changed =
        !published ||
        fingerprints.size !== published.fingerprints.size ||
        [...fingerprints].some(([key, value]) => value !== published!.fingerprints.get(key));
      published = { generation: (published?.generation ?? 0) + Number(changed), fingerprints };
      return { changed, generation: published.generation };
    },
  };
  const lifecycle = new ProjectionReconciliation(hooks, {
    watcher,
    debounceMs: 5,
    rescanIntervalMs: options.interval ?? 0,
    batchSize: options.batchSize ?? 3,
    maxPasses: options.maxPasses ?? 4,
    random: () => 0.4,
    onError: (warning) => {
      warnings.push(warning);
    },
    onChange: (report) => {
      changes.push(report);
    },
  });
  owned.push(lifecycle);
  return {
    lifecycle,
    hooks,
    files,
    watcher,
    warnings,
    changes,
    read,
    order,
    get published() {
      return published;
    },
    set published(value: PublishedProjectionSources | undefined) {
      published = value;
    },
    get refreshes() {
      return refreshes;
    },
    get maxActive() {
      return maxActive;
    },
    get active() {
      return active;
    },
    foreground(work: () => void): Promise<void> {
      const queued = tail.then(() => {
        order.push("foreground");
        work();
      });
      tail = queued;
      return queued;
    },
  };
}

test("startup watches before reconciling stale durable state and does not expose an unfinished refresh", async () => {
  const f = fixture(2);
  f.published = { generation: 8, fingerprints: new Map([["native:objects/0.md", "old-bytes"]]) };
  const original = f.hooks.refresh;
  const entered = deferred(),
    release = deferred();
  f.hooks.refresh = async (signal) => {
    expect(f.watcher.started).toBe(1);
    entered.resolve();
    await release.promise;
    return original(signal);
  };
  let ready = false;
  const starting = f.lifecycle.start().then((report) => {
    ready = true;
    return report;
  });
  await entered.promise;
  expect(ready).toBe(false);
  expect(f.published.generation).toBe(8);
  release.resolve();
  const report = await starting;
  expect(report.changed).toBe(true);
  expect(f.published.generation).toBe(9);
  expect(f.published.fingerprints).toEqual(f.files);
  expect(f.read).toHaveLength(0);
});

test("coalesced own add/change/unlink notifications compare the newest durable generation and do no work", async () => {
  const f = fixture(1);
  await f.lifecycle.start();
  f.changes.length = 0;
  const key = "native:objects/0.md";
  f.files.set(key, "the editor already saved this");
  f.published = { generation: 12, fingerprints: new Map(f.files) };
  for (let i = 0; i < 20; i++) {
    f.watcher.emit(key, "unlink");
    f.watcher.emit(key, "add");
    f.watcher.emit(key);
  }
  const report = await f.lifecycle.check();
  expect(report.changed).toBe(false);
  expect(report.generation).toBe(12);
  expect(f.refreshes).toBe(1);
  expect(f.read).toEqual([key]);
  expect(f.changes).toEqual([]);
  expect(f.lifecycle.dirty).toBe(false);
  expect(f.warnings).toEqual([]);
});

test("startup and later integrity checks repair a corrupt durable manifest from authoritative files", async () => {
  const f = fixture(1);
  const published = f.hooks.published;
  f.hooks.published = () => {
    throw Object.assign(new Error("private malformed cache contents"), {
      code: "structured_index_projection",
    });
  };
  await f.lifecycle.start();
  expect(f.refreshes).toBe(1);
  expect(f.warnings).toEqual([]);
  const result = await f.lifecycle.check();
  expect(f.refreshes).toBe(2);
  expect(result.changed).toBe(false);
  expect(f.warnings).toEqual([expect.objectContaining({ code: "structured_index_projection" })]);
  expect(JSON.stringify(f.warnings)).not.toContain("private");
  f.hooks.published = published;
  expect(f.published!.fingerprints).toEqual(f.files);
});

test("quiet periodic sweeps hash bounded random batches without replacement and catch missed byte edits", async () => {
  const f = fixture(10, { batchSize: 3 });
  await f.lifecycle.start();
  f.changes.length = 0;
  for (let i = 0; i < 4; i++) {
    const before = f.read.length;
    await f.lifecycle.check();
    expect(f.read.length - before).toBeLessThanOrEqual(3);
  }
  expect(new Set(f.read).size).toBe(10);
  expect(f.read).toHaveLength(10);
  expect(f.read).not.toEqual([...f.files.keys()]);
  expect(f.refreshes).toBe(1);
  f.files.set("native:objects/9.md", "unnotified same-size edit");
  for (let i = 0; i < 4; i++) await f.lifecycle.check();
  expect(f.refreshes).toBe(2);
  expect(f.published!.fingerprints).toEqual(f.files);
  expect(f.changes).toHaveLength(1);
});

test("missed additions, deletions and both sides of a rename repair the durable manifest", async () => {
  const f = fixture(2);
  await f.lifecycle.start();
  f.files.set("native:objects/new.md", "new");
  expect((await f.lifecycle.check()).changed).toBe(true);
  f.files.delete("native:objects/0.md");
  expect((await f.lifecycle.check()).changed).toBe(true);
  const value = f.files.get("native:objects/1.md")!;
  f.files.delete("native:objects/1.md");
  f.files.set("native:objects/renamed.md", value);
  expect((await f.lifecycle.check()).changed).toBe(true);
  expect(f.published!.fingerprints).toEqual(f.files);
  expect(f.refreshes).toBe(4);
  expect(f.read).toHaveLength(0);
});

test("notifications arriving during an active refresh are not lost", async () => {
  const f = fixture(1);
  await f.lifecycle.start();
  f.changes.length = 0;
  const key = "native:objects/0.md";
  const entered = deferred(),
    release = deferred();
  const original = f.hooks.refresh;
  let gated = true;
  f.hooks.refresh = async (signal) => {
    const result = await original(signal);
    if (gated) {
      gated = false;
      entered.resolve();
      await release.promise;
    }
    return result;
  };
  f.files.set(key, "first edit");
  f.watcher.emit(key);
  const checking = f.lifecycle.check();
  await entered.promise;
  f.files.set(key, "second edit after the source was observed");
  f.watcher.emit(key);
  release.resolve();
  const result = await checking;
  expect(f.published!.fingerprints.get(key)).toBe(f.files.get(key));
  expect(f.refreshes).toBe(3);
  expect(f.changes).toHaveLength(2);
  expect(result.invalidationGeneration).toBe(f.lifecycle.invalidationGeneration);
  expect(f.lifecycle.dirty).toBe(false);
  expect(f.maxActive).toBe(1);
});

for (const method of ["resync", "check"] as const)
  test(`an explicit ${method} arriving during the final bounded pass waits for its own verification`, async () => {
    const f = fixture(1, { maxPasses: 1 });
    await f.lifecycle.start();
    const key = "native:objects/0.md";
    const firstEntered = deferred(),
      firstRelease = deferred();
    const nextEntered = deferred(),
      nextRelease = deferred();
    const original = f.hooks.refresh;
    let calls = 0;
    f.hooks.refresh = async (signal) => {
      const result = await original(signal);
      if (++calls === 1) {
        firstEntered.resolve();
        await firstRelease.promise;
      } else {
        nextEntered.resolve();
        await nextRelease.promise;
      }
      expect(signal.aborted).toBe(false);
      return result;
    };
    f.files.set(key, "observed before the late request");
    const first = f.lifecycle.resync();
    await firstEntered.promise;
    f.files.set(key, "changed after the active observation");
    let settled = false;
    const next = f.lifecycle[method]().then((report) => {
      settled = true;
      return report;
    });
    const requested = f.lifecycle.invalidationGeneration;
    try {
      firstRelease.resolve();
      expect((await first).invalidationGeneration).toBeLessThan(requested);
      await nextEntered.promise;
      expect(settled).toBe(false);
      nextRelease.resolve();
      const verified = await next;
      expect(verified.invalidationGeneration).toBeGreaterThanOrEqual(requested);
      expect(f.published!.fingerprints).toEqual(f.files);
      expect(f.refreshes).toBe(3);
      expect(f.maxActive).toBe(1);
      expect(f.lifecycle.dirty).toBe(false);
      expect(f.warnings).toEqual([]);
    } finally {
      firstRelease.resolve();
      nextRelease.resolve();
      await Promise.allSettled([first, next]);
    }
  });

test("a queued background check reads hashes published by a foreground write before admission", async () => {
  const f = fixture(1);
  await f.lifecycle.start();
  const block = deferred(),
    entered = deferred();
  const sourceSchedule = f.hooks.schedule;
  f.hooks.schedule = async (work, signal) => {
    entered.resolve();
    await block.promise;
    return sourceSchedule(work, signal);
  };
  const key = "native:objects/0.md";
  f.watcher.emit(key);
  const pending = f.lifecycle.check();
  await entered.promise;
  f.files.set(key, "saved while the verification waited");
  f.published = { generation: 99, fingerprints: new Map(f.files) };
  block.resolve();
  expect((await pending).generation).toBe(99);
  expect(f.refreshes).toBe(1);
});

test("large watcher bursts remain bounded and yield the repository queue to waiting writes", async () => {
  const f = fixture(10, { batchSize: 3 });
  await f.lifecycle.start();
  const original = f.hooks.fingerprint;
  let queuedWrite: Promise<void> | undefined;
  f.hooks.fingerprint = async (key, signal) => {
    queuedWrite ??= f.foreground(() => undefined);
    return original(key, signal);
  };
  for (const key of f.files.keys()) f.watcher.emit(key);
  await f.lifecycle.check();
  await queuedWrite;
  expect(new Set(f.read).size).toBe(10);
  expect(f.read.length).toBeLessThanOrEqual(12);
  expect(f.order.slice(1, 4)).toEqual(["background-2", "foreground", "background-3"]);
  expect(f.maxActive).toBe(1);
  expect(f.lifecycle.dirty).toBe(false);
  expect(f.refreshes).toBe(1);
});

test("incomplete inventory requests authoritative recovery instead of deleting unobserved rows", async () => {
  const f = fixture(3);
  await f.lifecycle.start();
  f.changes.length = 0;
  f.hooks.inventory = async () => ({
    keys: ["native:objects/0.md"],
    complete: false,
    issueCodes: ["EACCES"],
  });
  const result = await f.lifecycle.check();
  expect(result.changed).toBe(false);
  expect(f.published!.fingerprints.size).toBe(3);
  expect(f.refreshes).toBe(2);
  expect(f.changes).toEqual([]);
  expect(f.warnings).toEqual([expect.objectContaining({ code: "EACCES", phase: "reconcile" })]);
});

test("failed checks retain invalidations for retry and emit safe observable diagnostics", async () => {
  const f = fixture(1);
  await f.lifecycle.start();
  const key = "native:objects/0.md";
  f.files.set(key, "changed");
  const original = f.hooks.fingerprint;
  f.hooks.fingerprint = async () => {
    throw Object.assign(new Error("private file contents and path"), { code: "EIO" });
  };
  f.watcher.emit(key);
  await expect(f.lifecycle.check()).rejects.toThrow("private file contents");
  expect(f.lifecycle.dirty).toBe(true);
  expect(f.warnings).toEqual([expect.objectContaining({ code: "EIO", phase: "reconcile" })]);
  expect(JSON.stringify(f.warnings)).not.toContain("private");
  f.hooks.fingerprint = original;
  await f.lifecycle.check();
  expect(f.published!.fingerprints.get(key)).toBe("changed");
  expect(f.lifecycle.dirty).toBe(false);
});

test("cancelling one waiter does not cancel shared source verification", async () => {
  const f = fixture(1);
  await f.lifecycle.start();
  const original = f.hooks.refresh;
  const entered = deferred(),
    release = deferred();
  f.hooks.refresh = async (signal) => {
    entered.resolve();
    await release.promise;
    expect(signal.aborted).toBe(false);
    return original(signal);
  };
  const abort = new AbortController();
  const cancelled = f.lifecycle.resync(abort.signal);
  const shared = f.lifecycle.check();
  await entered.promise;
  abort.abort(new Error("caller left"));
  await expect(cancelled).rejects.toThrow("caller left");
  release.resolve();
  expect((await shared).generation).toBe(1);
  expect(f.warnings).toEqual([]);
});

test("shutdown aborts active work, drains it, closes the watcher, and cancels later timer work", async () => {
  const f = fixture(1, { interval: 5 });
  await f.lifecycle.start();
  f.changes.length = 0;
  const entered = deferred();
  let finished = false;
  f.hooks.fingerprint = async (_key, signal) => {
    entered.resolve();
    try {
      await new Promise((_, reject) => {
        if (signal.aborted) reject(signal.reason);
        else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
      return "unreachable";
    } finally {
      finished = true;
    }
  };
  await entered.promise;
  await f.lifecycle.shutdown();
  expect(finished).toBe(true);
  expect(f.active).toBe(0);
  expect(f.watcher.closed).toBe(1);
  const after = f.order.length;
  f.watcher.emit("native:objects/0.md");
  f.lifecycle.requestResync();
  await delay(20);
  expect(f.order).toHaveLength(after);
  expect(f.changes).toEqual([]);
  expect(f.warnings).toEqual([]);
  await expect(f.lifecycle.resync()).rejects.toThrow("closing or closed");
});

test("startup failure closes its watcher and never presents a stale database as ready", async () => {
  const f = fixture(1);
  f.hooks.refresh = async () => {
    throw Object.assign(new Error("private startup details"), { code: "SOURCE_RECOVERY_REQUIRED" });
  };
  await expect(f.lifecycle.start()).rejects.toThrow("private startup");
  expect(f.watcher.closed).toBe(1);
  expect(f.published).toBeUndefined();
  expect(f.warnings.every((warning) => warning.code === "SOURCE_RECOVERY_REQUIRED")).toBe(true);
  expect(JSON.stringify(f.warnings)).not.toContain("private");
  await expect(f.lifecycle.check()).rejects.toThrow("closing or closed");
});

test("unavailable filesystem notifications do not block verified startup or periodic recovery", async () => {
  const f = fixture(1, { interval: 10 });
  f.watcher.start = async (callbacks) => {
    f.watcher.started++;
    f.watcher.callbacks = callbacks;
    throw Object.assign(new Error("private failed watch path"), { code: "ENOSPC" });
  };
  const result = await f.lifecycle.start();
  expect(result.changed).toBe(true);
  expect(f.published!.fingerprints).toEqual(f.files);
  expect(f.watcher.started).toBe(1);
  expect(f.watcher.closed).toBe(1);
  expect(f.lifecycle.watching).toBe(false);
  expect(f.warnings).toEqual([expect.objectContaining({ code: "ENOSPC", phase: "watch" })]);
  expect(JSON.stringify(f.warnings)).not.toContain("private");
  f.files.set("native:objects/0.md", "edit without a working watcher");
  await eventually(
    () =>
      f.published!.fingerprints.get("native:objects/0.md") === f.files.get("native:objects/0.md"),
  );
  expect(f.refreshes).toBe(2);
  await f.lifecycle.shutdown();
  expect(f.watcher.started).toBe(1);
  expect(f.watcher.closed).toBe(1);
});

test("failed startup may serve a host-validated prior projection while retaining invalidations and retrying", async () => {
  const f = fixture(1);
  f.published = { generation: 7, fingerprints: new Map(f.files) };
  const original = f.hooks.refresh;
  let attempts = 0;
  f.hooks.refresh = async (signal) => {
    if (++attempts === 1)
      throw Object.assign(new Error("private startup read failure"), { code: "EIO" });
    return original(signal);
  };
  f.hooks.startupFallback = () => ({
    generation: f.published!.generation,
    inventorySize: f.published!.fingerprints.size,
  });
  const result = await f.lifecycle.start();
  expect(result).toEqual(
    expect.objectContaining({ changed: false, generation: 7, inventorySize: 1 }),
  );
  expect(f.lifecycle.dirty).toBe(true);
  expect(f.watcher.closed).toBe(0);
  expect(f.changes).toEqual([]);
  expect(f.warnings.some((warning) => warning.phase === "startup" && warning.code === "EIO")).toBe(
    true,
  );
  expect(JSON.stringify(f.warnings)).not.toContain("private");
  await delay(20);
  expect(attempts).toBe(1);
  f.files.set("native:objects/0.md", "changed while pending");
  f.watcher.emit("native:objects/0.md");
  await eventually(() => !f.lifecycle.dirty && !f.lifecycle.syncing);
  expect(attempts).toBe(2);
  expect(f.published!.fingerprints).toEqual(f.files);
  expect(f.changes).toHaveLength(1);
});

test("a durable hash manifest without a validated read projection cannot enable the startup fallback", async () => {
  const f = fixture(1);
  f.published = { generation: 7, fingerprints: new Map(f.files) };
  f.hooks.refresh = async () => {
    throw new Error("source unavailable");
  };
  f.hooks.startupFallback = () => undefined;
  await expect(f.lifecycle.start()).rejects.toThrow("source unavailable");
  expect(f.watcher.closed).toBe(1);
});

test("an explicit consistency barrier does not treat a last-valid startup fallback as completed verification", async () => {
  const f = fixture(1);
  f.published = { generation: 7, fingerprints: new Map(f.files) };
  f.hooks.refresh = async () => {
    throw Object.assign(new Error("source temporarily unavailable"), { code: "EIO" });
  };
  f.hooks.startupFallback = () => ({ generation: 7, inventorySize: 1 });
  await expect(f.lifecycle.resync()).rejects.toThrow("source temporarily unavailable");
  expect(f.published.generation).toBe(7);
  expect(f.lifecycle.dirty).toBe(true);
  expect(f.watcher.closed).toBe(0);
});

for (const leading of ["database", "filesystem"] as const)
  test(`${leading}-leading dual-write failure is repaired toward authoritative filesystem bytes`, async () => {
    const f = fixture(1);
    await f.lifecycle.start();
    f.changes.length = 0;
    const key = "native:objects/0.md";
    if (leading === "database") {
      f.published = {
        generation: 2,
        fingerprints: new Map([[key, "DB write succeeded but FS write failed"]]),
      };
      // No filesystem notification is available after a failed source write.
      f.lifecycle.requestResync();
    } else {
      f.files.set(key, "FS write succeeded but DB write failed");
      f.watcher.emit(key);
    }
    await f.lifecycle.check();
    expect(f.published!.fingerprints).toEqual(f.files);
    expect(f.refreshes).toBe(2);
    expect(f.changes).toHaveLength(1);
    expect(f.lifecycle.dirty).toBe(false);
  });

test("an interrupted pending-source-write marker forces verification even when current bytes match", async () => {
  const f = fixture(1);
  await f.lifecycle.start();
  f.changes.length = 0;
  f.published = { ...f.published!, pendingSourceWrite: true };
  const result = await f.lifecycle.check();
  expect(result.changed).toBe(false);
  expect(f.refreshes).toBe(2);
  expect(f.published!.pendingSourceWrite).toBeUndefined();
  expect(f.read).toHaveLength(0);
  expect(f.changes).toEqual([]);
});

test("a long event burst cannot starve the periodic integrity sweep", async () => {
  const f = fixture(8, { batchSize: 2, maxPasses: 1 });
  await f.lifecycle.start();
  f.files.set("native:objects/7.md", "unnotified edit");
  for (let i = 0; i < 12 && f.refreshes === 1; i++) {
    f.watcher.emit("native:objects/0.md");
    await f.lifecycle.check();
  }
  expect(f.refreshes).toBe(2);
  expect(f.published!.fingerprints).toEqual(f.files);
  await eventually(() => !f.lifecycle.syncing);
});
