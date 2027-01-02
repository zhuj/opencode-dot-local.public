import assert from "node:assert/strict";
import test from "node:test";
import {
  type LayoutTaskContext,
  type LayoutTaskInput,
  type LayoutTaskProgress,
  startLayoutTask,
} from "../client/layout-task.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";
import type { LayoutProgress } from "../layout-progress.js";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function bounded<T>(pending: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Layout task did not reach its expected lifecycle boundary.")),
          3000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

const profile: Profile = {
  id: "task-test",
  version: "1",
  label: "Task test",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
  edgeTypes: [],
};
const snapshot: ModelSnapshot = {
  checksum: "base",
  document: {
    schemaVersion: 1,
    id: "model",
    name: "Model",
    revision: 4,
    profile: { id: profile.id, version: profile.version },
    entities: { a: { id: "a", type: "box", label: "A", properties: {} } },
    relationships: {},
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: { a: { id: "a", entityId: "a", x: 0, y: 0, width: 100, height: 60 } },
        edges: {},
      },
    },
  },
};
const input: LayoutTaskInput = { snapshot, profile, viewId: "main" };
const saved: ModelSnapshot = { document: { ...snapshot.document, revision: 5 }, checksum: "saved" };
const configuration: FiniteLayoutOptions = {
  algorithm: "grid",
  direction: "right",
  spacing: 72,
  nodeIds: ["a"],
};
const plan: LayoutPlan = {
  operations: [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "a",
      bounds: { x: 80, y: 40, width: 100, height: 60 },
    },
  ],
  nodeCount: 1,
  edgeCount: 0,
  warnings: ["One retained manual route."],
};

function fixture() {
  const prepare = deferred<LayoutTaskInput | undefined>(),
    planning = deferred<LayoutPlan>();
  const saving = deferred<ModelSnapshot | undefined>();
  const entered = { prepare: deferred<void>(), plan: deferred<void>(), submit: deferred<void>() };
  const progress: LayoutTaskProgress[] = [],
    errors: unknown[] = [];
  const completed: { plan: LayoutPlan; snapshot: ModelSnapshot }[] = [];
  const calls = { prepare: 0, plan: 0, submit: 0, stale: 0, finish: 0 };
  const state: {
    current: boolean;
    signal?: AbortSignal;
    planInput?: LayoutTaskInput;
    options?: FiniteLayoutOptions;
    onProgress?: (value: LayoutProgress) => void;
    submitCurrent?: () => boolean;
  } = { current: true };
  const context: LayoutTaskContext = {
    async prepare(signal) {
      calls.prepare++;
      state.signal = signal;
      entered.prepare.resolve();
      return prepare.promise;
    },
    isCurrent: () => state.current,
    async plan(value, options, controls) {
      calls.plan++;
      state.planInput = value;
      state.options = options;
      state.onProgress = controls.onProgress;
      assert.equal(controls.signal, state.signal);
      entered.plan.resolve();
      return planning.promise;
    },
    async submit(operations, value, isCurrent) {
      calls.submit++;
      state.submitCurrent = isCurrent;
      assert.deepEqual(operations, plan.operations);
      assert.equal(value, input);
      entered.submit.resolve();
      return saving.promise;
    },
    progress: (value) => {
      progress.push(structuredClone(value));
    },
    complete: (value, receipt) => {
      completed.push({ plan: value, snapshot: receipt });
    },
    stale: () => {
      calls.stale++;
    },
    report: (error) => {
      errors.push(error);
    },
    finish: () => {
      calls.finish++;
    },
  };
  return { context, prepare, planning, saving, entered, state, calls, progress, errors, completed };
}

async function beginPlanning(harness: ReturnType<typeof fixture>) {
  await bounded(harness.entered.prepare.promise);
  harness.prepare.resolve(input);
  await bounded(harness.entered.plan.promise);
}

async function beginSaving(harness: ReturnType<typeof fixture>) {
  await beginPlanning(harness);
  harness.planning.resolve(plan);
  await bounded(harness.entered.submit.promise);
}

test("Apply freezes options before asynchronous preparation and submits one guarded plan with progress through saving", async () => {
  const harness = fixture(),
    options = structuredClone(configuration);
  const original = structuredClone(options);
  const task = startLayoutTask(options, harness.context);
  options.spacing = 300;
  options.nodeIds!.push("later-selection");
  assert.equal(task.phase, "preparing");
  assert.equal(harness.calls.prepare, 0, "Apply can close the dialog before preparation runs.");
  await beginPlanning(harness);
  assert.equal(task.phase, "planning");
  assert.equal(harness.state.planInput, input);
  assert.deepEqual(harness.state.options, original);
  assert.deepEqual(harness.progress[0], { stage: "preparing", cancellable: true });
  harness.state.onProgress?.({ stage: "routing", completed: 2, total: 3 });
  assert.deepEqual(harness.progress.at(-1), {
    stage: "routing",
    completed: 2,
    total: 3,
    cancellable: true,
  });
  harness.planning.resolve(plan);
  await bounded(harness.entered.submit.promise);
  assert.equal(task.phase, "saving");
  assert.deepEqual(harness.progress.at(-1), { stage: "saving", cancellable: false });
  assert.equal(harness.state.submitCurrent?.(), true);
  assert.equal(harness.calls.submit, 1);
  assert.equal(harness.calls.finish, 0);
  harness.saving.resolve(saved);
  assert.equal(await bounded(task.done), saved);
  assert.deepEqual(harness.completed, [{ plan, snapshot: saved }]);
  assert.equal(harness.calls.finish, 1);
  assert.equal(task.phase, "finished");
  assert.equal(task.cancel(), false);
  assert.deepEqual(harness.errors, []);
});

test("a reviewed preview cannot apply a refreshed snapshot returned after asynchronous preparation", async () => {
  const harness = fixture();
  harness.context.expectedPreview = snapshot;
  const task = startLayoutTask(configuration, harness.context);
  await bounded(harness.entered.prepare.promise);
  // The refreshed document is current, but it was never reviewed in this dialog.
  harness.prepare.resolve({ ...input, snapshot: saved });
  assert.equal(await bounded(task.done), undefined);
  assert.deepEqual(harness.calls, { prepare: 1, plan: 0, submit: 0, stale: 1, finish: 1 });
  assert.deepEqual(harness.completed, []);
  assert.deepEqual(harness.errors, []);
});

test("a reviewed preview accepts its unchanged document after preparation", async () => {
  const harness = fixture();
  harness.context.expectedPreview = snapshot;
  const task = startLayoutTask(configuration, harness.context);
  await beginSaving(harness);
  harness.saving.resolve(saved);
  assert.equal(await bounded(task.done), saved);
  assert.equal(harness.calls.stale, 0);
  assert.equal(harness.calls.submit, 1);
  assert.deepEqual(harness.errors, []);
});

test("a layout without a required preview can still plan the current snapshot after preparation", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  await bounded(harness.entered.prepare.promise);
  harness.prepare.resolve({ ...input, snapshot: saved });
  await bounded(harness.entered.plan.promise);
  assert.equal(harness.state.planInput?.snapshot, saved);
  harness.planning.resolve({ ...plan, operations: [] });
  assert.equal(await bounded(task.done), saved);
  assert.equal(harness.calls.stale, 0);
  assert.equal(harness.calls.submit, 0);
});

test("cancelling before the first microtask starts no preparation or worker", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  assert.equal(task.cancel(), true);
  assert.equal(task.phase, "finished");
  assert.equal(harness.calls.finish, 1);
  assert.equal(task.cancel(), false);
  assert.equal(await bounded(task.done), undefined);
  assert.deepEqual(harness.calls, { prepare: 0, plan: 0, submit: 0, stale: 0, finish: 1 });
  assert.deepEqual(harness.progress, []);
});

test("cancelling during preparation removes UI immediately without waiting for preparation to settle", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  await bounded(harness.entered.prepare.promise);
  let done = false;
  void task.done.then(() => {
    done = true;
  });
  assert.equal(task.cancel(), true);
  assert.equal(harness.state.signal?.aborted, true);
  assert.equal(harness.calls.finish, 1);
  assert.equal(task.phase, "finished");
  assert.equal(done, false);
  harness.prepare.resolve(input);
  assert.equal(await bounded(task.done), undefined);
  assert.equal(harness.calls.plan, 0);
  assert.equal(harness.calls.submit, 0);
  assert.equal(harness.calls.finish, 1);
  assert.deepEqual(harness.completed, []);
  assert.deepEqual(harness.errors, []);
});

test("cancelling planning ignores both queued progress and a late successful plan", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  await beginPlanning(harness);
  assert.equal(task.cancel(), true);
  assert.equal(harness.calls.finish, 1);
  const stopped = structuredClone(harness.progress);
  harness.state.onProgress?.({ stage: "finalizing" });
  harness.planning.resolve(plan);
  assert.equal(await bounded(task.done), undefined);
  assert.deepEqual(harness.progress, stopped);
  assert.equal(harness.calls.submit, 0);
  assert.equal(harness.calls.finish, 1);
  assert.deepEqual(harness.completed, []);
  assert.deepEqual(harness.errors, []);
});

for (const phase of ["preparing", "planning"] as const) {
  test(`a changed model or view during ${phase} discards the job without submitting or retrying`, async () => {
    const harness = fixture(),
      task = startLayoutTask(configuration, harness.context);
    await bounded(harness.entered.prepare.promise);
    if (phase === "preparing") {
      harness.state.current = false;
      harness.prepare.resolve(input);
    } else {
      harness.prepare.resolve(input);
      await bounded(harness.entered.plan.promise);
      harness.state.current = false;
      const before = structuredClone(harness.progress);
      harness.state.onProgress?.({ stage: "routing", completed: 4, total: 4 });
      assert.deepEqual(harness.progress, before);
      harness.planning.resolve(plan);
    }
    assert.equal(await bounded(task.done), undefined);
    assert.equal(harness.calls.stale, 1);
    assert.equal(harness.calls.submit, 0);
    assert.equal(harness.calls.finish, 1);
    assert.deepEqual(harness.completed, []);
    assert.deepEqual(harness.errors, []);
  });
}

test("saving cannot be cancelled and retains its durable receipt after a navigation or own SSE update", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  await beginSaving(harness);
  harness.state.current = false;
  assert.equal(task.cancel(), false);
  assert.equal(harness.state.signal?.aborted, false);
  assert.equal(harness.calls.finish, 0);
  const progress = structuredClone(harness.progress);
  harness.state.onProgress?.({ stage: "finalizing" });
  assert.deepEqual(harness.progress, progress);
  harness.saving.resolve(saved);
  assert.equal(await bounded(task.done), saved);
  assert.deepEqual(harness.completed, [{ plan, snapshot: saved }]);
  assert.equal(harness.calls.stale, 0);
  assert.equal(harness.calls.finish, 1);
});

test("submit rechecks freshness after its own await and a declined stale write is never retried", async () => {
  const harness = fixture(),
    beforePost = deferred<void>();
  let writes = 0;
  harness.context.submit = async (_operations, _input, isCurrent) => {
    harness.calls.submit++;
    harness.entered.submit.resolve();
    await beforePost.promise;
    if (!isCurrent()) return undefined;
    writes++;
    return saved;
  };
  const task = startLayoutTask(configuration, harness.context);
  await beginSaving(harness);
  harness.state.current = false;
  beforePost.resolve();
  assert.equal(await bounded(task.done), undefined);
  assert.equal(writes, 0);
  assert.equal(harness.calls.submit, 1);
  assert.equal(harness.calls.plan, 1);
  assert.equal(harness.calls.stale, 1);
  assert.equal(harness.calls.finish, 1);
  assert.deepEqual(harness.completed, []);
});

test("an empty plan completes with its warnings and existing snapshot without any write", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  await beginPlanning(harness);
  const empty: LayoutPlan = { ...plan, operations: [], nodeCount: 0, edgeCount: 0 };
  harness.planning.resolve(empty);
  assert.equal(await bounded(task.done), snapshot);
  assert.deepEqual(harness.completed, [{ plan: empty, snapshot }]);
  assert.equal(harness.calls.submit, 0);
  assert.equal(harness.calls.finish, 1);
  assert(!harness.progress.some((value) => value.stage === "saving"));
});

for (const phase of ["preparing", "planning", "saving"] as const) {
  test(`a failure during ${phase} is reported once and cleans the task without retry`, async () => {
    const harness = fixture(),
      task = startLayoutTask(configuration, harness.context);
    const failure = new Error(`${phase} failed`);
    if (phase === "preparing") {
      await bounded(harness.entered.prepare.promise);
      harness.prepare.reject(failure);
    } else if (phase === "planning") {
      await beginPlanning(harness);
      harness.planning.reject(failure);
    } else {
      await beginSaving(harness);
      harness.saving.reject(failure);
    }
    assert.equal(await bounded(task.done), undefined);
    assert.deepEqual(harness.errors, [failure]);
    assert.equal(harness.calls.finish, 1);
    assert.equal(task.phase, "finished");
    assert.equal(harness.calls.stale, 0);
    assert.deepEqual(harness.completed, []);
    assert.equal(harness.calls.submit, phase === "saving" ? 1 : 0);
  });
}

test("an aborted worker and errors delivered after cancellation do not produce error toasts", async () => {
  for (const explicitlyCancelled of [false, true]) {
    const harness = fixture(),
      task = startLayoutTask(configuration, harness.context);
    await beginPlanning(harness);
    if (explicitlyCancelled) task.cancel();
    harness.planning.reject(
      explicitlyCancelled
        ? new Error("late worker failure")
        : Object.assign(new Error("worker cancelled"), { name: "AbortError" }),
    );
    assert.equal(await bounded(task.done), undefined);
    assert.deepEqual(harness.errors, []);
    assert.equal(harness.calls.finish, 1);
    assert.equal(harness.calls.submit, 0);
  }
});

test("preparation can decline a pending edit flush without starting a worker or saving", async () => {
  const harness = fixture(),
    task = startLayoutTask(configuration, harness.context);
  await bounded(harness.entered.prepare.promise);
  harness.prepare.resolve(undefined);
  assert.equal(await bounded(task.done), undefined);
  assert.deepEqual(harness.calls, { prepare: 1, plan: 0, submit: 0, stale: 0, finish: 1 });
  assert.deepEqual(harness.completed, []);
  assert.deepEqual(harness.errors, []);
});
