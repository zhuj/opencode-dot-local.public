import assert from "node:assert/strict";
import test from "node:test";
import {
  createLayoutRunner,
  createSchematicLayoutRunner,
  type SchematicLayoutRequest,
  type SchematicLayoutResponse,
  type SchematicWorkerPort,
} from "../client/schematic-layout-runner.js";
import type { ModelDocument, Profile } from "../contracts.js";
import type { LayoutOptions, LayoutPlan } from "../layout.js";
import type { SchematicLayoutOptions } from "../schematic-layout.js";

interface Progress {
  stage: "preparing" | "arranging" | "routing" | "improving" | "verifying" | "finalizing";
  completed?: number;
  total?: number;
}

// Diagram declarations have src/ as rootDir, so this cannot import test/helpers.
async function withDeadline<T>(pending: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("Layout runner did not settle.")), 3000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

class FakeWorker implements SchematicWorkerPort {
  readonly requests: SchematicLayoutRequest[] = [];
  onmessage: SchematicWorkerPort["onmessage"] = null;
  onerror: SchematicWorkerPort["onerror"] = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = 0;
  postFailure?: Error;

  postMessage(message: SchematicLayoutRequest): void {
    if (this.postFailure) throw this.postFailure;
    this.requests.push(structuredClone(message));
  }
  terminate(): void {
    this.terminated++;
  }
  message(data: SchematicLayoutResponse): void {
    this.onmessage?.({ data } as MessageEvent<SchematicLayoutResponse>);
  }
}

const profile: Profile = {
  id: "layout-test",
  version: "1",
  label: "Layout test",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
  edgeTypes: [],
};
const document: ModelDocument = {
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
};
const configuration: LayoutOptions = {
  algorithm: "grid",
  direction: "right",
  spacing: 72,
  nodeIds: ["a"],
  rootIds: ["a"],
  relationDirection: "reverse",
  resetRoutes: true,
};
const result: LayoutPlan = {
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
  warnings: [],
};
const event = (data: SchematicLayoutResponse) =>
  ({ data }) as MessageEvent<SchematicLayoutResponse>;
const abort = (promise: Promise<unknown>) => assert.rejects(promise, { name: "AbortError" });

for (const algorithm of ["layered", "layered-enhanced", "radial", "grid", "circle"] as const) {
  test(`the layout runner sends ${algorithm} work and its exact settings to a worker`, async () => {
    const worker = new FakeWorker(),
      runner = createLayoutRunner({ workerFactory: () => worker });
    const options = { ...configuration, algorithm };
    const before = structuredClone({ document, profile, options });
    try {
      const pending = runner.plan(document, profile, "main", options);
      assert.equal(worker.requests.length, 1);
      const { deadlineAt, ...request } = worker.requests[0];
      assert.deepEqual(request, {
        id: worker.requests[0].id,
        document,
        profile,
        viewId: "main",
        options,
      });
      if (algorithm === "layered-enhanced")
        assert(
          typeof deadlineAt === "number" &&
            deadlineAt > Date.now() &&
            deadlineAt <= Date.now() + 5_000,
        );
      else assert.equal(deadlineAt, undefined);
      worker.message({ id: worker.requests[0].id, plan: result });
      assert.deepEqual(await withDeadline(pending), result);
      assert.equal(worker.terminated, 1);
      assert.deepEqual({ document, profile, options }, before);
    } finally {
      runner.dispose();
    }
  });
}

test("the original Schematic runner accepts legacy options without an algorithm field", async () => {
  const worker = new FakeWorker(),
    runner = createSchematicLayoutRunner({ workerFactory: () => worker });
  const options: SchematicLayoutOptions = {
    operation: "route-only",
    arrangement: "banded",
    direction: "down",
    spacing: 96,
    caption: "hidden",
    respectPins: true,
    preserveManualRoutes: true,
    edgeRoles: { flow: { role: "dependency", direction: "reverse" } },
  };
  try {
    const pending = runner.plan(document, profile, "main", options);
    const request = worker.requests[0];
    assert.deepEqual(request.options, options);
    worker.message({ id: request.id, plan: result });
    assert.deepEqual(await withDeadline(pending), result);
  } finally {
    runner.dispose();
  }
});

test("live hierarchy routes use a bounded disposable worker and retain cancellation", async () => {
  const worker = new FakeWorker(),
    runner = createLayoutRunner({ workerFactory: () => worker });
  const controller = new AbortController();
  const options: SchematicLayoutOptions = {
    operation: "route-only",
    arrangement: "banded",
    direction: "left",
    spacing: 120,
    caption: "label",
  };
  try {
    const pending = runner.plan(document, profile, "main", options, {
      liveHierarchyRoutes: true,
      signal: controller.signal,
    });
    const request = worker.requests[0];
    assert.equal(request.liveHierarchyRoutes, true);
    assert.ok(
      request.deadlineAt &&
        request.deadlineAt > Date.now() &&
        request.deadlineAt <= Date.now() + 3_000,
    );
    controller.abort();
    await abort(pending);
    assert.equal(worker.terminated, 1);
  } finally {
    runner.dispose();
  }
});

test("progress is immediate and never completes the plan or accepts a late update after completion", async () => {
  const worker = new FakeWorker(),
    runner = createLayoutRunner({ workerFactory: () => worker });
  const progress: Progress[] = [];
  let settled = false;
  try {
    const pending = runner.plan(document, profile, "main", configuration, {
      onProgress: (value) => progress.push(value),
    });
    void pending.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    assert.equal(progress[0]?.stage, "preparing");
    const id = worker.requests[0].id;
    const queued = worker.onmessage;
    worker.message({ id, progress: { stage: "routing", completed: 2, total: 8 } });
    await Promise.resolve();
    assert.deepEqual(progress.at(-1), { stage: "routing", completed: 2, total: 8 });
    assert.equal(settled, false);
    assert.equal(worker.terminated, 0);
    worker.message({ id, plan: result });
    assert.deepEqual(await withDeadline(pending), result);
    const completed = structuredClone(progress);
    queued?.(event({ id, progress: { stage: "routing", completed: 3, total: 8 } }));
    queued?.(event({ id, plan: { ...result, warnings: ["late"] } }));
    assert.deepEqual(progress, completed);
    assert.equal(worker.terminated, 1);
  } finally {
    runner.dispose();
  }
});

test("a replacement job rejects its predecessor and ignores queued progress, plans and errors from it", async () => {
  const workers: FakeWorker[] = [],
    firstProgress: Progress[] = [],
    secondProgress: Progress[] = [];
  const runner = createLayoutRunner({
    workerFactory: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
  });
  try {
    const first = runner.plan(document, profile, "main", configuration, {
      onProgress: (value) => firstProgress.push(value),
    });
    const rejected = abort(first),
      previous = workers[0];
    const queued = previous.onmessage,
      queuedError = previous.onerror;
    const second = runner.plan(
      document,
      profile,
      "main",
      { ...configuration, algorithm: "circle" },
      { onProgress: (value) => secondProgress.push(value) },
    );
    await withDeadline(rejected);
    const current = workers[1],
      oldId = previous.requests[0].id,
      id = current.requests[0].id;
    assert.notEqual(oldId, id);
    assert.equal(previous.terminated, 1);
    const oldProgress = structuredClone(firstProgress),
      newProgress = structuredClone(secondProgress);
    queued?.(event({ id: oldId, progress: { stage: "finalizing" } }));
    queued?.(event({ id: oldId, plan: result }));
    queued?.(event({ id, plan: result }));
    queuedError?.({ message: "late worker crash" } as ErrorEvent);
    current.message({ id: oldId, progress: { stage: "routing", completed: 10, total: 10 } });
    current.message({ id: oldId, plan: result });
    assert.deepEqual(firstProgress, oldProgress);
    assert.deepEqual(secondProgress, newProgress);
    assert.equal(current.terminated, 0);
    current.message({ id, plan: result });
    assert.deepEqual(await withDeadline(second), result);
    assert.equal(current.terminated, 1);
  } finally {
    runner.dispose();
  }
});

test("an already aborted signal starts no worker and publishes no progress", async () => {
  let created = 0;
  const controller = new AbortController(),
    progress: Progress[] = [];
  controller.abort();
  const runner = createLayoutRunner({
    workerFactory: () => {
      created++;
      return new FakeWorker();
    },
  });
  try {
    await withDeadline(
      abort(
        runner.plan(document, profile, "main", configuration, {
          signal: controller.signal,
          onProgress: (value) => progress.push(value),
        }),
      ),
    );
    assert.equal(created, 0);
    assert.deepEqual(progress, []);
  } finally {
    runner.dispose();
  }
});

for (const action of ["signal", "cancel", "dispose"] as const) {
  test(`${action} terminates an active layout and ignores messages already queued by the worker`, async () => {
    const workers: FakeWorker[] = [],
      progress: Progress[] = [],
      controller = new AbortController();
    const runner = createLayoutRunner({
      workerFactory: () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker;
      },
    });
    try {
      const pending = runner.plan(document, profile, "main", configuration, {
        signal: controller.signal,
        onProgress: (value) => progress.push(value),
      });
      const rejected = abort(pending),
        worker = workers[0],
        id = worker.requests[0].id,
        queued = worker.onmessage;
      if (action === "signal") controller.abort();
      else runner[action]();
      await withDeadline(rejected);
      const stopped = structuredClone(progress);
      queued?.(event({ id, progress: { stage: "finalizing" } }));
      queued?.(event({ id, plan: result }));
      assert.deepEqual(progress, stopped);
      assert.equal(worker.terminated, 1);
      if (action === "dispose") {
        await assert.rejects(runner.plan(document, profile, "main", configuration), /disposed/i);
        assert.equal(workers.length, 1);
      } else {
        const retry = runner.plan(document, profile, "main", configuration);
        const next = workers[1];
        next.message({ id: next.requests[0].id, plan: result });
        assert.deepEqual(await withDeadline(retry), result);
      }
    } finally {
      runner.dispose();
    }
  });
}

for (const cause of ["error", "messageerror", "post"] as const) {
  test(`a worker ${cause} failure rejects the job, clears its callbacks and permits a new job`, async () => {
    const workers: FakeWorker[] = [],
      progress: Progress[] = [];
    const runner = createLayoutRunner({
      workerFactory: () => {
        const worker = new FakeWorker();
        if (cause === "post" && !workers.length)
          worker.postFailure = new Error("postMessage failed");
        workers.push(worker);
        return worker;
      },
    });
    try {
      const pending = runner.plan(document, profile, "main", configuration, {
        onProgress: (value) => progress.push(value),
      });
      const rejected = assert.rejects(
        pending,
        (error) => error instanceof Error && error.name !== "AbortError",
      );
      const worker = workers[0],
        queued = worker.onmessage;
      if (cause === "error") worker.onerror?.({ message: "worker crashed" } as ErrorEvent);
      else if (cause === "messageerror") {
        assert.equal(typeof worker.onmessageerror, "function");
        worker.onmessageerror?.({} as MessageEvent);
      }
      await withDeadline(rejected);
      assert.equal(worker.terminated, 1);
      const stopped = structuredClone(progress);
      queued?.(event({ id: worker.requests[0]?.id ?? -1, progress: { stage: "finalizing" } }));
      assert.deepEqual(progress, stopped);
      const next = runner.plan(document, profile, "main", configuration);
      workers[1].message({ id: workers[1].requests[0].id, plan: result });
      assert.deepEqual(await withDeadline(next), result);
    } finally {
      runner.dispose();
    }
  });
}

test("worker startup failure settles immediately and leaves the runner reusable", async () => {
  const worker = new FakeWorker();
  let attempts = 0;
  const runner = createLayoutRunner({
    workerFactory: () => {
      if (++attempts === 1) throw new Error("worker unavailable");
      return worker;
    },
  });
  try {
    await withDeadline(
      assert.rejects(runner.plan(document, profile, "main", configuration), /worker unavailable/),
    );
    const retry = runner.plan(document, profile, "main", configuration);
    worker.message({ id: worker.requests[0].id, plan: result });
    assert.deepEqual(await withDeadline(retry), result);
  } finally {
    runner.dispose();
  }
});

test("a timed out layout terminates even after progress and ignores its eventual result", async () => {
  const worker = new FakeWorker(),
    progress: Progress[] = [];
  const runner = createLayoutRunner({ workerFactory: () => worker, timeoutMs: 1 });
  try {
    const pending = runner.plan(document, profile, "main", configuration, {
      onProgress: (value) => progress.push(value),
    });
    const rejected = assert.rejects(pending, /too long/i);
    const id = worker.requests[0].id,
      queued = worker.onmessage;
    worker.message({ id, progress: { stage: "routing", completed: 1, total: 10 } });
    await withDeadline(rejected);
    assert.equal(worker.terminated, 1);
    const stopped = structuredClone(progress);
    queued?.(event({ id, progress: { stage: "finalizing" } }));
    queued?.(event({ id, plan: result }));
    assert.deepEqual(progress, stopped);
  } finally {
    runner.dispose();
  }
});
