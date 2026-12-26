import assert from "node:assert/strict";
import test from "node:test";
import {
  createLayoutRunner,
  type LayoutRequest,
  type LayoutResponse,
  type LayoutWorkerPort,
} from "../client/schematic-layout-runner.js";
import { createDocument } from "../domain.js";
import type { LayoutOptions, LayoutPlan } from "../layout.js";
import { ProfileRegistry } from "../profiles.js";
import {
  createServerLayoutRunner,
  type ServerLayoutRequest,
  type ServerLayoutResponse,
} from "../server/layout-runner.js";

const profile = new ProfileRegistry().get("mindmap");
const document = createDocument({ id: "layer-budget", name: "Layered budget" }, profile);
const options: LayoutOptions = {
  algorithm: "layered-enhanced",
  direction: "down",
  spacing: 72,
  layerWrapping: true,
  maxLayerSpan: 600,
  edgeLengthPriority: "total-first",
};
const complete: LayoutPlan = {
  operations: [
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { layerWrapping: true, maxLayerSpan: 600 },
    },
  ],
  nodeCount: 0,
  edgeCount: 0,
  warnings: [],
};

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

test("the browser Layered watchdog preserves a complete checkpoint and otherwise returns an explicit unchanged view", async () => {
  const workers: BrowserWorker[] = [];
  const runner = createLayoutRunner({
    timeoutMs: 20,
    workerFactory: () => {
      const worker = new BrowserWorker();
      workers.push(worker);
      return worker;
    },
  });
  try {
    const pending = runner.plan(document, profile, "main", options),
      worker = workers[0];
    assert(worker.request?.deadlineAt);
    assert.deepEqual(worker.request.options, options);
    worker.send({ id: worker.request.id, checkpoint: complete });
    const result = await pending;
    assert.deepEqual(result.operations, complete.operations);
    assert.match(result.warnings.join(" "), /best fully verified layered/);
    assert.equal(worker.terminated, 1);
    const empty = await runner.plan(document, profile, "main", options);
    assert.deepEqual(empty.operations, []);
    assert.equal(empty.nodeCount, 0);
    assert.equal(empty.edgeCount, 0);
    assert.match(empty.warnings.join(" "), /current view is unchanged/);
    assert.equal(workers[1].terminated, 1);
  } finally {
    runner.dispose();
  }
});

test("the server Layered watchdog preserves a complete checkpoint and releases its job slot for the next plan", async () => {
  const workers: Array<{
    request?: ServerLayoutRequest;
    onmessage: ((event: MessageEvent<ServerLayoutResponse>) => void) | null;
    terminated: number;
  }> = [];
  const runner = createServerLayoutRunner({
    timeoutMs: 20,
    workerFactory: () => {
      const worker = {
        request: undefined as ServerLayoutRequest | undefined,
        onmessage: null as ((event: MessageEvent<ServerLayoutResponse>) => void) | null,
        onerror: null,
        onmessageerror: null,
        terminated: 0,
        postMessage(request: ServerLayoutRequest) {
          this.request = request;
        },
        terminate() {
          this.terminated++;
        },
        addEventListener() {},
        removeEventListener() {},
      };
      workers.push(worker);
      return worker as unknown as Worker;
    },
  });
  try {
    const pending = runner.plan(document, profile, "main", options),
      worker = workers[0];
    assert(worker.request?.deadlineAt);
    assert.deepEqual(worker.request.options, options);
    worker.onmessage?.(
      new MessageEvent("message", { data: { id: worker.request.id, checkpoint: complete } }),
    );
    const result = await pending;
    assert.deepEqual(result.operations, complete.operations);
    assert.equal(worker.terminated, 1);
    const empty = await runner.plan(document, profile, "main", options);
    assert.deepEqual(empty.operations, []);
    assert.match(empty.warnings.join(" "), /current view is unchanged/);
  } finally {
    runner.dispose();
  }
});

test("cancelling Layered after a checkpoint rejects instead of applying the checkpoint", async () => {
  const worker = new BrowserWorker(),
    runner = createLayoutRunner({ workerFactory: () => worker });
  try {
    const pending = runner.plan(document, profile, "main", options);
    assert(worker.request);
    worker.send({ id: worker.request.id, checkpoint: complete });
    const rejected = assert.rejects(pending, { name: "AbortError" });
    runner.cancel();
    await rejected;
    assert.equal(worker.terminated, 1);
  } finally {
    runner.dispose();
  }
});
