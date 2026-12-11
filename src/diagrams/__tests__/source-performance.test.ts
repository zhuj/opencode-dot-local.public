import { expect, test } from "bun:test";
import { type SourcePerformanceEvent, SourcePerformanceTrace } from "../dot-local/performance.js";

test("source timings correlate nested work and isolate concurrent operations", async () => {
  const started = Date.now();
  const events: SourcePerformanceEvent[] = [];
  const trace = new SourcePerformanceTrace((event) => {
    events.push(event);
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = trace.measure("read", async () => {
    await pending;
    return trace.measure(
      "projection",
      () => ({ nodes: 3 }),
      (value) => ({ nodes: value.nodes }),
    );
  });
  const second = trace.measure("save", async () => 2);
  release();
  expect(await first).toEqual({ nodes: 3 });
  expect(await second).toBe(2);
  const read = events.find((event) => event.stage === "read")!;
  const projection = events.find((event) => event.stage === "projection")!;
  const save = events.find((event) => event.stage === "save")!;
  expect(read.operationId).toBe(projection.operationId);
  expect(read.operationId).not.toBe(save.operationId);
  expect(projection.counts).toEqual({ nodes: 3 });
  expect(events.every((event) => event.durationMs >= 0 && event.outcome === "ok")).toBe(true);
  const finished = Date.now();
  expect(
    events.every(
      (event) =>
        Number.isSafeInteger(event.timestamp) &&
        event.timestamp >= started &&
        event.timestamp <= finished,
    ),
  ).toBe(true);
});

test("source timings retain original synchronous and asynchronous failures without source details", async () => {
  const events: SourcePerformanceEvent[] = [];
  const trace = new SourcePerformanceTrace((event) => {
    events.push(event);
  });
  const failure = Object.assign(new Error("private source content"), { code: "SOURCE_BUSY" });
  expect(() =>
    trace.measure("sync", () => {
      throw failure;
    }),
  ).toThrow(failure);
  await expect(
    trace.measure("async", async () => {
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(events.map(({ outcome, code }) => ({ outcome, code }))).toEqual([
    { outcome: "error", code: "SOURCE_BUSY" },
    { outcome: "error", code: "SOURCE_BUSY" },
  ]);
  expect(JSON.stringify(events)).not.toContain("private source content");
});

test("disabled or failing timing observers do not change successful values or exceptions", async () => {
  const disabled = new SourcePerformanceTrace(undefined, false);
  const value = { revision: 3 };
  const promised = Promise.resolve(value);
  expect(disabled.measure("read", () => promised)).toBe(promised);
  const broken = new SourcePerformanceTrace(() => {
    throw new Error("logger failed");
  });
  expect(broken.measure("save", () => value)).toBe(value);
  expect(await broken.measure("save", async () => value)).toBe(value);
  const failure = new Error("source failed");
  await expect(
    broken.measure("save", async () => {
      throw failure;
    }),
  ).rejects.toBe(failure);
});

test("an asynchronous observer rejection is detached and consumed after successful source work", async () => {
  let observations = 0;
  const trace = new SourcePerformanceTrace(async () => {
    observations++;
    throw new Error("observer unavailable");
  });
  const value = { revision: 4 };
  expect(trace.measure("sync-save", () => value)).toBe(value);
  expect(await trace.measure("async-save", async () => value)).toBe(value);
  // Allow the detached rejection handlers to run; Bun reports unhandled failures.
  await Promise.resolve();
  await Promise.resolve();
  expect(observations).toBe(2);
});
