import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { withLogTimestamp } from "../../logging.js";

export interface SourcePerformanceEvent {
  /** Milliseconds since the Unix epoch, captured when the stage completes. */
  readonly timestamp: number;
  readonly component: "model-studio";
  readonly context: "source-performance";
  readonly operationId: string;
  readonly stage: string;
  /** Inclusive wall time. Nested stages must not be added together. */
  readonly durationMs: number;
  readonly outcome: "ok" | "error";
  readonly counts?: Readonly<Record<string, number>>;
  readonly code?: string;
}

export type SourcePerformanceReporter = (event: SourcePerformanceEvent) => void | Promise<void>;

const requestContext = new AsyncLocalStorage<RequestPerformance>();
const operationContext = new AsyncLocalStorage<string>();
const maximumStages = 32;
const maximumHeaderBytes = 4096;

/** A bounded summary for one HTTP request; never retains model or source data. */
class RequestPerformance {
  private readonly started = performance.now();
  private readonly stages = new Map<string, { durationMs: number; count: number }>();
  private finished = false;
  constructor(readonly operationId: string) {}

  record(event: SourcePerformanceEvent): void {
    if (
      this.finished ||
      !/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(event.stage) ||
      !Number.isFinite(event.durationMs) ||
      event.durationMs < 0
    )
      return;
    const previous = this.stages.get(event.stage);
    if (previous) {
      previous.durationMs += event.durationMs;
      previous.count++;
    } else if (this.stages.size < maximumStages) {
      this.stages.set(event.stage, { durationMs: event.durationMs, count: 1 });
    }
  }

  headers(bytes: number): Record<string, string> {
    this.finished = true;
    // These are inclusive wall times. In particular, queue/lease waits are also
    // contained in request/repository totals; consumers must not add the spans.
    let timing = `request;dur=${(performance.now() - this.started).toFixed(2)}`;
    for (const [stage, value] of this.stages) {
      const metric = `, ${stage};dur=${value.durationMs.toFixed(2)};desc="${value.count} call${value.count === 1 ? "" : "s"}"`;
      if (timing.length + metric.length > maximumHeaderBytes) break;
      timing += metric;
    }
    return { "Server-Timing": timing, "X-Diagram-Response-Bytes": String(bytes) };
  }
}

/** Correlates repository/service spans with the server-generated X-Request-ID. */
export function traceSourceRequest<T>(requestId: string, work: () => T): T {
  return requestContext.run(new RequestPerformance(requestId), work);
}

/** Call after JSON serialization and before headers are sent. */
export function sourcePerformanceHeaders(bytes: number): Record<string, string> {
  return requestContext.getStore()?.headers(bytes) ?? {};
}

/** Optional structured logs and bounded HTTP timings; neither changes operation outcomes. */
export class SourcePerformanceTrace {
  private readonly context = operationContext;
  private readonly reporter: SourcePerformanceReporter | undefined;

  constructor(
    reporter?: SourcePerformanceReporter,
    enabled = process.env.OBJECT_MCP_TRACE_PERFORMANCE === "1",
  ) {
    this.reporter =
      reporter ?? (enabled ? (event) => console.error(JSON.stringify(event)) : undefined);
  }

  measure<T>(
    stage: string,
    work: () => T,
    counts?: (result: Awaited<T>) => Readonly<Record<string, number>>,
  ): T {
    const request = requestContext.getStore();
    if (!this.reporter && !request) return work();
    const operationId = request?.operationId ?? this.context.getStore();
    if (!operationId)
      return this.context.run(randomUUID(), () => this.measure(stage, work, counts));
    const started = performance.now();
    const finish = (outcome: "ok" | "error", result?: Awaited<T>, error?: unknown) => {
      this.record(
        request,
        operationId,
        stage,
        started,
        outcome,
        error,
        outcome === "ok" && counts ? () => counts(result!) : undefined,
      );
    };
    try {
      const result = work();
      if (result instanceof Promise) {
        return result.then(
          (value) => {
            finish("ok", value);
            return value;
          },
          (error) => {
            finish("error", undefined, error);
            throw error;
          },
        ) as T;
      }
      finish("ok", result as Awaited<T>);
      return result;
    } catch (error) {
      finish("error", undefined, error);
      throw error;
    }
  }

  /** Measures only time until a queued/locked callback starts, excluding its work. */
  queue<T>(
    stage: string,
    enqueue: (start: () => Promise<T>) => Promise<T>,
    work: () => Promise<T>,
  ): Promise<T> {
    const request = requestContext.getStore();
    if (!this.reporter && !request) return enqueue(work);
    const operationId = request?.operationId ?? this.context.getStore();
    if (!operationId) return this.context.run(randomUUID(), () => this.queue(stage, enqueue, work));
    const started = performance.now();
    let entered = false;
    const start = () => {
      entered = true;
      this.record(request, operationId, stage, started, "ok");
      const run = () => this.context.run(operationId, work);
      return request ? requestContext.run(request, run) : run();
    };
    const failed = (error: unknown): never => {
      if (!entered) this.record(request, operationId, stage, started, "error", error);
      throw error;
    };
    try {
      return enqueue(start).catch(failed);
    } catch (error) {
      return failed(error);
    }
  }

  private record(
    request: RequestPerformance | undefined,
    operationId: string,
    stage: string,
    started: number,
    outcome: "ok" | "error",
    error?: unknown,
    counts?: () => Readonly<Record<string, number>>,
  ): void {
    // Diagnostics must not turn a completed source write into a reported failure.
    try {
      const code =
        error &&
        typeof error === "object" &&
        "code" in error &&
        typeof error.code === "string" &&
        /^[a-zA-Z][a-zA-Z0-9_]{0,95}$/.test(error.code)
          ? error.code
          : undefined;
      const event: SourcePerformanceEvent = withLogTimestamp<
        Omit<SourcePerformanceEvent, "timestamp">
      >({
        component: "model-studio",
        context: "source-performance",
        operationId,
        stage,
        durationMs: performance.now() - started,
        outcome,
        ...(counts ? { counts: counts() } : {}),
        ...(code ? { code } : {}),
      });
      request?.record(event);
      const reported = this.reporter?.(event);
      // Optional observers are detached; a logger cannot delay or reject a save.
      if (reported) void Promise.resolve(reported).catch(() => undefined);
    } catch {
      /* A logger or optional observer cannot interfere with source work. */
    }
  }
}
