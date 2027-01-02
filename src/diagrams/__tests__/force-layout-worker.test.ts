import assert from "node:assert/strict";
import test from "node:test";
import type {
  ForceLayoutWorkerRequest,
  ForceLayoutWorkerResponse,
} from "../client/force-layout-runner.js";
import { FORCE_SETTLING_HEAT_FLOOR, FORCE_SETTLING_STABLE_TICKS } from "../force-layout.js";

const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
type Frame = Extract<ForceLayoutWorkerResponse, { type: "frame" }>;
function liveWorker() {
  const worker = new Worker(new URL("../client/force-layout-worker.ts", import.meta.url).href, {
    type: "module",
  });
  const messages: ForceLayoutWorkerResponse[] = [];
  const subscribers = new Set<(message: ForceLayoutWorkerResponse) => void>();
  worker.onmessage = (event) => {
    messages.push(event.data);
    for (const subscriber of subscribers) subscriber(event.data);
  };
  const wait = (
    predicate: (message: ForceLayoutWorkerResponse) => boolean,
  ): Promise<ForceLayoutWorkerResponse> => {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        subscribers.delete(receive);
        reject(new Error("Force worker did not produce the expected response."));
      }, 3000);
      const receive = (message: ForceLayoutWorkerResponse) => {
        if (message.type === "error") {
          clearTimeout(timer);
          subscribers.delete(receive);
          reject(new Error(message.message));
        } else if (predicate(message)) {
          clearTimeout(timer);
          subscribers.delete(receive);
          resolve(message);
        }
      };
      subscribers.add(receive);
    });
  };
  return {
    worker,
    messages,
    wait,
    send: (message: ForceLayoutWorkerRequest) => worker.postMessage(message),
  };
}

test("actual worker keeps meaningful motion alive, pauses without heat, disarms while paused and resumes ordinary cooling", async () => {
  const run = liveWorker();
  try {
    run.send({
      type: "start",
      epoch: 1,
      version: 0,
      graph: { nodes: [{ id: "a", x: 1000, y: 0, width: 20, height: 20 }], edges: [] },
      options: {
        keepSettling: true,
        centerForce: 0.01,
        repelForce: 0,
        linkForce: 0,
        collisionStrength: 0,
        cooling: 0.3,
        maxTicks: 20,
      },
    });
    const moving = (await run.wait(
      (message) => message.type === "frame" && message.stats.ticks > 20,
    )) as Frame;
    assert(!moving.stats.settled);
    assert(moving.stats.reheatCount > 0);
    assert.equal(moving.stats.phase, "settling");
    run.send({ type: "pause", epoch: 1, version: 1 });
    await run.wait(
      (message) => message.type === "state" && message.version === 1 && message.state === "paused",
    );
    const count = run.messages.length;
    await delay(30);
    assert.equal(run.messages.length, count);
    run.send({ type: "configure", epoch: 1, version: 2, options: { keepSettling: false } });
    run.send({ type: "pause", epoch: 1, version: 3 });
    await run.wait(
      (message) => message.type === "state" && message.version === 3 && message.state === "paused",
    );
    const pausedCount = run.messages.length;
    await delay(20);
    assert.equal(run.messages.length, pausedCount);
    run.send({ type: "resume", epoch: 1, version: 4 });
    const cooled = (await run.wait(
      (message) => message.type === "frame" && message.version === 4 && message.stats.settled,
    )) as Frame;
    assert.equal(cooled.stats.settleReason, "tick-limit");
    assert(cooled.stats.alpha < FORCE_SETTLING_HEAT_FLOOR);
    const pulses = cooled.stats.reheatCount;
    await delay(20);
    assert.equal(run.messages.filter((message) => message.type === "frame").at(-1)?.version, 4);
    run.send({ type: "configure", epoch: 1, version: 5, options: { keepSettling: true } });
    const awakened = (await run.wait(
      (message) => message.type === "frame" && message.version === 5,
    )) as Frame;
    assert(!awakened.stats.settled);
    assert(awakened.stats.ticks > cooled.stats.ticks);
    assert(awakened.stats.reheatCount >= pulses);
    run.send({ type: "stop", epoch: 1, version: 6 });
    await run.wait(
      (message) => message.type === "state" && message.version === 6 && message.state === "stopped",
    );
    const stoppedCount = run.messages.length;
    await delay(30);
    assert.equal(run.messages.length, stoppedCount);
  } finally {
    run.worker.terminate();
  }
});

test("actual worker reports measured stable frames, sleeps while armed and rejects duplicate or stale commands", async () => {
  const run = liveWorker();
  try {
    const graph = { nodes: [{ id: "a", x: 40, y: 50, width: 20, height: 20 }], edges: [] };
    run.send({
      type: "start",
      epoch: 1,
      version: 0,
      graph,
      options: {
        keepSettling: true,
        centerForce: 0,
        repelForce: 0,
        linkForce: 0,
        collisionStrength: 0,
        cooling: 0.99,
      },
    });
    const stable = (await run.wait(
      (message) => message.type === "frame" && message.stats.settled,
    )) as Frame;
    assert.equal(stable.stats.settleReason, "stable");
    assert.equal(stable.stats.stableWindowTicks, FORCE_SETTLING_STABLE_TICKS);
    assert(stable.stats.alpha >= FORCE_SETTLING_HEAT_FLOOR);
    assert.deepEqual(Array.from(new Float32Array(stable.positions)), [40, 50]);
    await run.wait((message) => message.type === "state" && message.state === "settled");
    const quietCount = run.messages.length;
    await delay(30);
    assert.equal(run.messages.length, quietCount);
    run.send({ type: "pause", epoch: 1, version: 1 });
    await run.wait(
      (message) => message.type === "state" && message.version === 1 && message.state === "paused",
    );
    run.send({ type: "positions", epoch: 1, version: 1, updates: [{ id: "a", x: 999, y: 999 }] });
    run.send({
      type: "start",
      epoch: 1,
      version: 0,
      graph: { nodes: [{ id: "wrong" }], edges: [] },
      options: { keepSettling: true },
    });
    run.send({ type: "reheat", epoch: 0, version: 100, alpha: 1 });
    run.send({ type: "resume", epoch: 1, version: 2 });
    const resumed = (await run.wait(
      (message) => message.type === "frame" && message.version === 2,
    )) as Frame;
    assert.equal(resumed.stats.ticks, stable.stats.ticks);
    assert.deepEqual(Array.from(new Float32Array(resumed.positions)), [40, 50]);
    run.send({
      type: "configure",
      epoch: 1,
      version: 3,
      options: { centerForce: 0.01, centerX: 200 },
    });
    const changed = (await run.wait(
      (message) => message.type === "frame" && message.version === 3,
    )) as Frame;
    assert(!changed.stats.settled);
    assert(changed.stats.ticks > stable.stats.ticks);
    run.send({ type: "stop", epoch: 1, version: 4 });
    await run.wait(
      (message) => message.type === "state" && message.version === 4 && message.state === "stopped",
    );
    run.send({ type: "start", epoch: 1, version: 0, graph, options: { keepSettling: true } });
    const count = run.messages.length;
    await delay(20);
    assert.equal(run.messages.length, count);
    run.send({
      type: "start",
      epoch: 2,
      version: 0,
      graph: { nodes: [{ ...graph.nodes[0], pinned: true }], edges: [] },
      options: { keepSettling: true },
    });
    const pinned = (await run.wait(
      (message) => message.type === "frame" && message.epoch === 2,
    )) as Frame;
    assert.equal(pinned.stats.settleReason, "no-movable-nodes");
    assert.equal(pinned.stats.ticks, 0);
    assert.equal(pinned.stats.reheatCount, 0);
  } finally {
    run.worker.terminate();
  }
});
