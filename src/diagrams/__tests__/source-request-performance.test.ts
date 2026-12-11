import { describe, expect, test } from "bun:test";
import {
  type SourcePerformanceEvent,
  SourcePerformanceTrace,
  sourcePerformanceHeaders,
  traceSourceRequest,
} from "../dot-local/performance.js";

const deferred = <T>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

describe("request-correlated source timings", () => {
  test("concurrent requests keep their own phases and request IDs", async () => {
    const events: SourcePerformanceEvent[] = [];
    const trace = new SourcePerformanceTrace((event) => {
      events.push(event);
    }, false);
    const gate = deferred<void>();
    const first = traceSourceRequest("request-one", async () => {
      await trace.measure("one.only", () => gate.promise);
      return sourcePerformanceHeaders(123);
    });
    const second = await traceSourceRequest("request-two", async () => {
      await trace.measure("two.only", async () => 2);
      return sourcePerformanceHeaders(456);
    });
    gate.resolve();
    const firstHeaders = await first;
    expect(firstHeaders["Server-Timing"]).toContain("one.only;dur=");
    expect(firstHeaders["Server-Timing"]).not.toContain("two.only");
    expect(second["Server-Timing"]).toContain("two.only;dur=");
    expect(second["Server-Timing"]).not.toContain("one.only");
    expect(firstHeaders["X-Diagram-Response-Bytes"]).toBe("123");
    expect(events.map((event) => [event.operationId, event.stage])).toEqual([
      ["request-two", "two.only"],
      ["request-one", "one.only"],
    ]);
  });

  test("queue wait finishes when work starts, before the durable job completes", async () => {
    const events: SourcePerformanceEvent[] = [];
    const trace = new SourcePerformanceTrace((event) => {
      events.push(event);
    }, false);
    const admission = deferred<void>(),
      durable = deferred<string>(),
      entered = deferred<void>();
    const job = traceSourceRequest("queued-request", () =>
      trace.queue(
        "model.queue",
        (start) => admission.promise.then(start),
        () => {
          entered.resolve();
          return trace.measure("source.commit", () => durable.promise);
        },
      ),
    );
    expect(events).toHaveLength(0);
    admission.resolve();
    await entered.promise;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      stage: "model.queue",
      operationId: "queued-request",
      outcome: "ok",
    });
    const wait = events[0].durationMs;
    durable.resolve("committed");
    expect(await job).toBe("committed");
    expect(events[0].durationMs).toBe(wait);
    expect(events[1]).toMatchObject({ stage: "source.commit", operationId: "queued-request" });
  });

  test("rejected admission is reported once and work never starts", async () => {
    const events: SourcePerformanceEvent[] = [];
    const trace = new SourcePerformanceTrace((event) => {
      events.push(event);
    }, false);
    const failure = Object.assign(new Error("unavailable"), { code: "SOURCE_BUSY" });
    let started = false;
    await expect(
      trace.queue(
        "source.lease",
        () => Promise.reject(failure),
        async () => {
          started = true;
          return 1;
        },
      ),
    ).rejects.toBe(failure);
    expect(started).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      stage: "source.lease",
      outcome: "error",
      code: "SOURCE_BUSY",
    });
  });

  test("observer failures cannot change success or discard HTTP timing", async () => {
    const throwing = new SourcePerformanceTrace(() => {
      throw new Error("logger failed");
    }, false);
    const rejecting = new SourcePerformanceTrace(async () => {
      throw new Error("logger rejected");
    }, false);
    const headers = await traceSourceRequest("request-ok", async () => {
      expect(throwing.measure("sync.stage", () => 4)).toBe(4);
      expect(await rejecting.measure("async.stage", async () => 5)).toBe(5);
      return sourcePerformanceHeaders(10);
    });
    expect(headers["Server-Timing"]).toContain("sync.stage");
    expect(headers["Server-Timing"]).toContain("async.stage");
  });

  test("timing headers are bounded and do not include supplied data or late work", () => {
    const trace = new SourcePerformanceTrace(undefined, false);
    const headers = traceSourceRequest("request-bounded", () => {
      for (let index = 0; index < 200; index++) trace.measure(`stage.${index}`, () => undefined);
      trace.measure("bad\r\nInjected: yes", () => undefined);
      const result = sourcePerformanceHeaders(999);
      trace.measure("late.stage", () => undefined);
      return result;
    });
    expect(headers["Server-Timing"].length).toBeLessThanOrEqual(4096);
    expect(headers["Server-Timing"].split(",").length).toBeLessThanOrEqual(33);
    expect(headers["Server-Timing"]).not.toContain("Injected");
    expect(headers["Server-Timing"]).not.toContain("late.stage");
    expect(sourcePerformanceHeaders(1)).toEqual({});
  });
});
