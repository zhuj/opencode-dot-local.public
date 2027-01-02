import { formatLogMessage } from "../logging.js";
import { type Diagnostic, DomainError } from "./contracts.js";
import {
  type GraphQueryRequest,
  type GraphQueryResult,
  type GraphQuerySnapshot,
  graphQueryLimits,
  graphQueryRequestSchema,
} from "./graph-query.js";
import { createUuid } from "./id.js";

export type QueryStage = "queued" | "loading" | "evaluating";
export interface GraphQueryWorkerRequest {
  id: number;
  queryId: string;
  snapshot: GraphQuerySnapshot;
  request: GraphQueryRequest;
}
export type GraphQueryWorkerResponse =
  | { id: number; stage: QueryStage }
  | { id: number; result: GraphQueryResult }
  | {
      id: number;
      error: {
        code: string;
        message: string;
        status: number;
        details: Diagnostic[];
        fatal?: boolean;
        queryId?: string;
      };
    };
export interface QueryWorkerPort {
  postMessage(value: GraphQueryWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<GraphQueryWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null;
  ref?(): void;
  unref?(): void;
}
export interface QueryRunOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?(stage: QueryStage): void;
}
export interface QueryRunner {
  run(
    snapshot: GraphQuerySnapshot,
    request: GraphQueryRequest,
    options?: QueryRunOptions,
  ): Promise<GraphQueryResult>;
  dispose(): void;
}
export interface QueryRunnerOptions {
  workerFactory?(): QueryWorkerPort;
  workerUrl?: string | URL;
  timeoutMs?: number;
}
interface Job {
  data: GraphQueryWorkerRequest;
  options: QueryRunOptions;
  timeout: number;
  resolve(result: GraphQueryResult): void;
  reject(error: Error): void;
  abort(): void;
  timer?: ReturnType<typeof setTimeout>;
}

const cancelled = () =>
  Object.assign(new DomainError("QUERY_CANCELLED", "Query evaluation was cancelled.", [], 499), {
    name: "AbortError",
  });

function reportProgress(job: Job, stage: QueryStage): void {
  try {
    job.options.onProgress?.(stage);
  } catch (error) {
    // A view observer must not strand its queued job or interrupt the worker's result delivery.
    console.error(formatLogMessage("[graph-query] Progress listener failed"), {
      queryId: job.data.queryId,
      stage,
      error,
    });
  }
}

/** One bounded queue per owner; only the worker executes jq. Aborts terminate running Wasm immediately. */
export function createQueryRunner(configuration: QueryRunnerOptions = {}): QueryRunner {
  let worker: QueryWorkerPort | undefined,
    active: Job | undefined,
    disposed = false,
    sequence = 0;
  const queue: Job[] = [];
  const terminate = () => {
    if (!worker) return;
    const previous = worker;
    worker = undefined;
    previous.onmessage = null;
    previous.onerror = null;
    previous.onmessageerror = null;
    try {
      previous.terminate();
    } catch (error) {
      console.warn(formatLogMessage("[graph-query] Worker termination failed"), error);
    }
  };
  const finish = (job: Job, error?: Error, result?: GraphQueryResult, fatal = false) => {
    if (active !== job && !queue.includes(job)) return;
    if (job.timer) clearTimeout(job.timer);
    job.options.signal?.removeEventListener("abort", job.abort);
    if (active === job) {
      active = undefined;
      if (fatal) terminate();
    } else queue.splice(queue.indexOf(job), 1);
    if (error) {
      Object.assign(error, { queryId: job.data.queryId });
      job.reject(error);
    } else {
      for (const warning of result!.diagnostics.warnings)
        console.warn(formatLogMessage("[graph-query] Query diagnostic"), {
          queryId: result!.diagnostics.queryId,
          modelId: job.data.snapshot.model.id,
          viewId: job.data.snapshot.scope.viewId,
          revision: job.data.snapshot.model.revision,
          inputChecksum: result!.diagnostics.inputChecksum,
          queryHash: result!.diagnostics.queryHash,
          warning,
        });
      job.resolve(result!);
    }
    queueMicrotask(next);
  };
  const next = () => {
    if (disposed || active) return;
    const job = queue[0];
    if (!job) {
      worker?.unref?.();
      return;
    }
    queue.shift();
    active = job;
    if (job.options.signal?.aborted) {
      finish(job, cancelled());
      return;
    }
    try {
      if (!worker) {
        // Source Bun, compiled Bun, and the browser all use the same worker implementation.
        const url =
          configuration.workerUrl ??
          new URL(
            typeof Bun !== "undefined" && import.meta.url.endsWith(".ts")
              ? "./query-worker.ts"
              : "./query-worker.js",
            import.meta.url,
          );
        worker = configuration.workerFactory?.() ?? new Worker(url, { type: "module" });
        worker.onmessage = ({ data }) => {
          const current = active;
          if (!current || !data || current.data.id !== data.id) return;
          if ("stage" in data) {
            reportProgress(current, data.stage);
            return;
          }
          if ("error" in data) {
            finish(
              current,
              new DomainError(
                data.error.code,
                data.error.message,
                data.error.details,
                data.error.status,
              ),
              undefined,
              data.error.fatal,
            );
          } else if ("result" in data && data.result?.diagnostics)
            finish(current, undefined, data.result);
          else
            finish(
              current,
              new DomainError(
                "QUERY_WORKER_FAILED",
                "The query worker returned an invalid response.",
                [],
                500,
              ),
              undefined,
              true,
            );
        };
        worker.onerror = (event) => {
          event.preventDefault?.();
          if (active)
            finish(
              active,
              new DomainError(
                "QUERY_WORKER_FAILED",
                event.message || "The query worker stopped unexpectedly.",
                [],
                500,
              ),
              undefined,
              true,
            );
        };
        worker.onmessageerror = () => {
          if (active)
            finish(
              active,
              new DomainError(
                "QUERY_WORKER_FAILED",
                "The query worker returned an unreadable response.",
                [],
                500,
              ),
              undefined,
              true,
            );
        };
      }
      worker.ref?.();
      job.timer = setTimeout(
        () =>
          finish(
            job,
            new DomainError(
              "QUERY_TIMEOUT",
              "The query exceeded its time limit. Narrow the scope or simplify the expression.",
              [],
              408,
            ),
            undefined,
            true,
          ),
        job.timeout,
      );
      worker.postMessage(job.data);
    } catch (cause) {
      finish(job, cause instanceof Error ? cause : new Error(String(cause)), undefined, true);
    }
  };
  return {
    run(snapshot, request, options = {}) {
      if (disposed)
        return Promise.reject(
          new DomainError("QUERY_UNAVAILABLE", "The query runner has stopped.", [], 503),
        );
      if (options.signal?.aborted) return Promise.reject(cancelled());
      const parsed = graphQueryRequestSchema.safeParse(request);
      if (!parsed.success)
        return Promise.reject(
          new DomainError(
            "QUERY_INVALID",
            parsed.error.issues
              .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
              .join("; "),
          ),
        );
      const timeout = options.timeoutMs ?? configuration.timeoutMs ?? graphQueryLimits.timeoutMs;
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > graphQueryLimits.maximumTimeoutMs)
        return Promise.reject(
          new DomainError(
            "QUERY_INVALID",
            "Query timeout must be between 1 and " +
              graphQueryLimits.maximumTimeoutMs +
              " milliseconds.",
          ),
        );
      if (queue.length + Number(!!active) >= graphQueryLimits.queue)
        return Promise.reject(
          new DomainError(
            "QUERY_QUEUE_FULL",
            "The query queue is full. Wait for an existing query to complete.",
            [],
            503,
          ),
        );
      return new Promise((resolve, reject) => {
        const job: Job = {
          data: {
            id: ++sequence,
            queryId: createUuid(),
            snapshot,
            request: structuredClone(parsed.data),
          },
          options,
          timeout,
          resolve,
          reject,
          abort: () => finish(job, cancelled(), undefined, active === job),
        };
        queue.push(job);
        options.signal?.addEventListener("abort", job.abort, { once: true });
        reportProgress(job, "queued");
        next();
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (active) finish(active, cancelled(), undefined, true);
      for (const job of [...queue]) finish(job, cancelled());
      terminate();
    },
  };
}
