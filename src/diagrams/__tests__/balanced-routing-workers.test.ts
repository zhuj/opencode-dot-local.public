import assert from "node:assert/strict";
import test from "node:test";
import {
  createLayoutRunner,
  type LayoutRequest,
  type LayoutResponse,
  type LayoutWorkerPort,
} from "../client/schematic-layout-runner.js";
import { createDocument } from "../domain.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import { ProfileRegistry } from "../profiles.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import {
  createServerLayoutRunner,
  SERVER_LAYOUT_TIMEOUT_MS,
  type ServerLayoutRequest,
  type ServerLayoutResponse,
} from "../server/layout-runner.js";

const profile = new ProfileRegistry().get("mindmap");
const document = createDocument({ id: "balanced-worker", name: "Balanced worker" }, profile);
const placement: SchematicLayoutPlan = {
  operations: [
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodes: { a: { x: 200, y: 100, width: 140, height: 80 } },
    },
  ],
  nodeCount: 1,
  edgeCount: 0,
  warnings: [],
  stats: {
    selectedNodes: 1,
    movedNodes: 1,
    routedEdges: 0,
    preservedManualEdges: 0,
    failedEdges: 0,
    elkUsed: false,
    libavoidUsed: false,
  },
};
const cases: { name: string; configuration: FiniteLayoutOptions }[] = [];
for (const algorithm of ["typed", "layered-enhanced", "grid"] as const) {
  const placement =
    algorithm === "typed"
      ? { algorithm, layoutId: "example", direction: "down" as const, spacing: 72 }
      : { algorithm, direction: "down" as const, spacing: 72 };
  if (algorithm !== "grid")
    cases.push({
      name: `balanced ${algorithm}`,
      configuration: { ...placement, routingStrategy: "balanced" },
    });
  cases.push({
    name: `group-preserving ${algorithm}`,
    configuration: { ...placement, preserveGroups: true },
  });
}

class BrowserWorker implements LayoutWorkerPort {
  request?: LayoutRequest;
  onmessage: LayoutWorkerPort["onmessage"] = null;
  onerror: LayoutWorkerPort["onerror"] = null;
  onmessageerror: LayoutWorkerPort["onmessageerror"] = null;
  terminated = 0;
  postMessage(request: LayoutRequest) {
    this.request = request;
  }
  terminate() {
    this.terminated++;
  }
  send(data: LayoutResponse) {
    this.onmessage?.(new MessageEvent("message", { data }));
  }
}

class ServerWorker {
  request?: ServerLayoutRequest;
  onmessage: ((event: MessageEvent<ServerLayoutResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = 0;
  postMessage(request: ServerLayoutRequest) {
    this.request = request;
  }
  terminate() {
    this.terminated++;
  }
  addEventListener() {}
  removeEventListener() {}
  send(data: ServerLayoutResponse) {
    this.onmessage?.(new MessageEvent("message", { data }));
  }
}

for (const { name, configuration } of cases) {
  test(`${name} uses the full browser deadline and ignores placement checkpoints`, async () => {
    const worker = new BrowserWorker(),
      runner = createLayoutRunner({ workerFactory: () => worker });
    try {
      const started = Date.now(),
        pending = runner.plan(document, profile, "main", configuration);
      assert(worker.request?.deadlineAt);
      assert(
        worker.request.deadlineAt >= started + 89_000,
        "The composed request must not inherit the 5-second placement watchdog.",
      );
      let settled = false;
      void pending.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      worker.send({ id: worker.request.id, checkpoint: placement });
      await Promise.resolve();
      assert.equal(settled, false);
      const complete = { ...placement, warnings: ["complete combined result"] };
      worker.send({ id: worker.request.id, plan: complete });
      assert.deepEqual(await pending, complete);
      assert.equal(worker.terminated, 1);
    } finally {
      runner.dispose();
    }
  });

  test(`${name} browser timeout rejects instead of returning placement`, async () => {
    const worker = new BrowserWorker(),
      runner = createLayoutRunner({ workerFactory: () => worker, timeoutMs: 20 });
    try {
      const pending = runner.plan(document, profile, "main", configuration);
      const rejected = assert.rejects(pending, /too long/);
      assert(worker.request);
      worker.send({ id: worker.request.id, checkpoint: placement });
      await rejected;
      assert.equal(worker.terminated, 1);
    } finally {
      runner.dispose();
    }
  });

  test(`${name} uses the full server deadline and ignores placement checkpoints`, async () => {
    const worker = new ServerWorker(),
      runner = createServerLayoutRunner({ workerFactory: () => worker as unknown as Worker });
    try {
      const started = Date.now(),
        pending = runner.plan(document, profile, "main", configuration);
      assert(worker.request?.deadlineAt);
      assert(worker.request.deadlineAt >= started + SERVER_LAYOUT_TIMEOUT_MS - 1000);
      let settled = false;
      void pending.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      worker.send({ id: worker.request.id, checkpoint: placement });
      await Promise.resolve();
      assert.equal(settled, false);
      const complete = { ...placement, warnings: ["complete combined result"] };
      worker.send({ id: worker.request.id, plan: complete });
      assert.deepEqual(await pending, complete);
      assert.equal(worker.terminated, 1);
    } finally {
      runner.dispose();
    }
  });

  test(`${name} server timeout rejects instead of returning placement`, async () => {
    const worker = new ServerWorker(),
      runner = createServerLayoutRunner({
        workerFactory: () => worker as unknown as Worker,
        timeoutMs: 20,
      });
    try {
      const pending = runner.plan(document, profile, "main", configuration);
      const rejected = assert.rejects(pending, { code: "LAYOUT_TIMEOUT", status: 504 });
      assert(worker.request);
      worker.send({ id: worker.request.id, checkpoint: placement });
      await rejected;
      assert.equal(worker.terminated, 1);
    } finally {
      runner.dispose();
    }
  });
}
