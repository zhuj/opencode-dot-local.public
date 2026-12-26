import assert from "node:assert/strict";
import test from "node:test";
import {
  createForceLayoutRunner,
  type ForceLayoutFrame,
  type ForceLayoutWorkerPort,
  type ForceLayoutWorkerRequest,
  type ForceLayoutWorkerResponse,
} from "../client/force-layout-runner.js";
import { type ForceLayoutGraph, ForceLayoutSimulation } from "../force-layout.js";

const graph: ForceLayoutGraph = { nodes: [{ id: "a", x: 0, y: 0 }], edges: [] };

class WorkerStub implements ForceLayoutWorkerPort {
  messages: ForceLayoutWorkerRequest[] = [];
  terminated = false;
  onmessage: ForceLayoutWorkerPort["onmessage"] = null;
  onerror: ForceLayoutWorkerPort["onerror"] = null;
  postMessage(message: ForceLayoutWorkerRequest): void {
    this.messages.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(message: ForceLayoutWorkerResponse): void {
    this.onmessage?.(new MessageEvent("message", { data: message }));
  }
  frame(
    request: Pick<ForceLayoutWorkerRequest, "epoch" | "version">,
    settled = false,
    x = 20,
  ): void {
    const simulation = new ForceLayoutSimulation(
      { nodes: [{ id: "a", x, y: 30 }], edges: [] },
      { keepSettling: true, centerForce: 0, repelForce: 0, linkForce: 0, collisionStrength: 0 },
    );
    if (settled) simulation.tick(100);
    this.emit({
      type: "frame",
      ...request,
      positions: simulation.positions().buffer as ArrayBuffer,
      stats: { ...simulation.stats },
    });
  }
}

test("runner forwards keep settling toggles, keeps a disabled settled run asleep and rejects stale mode frames", () => {
  const worker = new WorkerStub(),
    frames: ForceLayoutFrame[] = [],
    states: string[] = [];
  const runner = createForceLayoutRunner({
    workerFactory: () => worker,
    onFrame: (frame) => frames.push(frame),
    onState: (state) => states.push(state),
  });
  try {
    runner.start(graph, { keepSettling: true });
    const started = worker.messages.at(-1)!;
    assert.equal(started.type, "start");
    if (started.type === "start") assert.equal(started.options?.keepSettling, true);
    worker.frame(started, true);
    runner.flush();
    assert.equal(runner.state(), "settled");
    const before = states.length;
    runner.configure({ keepSettling: false });
    assert.equal(worker.messages.at(-1)?.type, "configure");
    assert.equal(runner.state(), "settled");
    assert.equal(states.length, before);
    worker.frame(started, false, 999);
    runner.flush();
    assert.equal(frames.length, 1);
    runner.configure({ keepSettling: true });
    assert.equal(runner.state(), "running");
    const enabled = worker.messages.at(-1)!;
    assert(enabled.version > started.version);
    worker.frame(enabled, false, 45);
    runner.flush();
    assert.equal(runner.latest()?.positions[0], 45);
    assert.equal(runner.latest()?.phase, "settling");
  } finally {
    runner.dispose();
  }
});

test("stop flushes the newest received geometry and rejects late frames, states and worker errors", () => {
  const worker = new WorkerStub(),
    frames: ForceLayoutFrame[] = [],
    errors: Error[] = [];
  const runner = createForceLayoutRunner({
    workerFactory: () => worker,
    onFrame: (frame) => frames.push(frame),
    onError: (error) => errors.push(error),
  });
  try {
    runner.start(graph, { keepSettling: true });
    const started = worker.messages.at(-1)!;
    worker.frame(started, false, 123);
    runner.stop();
    assert.equal(frames.length, 1);
    assert.equal(runner.latest()?.positions[0], 123);
    assert.equal(runner.state(), "stopped");
    worker.frame(started, true, 999);
    worker.emit({
      type: "state",
      epoch: started.epoch,
      version: started.version,
      state: "running",
    });
    worker.onerror?.({ message: "late worker error" } as ErrorEvent);
    runner.flush();
    assert.equal(frames.length, 1);
    assert.equal(runner.state(), "stopped");
    assert.deepEqual(errors, []);
    runner.start(graph, { keepSettling: true });
    const replacement = worker.messages.at(-1)!;
    assert(replacement.epoch > started.epoch);
    worker.frame(started, false, 999);
    runner.flush();
    assert.equal(frames.length, 1);
    worker.frame(replacement, false, 321);
    runner.flush();
    assert.equal(frames.at(-1)?.positions[0], 321);
  } finally {
    runner.dispose();
    assert(worker.terminated);
  }
});

test("manual pause and hidden-tab suspension survive mode changes until both pause reasons are released", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  const documentStub = Object.assign(new EventTarget(), { hidden: false });
  Object.defineProperty(globalThis, "document", { configurable: true, value: documentStub });
  const worker = new WorkerStub(),
    frames: ForceLayoutFrame[] = [];
  const runner = createForceLayoutRunner({
    workerFactory: () => worker,
    onFrame: (frame) => frames.push(frame),
  });
  try {
    runner.start(graph, { keepSettling: true });
    runner.pause();
    assert.equal(runner.state(), "paused");
    let request = worker.messages.at(-1)!;
    assert.equal(request.type, "pause");
    worker.frame(request);
    runner.flush();
    assert.equal(frames.length, 0);
    runner.configure({ keepSettling: false });
    runner.configure({ keepSettling: true });
    assert.equal(runner.state(), "paused");
    documentStub.hidden = true;
    documentStub.dispatchEvent(new Event("visibilitychange"));
    runner.resume();
    assert.equal(runner.state(), "paused");
    assert.equal(worker.messages.at(-1)?.type, "pause");
    request = worker.messages.at(-1)!;
    worker.frame(request);
    runner.flush();
    assert.equal(frames.length, 0);
    documentStub.hidden = false;
    documentStub.dispatchEvent(new Event("visibilitychange"));
    assert.equal(runner.state(), "running");
    assert.equal(worker.messages.at(-1)?.type, "resume");
    worker.frame(request);
    runner.flush();
    assert.equal(frames.length, 0, "pre-resume frame is stale");
    worker.frame(worker.messages.at(-1)!);
    runner.flush();
    assert.equal(frames.length, 1);
    documentStub.hidden = true;
    documentStub.dispatchEvent(new Event("visibilitychange"));
    assert.equal(runner.state(), "paused");
    runner.stop();
    documentStub.hidden = false;
    documentStub.dispatchEvent(new Event("visibilitychange"));
    assert.equal(runner.state(), "stopped");
  } finally {
    runner.dispose();
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("configuring a mode flushes its last valid frame before invalidating the old worker version", () => {
  const worker = new WorkerStub(),
    frames: ForceLayoutFrame[] = [];
  const runner = createForceLayoutRunner({
    workerFactory: () => worker,
    onFrame: (frame) => frames.push(frame),
  });
  try {
    runner.start(graph, { keepSettling: true });
    const previous = worker.messages.at(-1)!;
    worker.frame(previous, false, 64);
    runner.configure({ keepSettling: false });
    assert.equal(frames.length, 1);
    assert.equal(frames[0].positions[0], 64);
    worker.frame(previous, false, 500);
    runner.flush();
    assert.equal(frames.length, 1);
  } finally {
    runner.dispose();
  }
});
