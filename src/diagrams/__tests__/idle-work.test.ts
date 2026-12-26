import assert from "node:assert/strict";
import test from "node:test";
import {
  createIdleWorkQueue,
  type IdleWorkClock,
  type IdleWorkDeadline,
} from "../client/idle-work.js";

class Clock implements IdleWorkClock {
  time = 0;
  serial = 0;
  callbacks = new Map<number, { at: number; run: () => void }>();
  now() {
    return this.time;
  }
  timer(run: () => void, delay: number) {
    const id = ++this.serial;
    this.callbacks.set(id, { at: this.time + delay, run });
    return id;
  }
  clearTimer(id: number) {
    this.callbacks.delete(id);
  }
  idle(run: (deadline: IdleWorkDeadline) => void) {
    return this.timer(() => {
      const start = this.time;
      run({ timeRemaining: () => Math.max(0, 6 - (this.time - start)) });
    }, 1);
  }
  cancelIdle(id: number) {
    this.clearTimer(id);
  }
  async advance(amount: number) {
    const end = this.time + amount;
    for (;;) {
      const next = [...this.callbacks]
        .filter(([, task]) => task.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      this.callbacks.delete(next[0]);
      this.time = Math.max(this.time, next[1].at);
      next[1].run();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    }
    this.time = Math.max(this.time, end);
    for (let i = 0; i < 6; i++) await Promise.resolve();
  }
}

/** Native callbacks are deliberately withheld: headless modal pages can stop
 * producing idle frames even though their ordinary timers still run. */
class BrowserClock extends Clock {
  native = new Map<number, (deadline: IdleWorkDeadline) => void>();
  requestIdleCallback(callback: (deadline: IdleWorkDeadline) => void) {
    const id = ++this.serial;
    this.native.set(id, callback);
    return id;
  }
  cancelIdleCallback(id: number) {
    this.native.delete(id);
  }
  fireIdle(budget = 50) {
    const next = this.native.entries().next().value;
    assert.ok(next, "A native idle callback must be pending.");
    this.native.delete(next[0]);
    next[1]({ timeRemaining: () => budget });
  }
  install() {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const previousPerformance = Object.getOwnPropertyDescriptor(globalThis, "performance");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        setTimeout: (callback: () => void, delay: number) => this.timer(callback, delay),
        clearTimeout: (id: number) => this.clearTimer(id),
        requestIdleCallback: (callback: (deadline: IdleWorkDeadline) => void) =>
          this.requestIdleCallback(callback),
        cancelIdleCallback: (id: number) => this.cancelIdleCallback(id),
      },
    });
    Object.defineProperty(globalThis, "performance", {
      configurable: true,
      value: { now: () => this.now() },
    });
    return () => {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
      if (previousPerformance)
        Object.defineProperty(globalThis, "performance", previousPerformance);
      else Reflect.deleteProperty(globalThis, "performance");
    };
  }
}

test("browser idle fallback starts and resumes quiet work when native idle callbacks never arrive", async () => {
  // A larger queue budget makes this assertion exercise the browser's 6 ms
  // deadline independently of the queue's own elapsed-time check.
  const clock = new BrowserClock(),
    restore = clock.install(),
    queue = createIdleWorkQueue({ sliceMs: 100 });
  const seen: string[] = [];
  try {
    queue.schedule("refresh", async (task) => {
      seen.push("start");
      clock.time += 7;
      await task.checkpoint();
      if (task.isCurrent()) seen.push("finish");
    });
    await clock.advance(200);
    assert.equal(clock.native.size, 1);
    assert.deepEqual(seen, []);
    await clock.advance(249);
    assert.deepEqual(seen, []);
    await clock.advance(1);
    assert.deepEqual(seen, ["start"]);
    await clock.advance(249);
    assert.deepEqual(seen, ["start"]);
    await clock.advance(1);
    assert.deepEqual(seen, ["start", "finish"]);
    assert.equal(clock.native.size, 0);
    assert.equal(clock.callbacks.size, 0);
  } finally {
    queue.dispose();
    restore();
  }
});

test("native idle wins the race once while an exhausted native deadline leaves the fallback armed", async () => {
  const clock = new BrowserClock(),
    restore = clock.install(),
    queue = createIdleWorkQueue();
  const seen: string[] = [];
  try {
    queue.schedule("first", () => {
      seen.push("native");
    });
    await clock.advance(200);
    const late = clock.native.values().next().value!;
    clock.fireIdle();
    await clock.advance(0);
    assert.deepEqual(seen, ["native"]);
    assert.equal(clock.callbacks.size, 0);
    late({ timeRemaining: () => 50 });
    await clock.advance(300);
    assert.deepEqual(seen, ["native"]);
    queue.schedule("second", () => {
      seen.push("fallback");
    });
    await clock.advance(200);
    clock.fireIdle(0);
    await clock.advance(249);
    assert.deepEqual(seen, ["native"]);
    await clock.advance(1);
    assert.deepEqual(seen, ["native", "fallback"]);
    assert.equal(clock.native.size, 0);
    assert.equal(clock.callbacks.size, 0);
  } finally {
    queue.dispose();
    restore();
  }
});

test("browser fallback is cancelled by input and replacement and never bypasses a renewed quiet interval", async () => {
  const clock = new BrowserClock(),
    restore = clock.install(),
    queue = createIdleWorkQueue();
  const seen: string[] = [];
  try {
    queue.schedule("refresh", () => {
      seen.push("old");
    });
    await clock.advance(400);
    const late = clock.native.values().next().value!;
    queue.activity();
    queue.schedule("refresh", () => {
      seen.push("latest");
    });
    assert.equal(clock.native.size, 0);
    late({ timeRemaining: () => 50 });
    for (let i = 0; i < 10; i++) {
      await clock.advance(100);
      queue.activity();
    }
    assert.deepEqual(seen, []);
    await clock.advance(199);
    assert.deepEqual(seen, []);
    await clock.advance(1);
    assert.equal(clock.native.size, 1);
    await clock.advance(249);
    assert.deepEqual(seen, []);
    await clock.advance(1);
    assert.deepEqual(seen, ["latest"]);
  } finally {
    queue.dispose();
    restore();
  }
});

test("scope disposal cancels native and timer checkpoint contenders without blocking another scope", async () => {
  const clock = new BrowserClock(),
    restore = clock.install(),
    queue = createIdleWorkQueue();
  const abandoned = queue.scope("view"),
    current = queue.scope("view"),
    seen: string[] = [];
  let signal: AbortSignal | undefined;
  try {
    abandoned.schedule("decoration", async (task) => {
      signal = task.signal;
      seen.push("start");
      clock.time += 7;
      await task.checkpoint();
      if (task.isCurrent()) seen.push("abandoned");
    });
    await clock.advance(450);
    const late = clock.native.values().next().value!;
    abandoned.dispose();
    await clock.advance(0);
    assert.equal(signal?.aborted, true);
    assert.equal(clock.native.size, 0);
    assert.equal(clock.callbacks.size, 0);
    late({ timeRemaining: () => 50 });
    current.schedule("refresh", () => {
      seen.push("current");
    });
    await clock.advance(450);
    assert.deepEqual(seen, ["start", "current"]);
    current.schedule("pending", () => {
      seen.push("disposed");
    });
    await clock.advance(200);
    queue.dispose();
    assert.equal(clock.native.size, 0);
    assert.equal(clock.callbacks.size, 0);
    await clock.advance(500);
    assert.deepEqual(seen, ["start", "current"]);
  } finally {
    queue.dispose();
    restore();
  }
});

test("browsers without native idle callbacks retain short cancellable timer slices after quiet", async () => {
  const clock = new BrowserClock(),
    restore = clock.install(),
    queue = createIdleWorkQueue();
  Reflect.deleteProperty(window, "requestIdleCallback");
  Reflect.deleteProperty(window, "cancelIdleCallback");
  let runs = 0;
  try {
    queue.schedule("refresh", () => {
      runs++;
    });
    await clock.advance(215);
    assert.equal(runs, 0);
    await clock.advance(1);
    assert.equal(runs, 1);
    queue.schedule("cancelled", () => {
      runs++;
    });
    await clock.advance(200);
    queue.cancel("cancelled");
    await clock.advance(20);
    assert.equal(runs, 1);
    assert.equal(clock.native.size, 0);
    assert.equal(clock.callbacks.size, 0);
  } finally {
    queue.dispose();
    restore();
  }
});

test("idle maintenance coalesces keyed requests and waits for a complete quiet interval", async () => {
  const clock = new Clock(),
    queue = createIdleWorkQueue({ clock });
  const seen: string[] = [];
  queue.schedule("palette", () => {
    seen.push("old");
  });
  await clock.advance(100);
  queue.schedule("palette", () => {
    seen.push("latest");
  });
  await clock.advance(100);
  queue.activity();
  await clock.advance(199);
  assert.deepEqual(seen, []);
  await clock.advance(2);
  assert.deepEqual(seen, ["latest"]);
  queue.dispose();
});

test("input cancels an in-flight read and restarts only the latest job after inactivity", async () => {
  const clock = new Clock(),
    queue = createIdleWorkQueue({ clock });
  const completions: (() => void)[] = [],
    signals: AbortSignal[] = [],
    published: number[] = [];
  let starts = 0;
  queue.schedule("snapshot", async (task) => {
    const version = ++starts;
    signals.push(task.signal);
    await new Promise<void>((resolve) => completions.push(resolve));
    if (task.isCurrent()) published.push(version);
  });
  await clock.advance(201);
  assert.equal(starts, 1);
  queue.activity();
  assert.equal(signals[0].aborted, true);
  completions[0]();
  await clock.advance(199);
  assert.deepEqual(published, []);
  await clock.advance(2);
  assert.equal(starts, 2);
  completions[1]();
  await clock.advance(1);
  assert.deepEqual(published, [2]);
  queue.dispose();
});

test("chunk checkpoints yield and a superseded partial result cannot publish", async () => {
  const clock = new Clock(),
    queue = createIdleWorkQueue({ clock, quietMs: 20, sliceMs: 4 });
  const chunks: string[] = [],
    published: string[] = [];
  queue.schedule("links", async (task) => {
    chunks.push("old first");
    clock.time += 5;
    await task.checkpoint();
    chunks.push("old second");
    if (task.isCurrent()) published.push("old");
  });
  await clock.advance(21);
  assert.deepEqual(chunks, ["old first"]);
  queue.schedule("links", (task) => {
    if (task.isCurrent()) published.push("latest");
  });
  await clock.advance(21);
  assert.deepEqual(chunks, ["old first"]);
  assert.deepEqual(published, ["latest"]);
  queue.dispose();
});

test("disposing a view cancels its pending/active jobs without cancelling another scope", async () => {
  const clock = new Clock(),
    queue = createIdleWorkQueue({ clock, quietMs: 10 });
  const old = queue.scope("view"),
    current = queue.scope("view"),
    seen: string[] = [];
  old.schedule("links", () => {
    seen.push("old");
  });
  current.schedule("links", () => {
    seen.push("current");
  });
  old.dispose();
  old.schedule("links", () => {
    seen.push("closed");
  });
  await clock.advance(20);
  assert.deepEqual(seen, ["current"]);
  current.dispose();
  queue.dispose();
  assert.equal(clock.callbacks.size, 0);
});

test("continuous activity never forces optional jobs into an interaction", async () => {
  const clock = new Clock(),
    queue = createIdleWorkQueue({ clock, quietMs: 20 });
  let executions = 0;
  queue.schedule("maintenance", () => {
    executions++;
  });
  for (let i = 0; i < 100; i++) {
    await clock.advance(10);
    queue.activity();
  }
  assert.equal(executions, 0);
  await clock.advance(21);
  assert.equal(executions, 1);
  queue.dispose();
});

test("clear cancels queued work and failed optional work does not block later jobs", async () => {
  const clock = new Clock(),
    failures: unknown[] = [],
    seen: string[] = [];
  const queue = createIdleWorkQueue({
    clock,
    quietMs: 10,
    onError: (error) => failures.push(error),
  });
  queue.schedule("old", () => {
    seen.push("old");
  });
  queue.clear();
  queue.schedule("broken", () => {
    throw new Error("optional failure");
  });
  queue.schedule("next", () => {
    seen.push("next");
  });
  await clock.advance(20);
  assert.deepEqual(seen, ["next"]);
  assert.equal(failures.length, 1);
  queue.dispose();
});
