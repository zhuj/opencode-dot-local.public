import { existsSync } from "node:fs";
import { type Diagnostic, DomainError, type ModelDocument, type Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import { LAYERED_LAYOUT_BUDGET_MS, layeredLayoutAtDeadline } from "../layered-layout/execution.js";
import type { LayoutPlan } from "../layout.js";
import { isBalancedRouting } from "../layout-routing-strategy.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "../schematic-layout.js";
import type { TypedLayoutOptions } from "../typed-layout/contracts.js";
import { TYPED_LAYOUT_BUDGET_MS, typedLayoutAtDeadline } from "../typed-layout/execution.js";

type ServerLayoutOptions = FiniteLayoutOptions;

export const SERVER_LAYOUT_TIMEOUT_MS = 30_000;
export const MAX_CONCURRENT_SERVER_LAYOUTS = 2;

export interface ServerLayoutRequest {
  id: number;
  document: ModelDocument;
  profile: Profile;
  viewId: string;
  options: ServerLayoutOptions;
  deadlineAt?: number;
}
export interface ServerLayoutError {
  code: string;
  message: string;
  status: number;
  details: Diagnostic[];
}
export type ServerLayoutResponse =
  | { id: number; plan: LayoutPlan }
  | { id: number; error: ServerLayoutError }
  | { id: number; checkpoint: SchematicLayoutPlan }
  | { id: number; checkpoint: LayoutPlan };

export interface ServerLayoutRunner {
  plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: SchematicLayoutOptions | TypedLayoutOptions,
  ): Promise<SchematicLayoutPlan>;
  plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: ServerLayoutOptions,
  ): Promise<LayoutPlan>;
  dispose(): void;
}

/** Source execution, direct emitted modules, and Bun's shared dist/chunks modules. */
export function resolveLayoutWorkerUrl(base: string | URL = import.meta.url): URL {
  const candidates = [
    new URL("./layout-worker.ts", base),
    new URL("./layout-worker.js", base),
    new URL("../server/layout-worker.js", base),
  ];
  const url = candidates.find((candidate) => existsSync(candidate));
  if (!url)
    throw new DomainError(
      "LAYOUT_WORKER_UNAVAILABLE",
      "The server layout worker is unavailable. Rebuild the application before planning a layout.",
      [],
      503,
    );
  return url;
}

/** A bounded set of independent, read-only jobs. There is deliberately no queue. */
export function createServerLayoutRunner(
  configuration: { workerUrl?: string | URL; workerFactory?(): Worker; timeoutMs?: number } = {},
): ServerLayoutRunner {
  const timeoutMs = configuration.timeoutMs ?? SERVER_LAYOUT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > SERVER_LAYOUT_TIMEOUT_MS) {
    throw new RangeError(
      `Server layout timeout must be between 1 and ${SERVER_LAYOUT_TIMEOUT_MS} milliseconds.`,
    );
  }
  let sequence = 0;
  let disposed = false;
  const jobs = new Map<number, (error: DomainError) => void>();
  function plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: SchematicLayoutOptions | TypedLayoutOptions,
  ): Promise<SchematicLayoutPlan>;
  function plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: ServerLayoutOptions,
  ): Promise<LayoutPlan>;
  function plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: ServerLayoutOptions,
  ): Promise<LayoutPlan> {
    if (disposed)
      return Promise.reject(
        new DomainError("LAYOUT_UNAVAILABLE", "The server layout runner has stopped.", [], 503),
      );
    if (jobs.size >= MAX_CONCURRENT_SERVER_LAYOUTS) {
      return Promise.reject(
        new DomainError(
          "LAYOUT_BUSY",
          "Two server layouts are already running. Try again after one completes.",
          [],
          503,
        ),
      );
    }
    const id = ++sequence;
    return new Promise<LayoutPlan>((resolve, reject) => {
      let worker: Worker | undefined;
      const typed = "algorithm" in options && options.algorithm === "typed";
      const layered = "algorithm" in options && options.algorithm === "layered-enhanced";
      const constrained = isBalancedRouting(options) || options.preserveGroups === true;
      const checkpointFallback = (typed || layered) && !constrained;
      const duration = checkpointFallback
        ? Math.min(timeoutMs, typed ? TYPED_LAYOUT_BUDGET_MS : LAYERED_LAYOUT_BUDGET_MS)
        : timeoutMs;
      const deadlineAt = Date.now() + duration;
      let checkpoint: LayoutPlan | undefined;
      let settled = false;
      const close = () =>
        fail(
          new DomainError(
            "LAYOUT_WORKER_STOPPED",
            "The layout worker stopped before returning a plan.",
            [],
            500,
          ),
        );
      const finish = (error?: DomainError, plan?: LayoutPlan) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        jobs.delete(id);
        if (worker) {
          worker.onmessage = null;
          worker.onerror = null;
          worker.onmessageerror = null;
          worker.removeEventListener("close", close);
          try {
            worker.terminate();
          } catch {
            error ??= new DomainError(
              "LAYOUT_WORKER_FAILED",
              "The layout worker could not be stopped.",
              [],
              500,
            );
          }
        }
        if (error) reject(error);
        else resolve(plan!);
      };
      const fail = (error: DomainError) => finish(error);
      const timer = setTimeout(
        () =>
          checkpointFallback && typed
            ? finish(
                undefined,
                typedLayoutAtDeadline(checkpoint as SchematicLayoutPlan | undefined, duration),
              )
            : checkpointFallback && layered
              ? finish(undefined, layeredLayoutAtDeadline(checkpoint, duration))
              : fail(
                  new DomainError(
                    "LAYOUT_TIMEOUT",
                    "Layout took too long. Use a smaller selection or Route only.",
                    [],
                    504,
                  ),
                ),
        duration,
      );
      jobs.set(id, fail);
      try {
        worker =
          configuration.workerFactory?.() ??
          new Worker((configuration.workerUrl ?? resolveLayoutWorkerUrl()).toString(), {
            type: "module",
          });
        worker.onmessage = (event: MessageEvent<ServerLayoutResponse>) => {
          const data = event.data;
          if (settled || !data || data.id !== id) return;
          if ("error" in data) {
            const error = data.error;
            fail(new DomainError(error.code, error.message, error.details, error.status));
          } else if ("checkpoint" in data && constrained) {
            // Placement checkpoints do not include the requested constraints.
            // Ignore them even if a worker accidentally publishes one.
            return;
          } else if (
            "checkpoint" in data &&
            checkpointFallback &&
            data.checkpoint &&
            Array.isArray(data.checkpoint.operations) &&
            (!typed || ("stats" in data.checkpoint && data.checkpoint.stats))
          ) {
            checkpoint = data.checkpoint;
          } else if ("plan" in data) finish(undefined, data.plan);
        };
        worker.onerror = (event) => {
          event.preventDefault();
          fail(
            new DomainError(
              "LAYOUT_WORKER_FAILED",
              event.message || "The layout worker could not complete the plan.",
              [],
              500,
            ),
          );
        };
        worker.onmessageerror = () =>
          fail(
            new DomainError(
              "LAYOUT_WORKER_FAILED",
              "The layout worker returned an unreadable response.",
              [],
              500,
            ),
          );
        worker.addEventListener("close", close);
        worker.postMessage({
          id,
          document,
          profile,
          viewId,
          options,
          ...(typed || layered || options.preserveGroups === true ? { deadlineAt } : {}),
        } satisfies ServerLayoutRequest);
      } catch (error) {
        fail(
          error instanceof DomainError
            ? error
            : new DomainError(
                "LAYOUT_WORKER_FAILED",
                error instanceof Error ? error.message : "The layout worker could not be started.",
                [],
                500,
              ),
        );
      }
    });
  }
  return {
    plan,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const stop of [...jobs.values()])
        stop(new DomainError("LAYOUT_CANCELLED", "The server layout runner has stopped.", [], 503));
    },
  };
}

const serverLayoutRunner = createServerLayoutRunner();

/** HTTP and MCP share this process-wide admission limit. */
export function planServerLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: SchematicLayoutOptions | TypedLayoutOptions,
): Promise<SchematicLayoutPlan>;
export function planServerLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: ServerLayoutOptions,
): Promise<LayoutPlan>;
export function planServerLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: ServerLayoutOptions,
): Promise<LayoutPlan> {
  return serverLayoutRunner.plan(document, profile, viewId, options);
}
