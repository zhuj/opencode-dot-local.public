import type { ModelDocument, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import { LAYERED_LAYOUT_BUDGET_MS, layeredLayoutAtDeadline } from "../layered-layout/execution.js";
import type { LayoutPlan } from "../layout.js";
import {
  type LayoutProgress,
  type LayoutProgressReporter,
  readLayoutProgress,
} from "../layout-progress.js";
import { isBalancedRouting } from "../layout-routing-strategy.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "../schematic-layout.js";
import { TYPED_LAYOUT_BUDGET_MS, typedLayoutAtDeadline } from "../typed-layout/execution.js";

export interface LayoutRequest {
  id: number;
  document: ModelDocument;
  profile: Profile;
  viewId: string;
  options: FiniteLayoutOptions;
  deadlineAt?: number;
  /** Session-only route refinement after a live hierarchical position save. */
  liveHierarchyRoutes?: true;
}
export type LayoutResponse =
  | { id: number; plan: LayoutPlan }
  | { id: number; error: string }
  | { id: number; progress: LayoutProgress }
  | { id: number; checkpoint: LayoutPlan };
export interface LayoutWorkerPort {
  postMessage(message: LayoutRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<LayoutResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent<unknown>) => void) | null;
}
export interface LayoutRunOptions {
  onProgress?: LayoutProgressReporter;
  signal?: AbortSignal;
  liveHierarchyRoutes?: true;
}
export interface LayoutRunner {
  plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: FiniteLayoutOptions,
    run?: LayoutRunOptions,
  ): Promise<LayoutPlan>;
  cancel(): void;
  dispose(): void;
}
export interface LayoutRunnerOptions {
  workerFactory?(): LayoutWorkerPort;
  workerUrl?: string | URL;
  timeoutMs?: number;
}

// Existing schema-preview consumers keep their options, result shape and worker asset.
export type SchematicLayoutRequest = LayoutRequest;
export type SchematicLayoutResponse = LayoutResponse;
export type SchematicWorkerPort = LayoutWorkerPort;
export interface SchematicLayoutRunner extends Omit<LayoutRunner, "plan"> {
  plan(
    document: ModelDocument,
    profile: Profile,
    viewId: string,
    options: SchematicLayoutOptions,
    run?: LayoutRunOptions,
  ): Promise<LayoutPlan>;
}
const cancelled = () => Object.assign(new Error("Layout was cancelled."), { name: "AbortError" });
const asError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/** Every finite layout runs in a disposable worker. Results are plans, never saves. */
export function createLayoutRunner(options: LayoutRunnerOptions = {}): LayoutRunner {
  const timeoutMs = options.timeoutMs ?? 90_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
    throw new RangeError("Layout timeout must be a positive number of milliseconds.");
  let sequence = 0,
    disposed = false;
  let pending: { id: number; finish(error?: Error, plan?: LayoutPlan): void } | undefined;
  const stop = () => {
    sequence++;
    pending?.finish(cancelled());
  };
  return {
    plan(document, profile, viewId, configuration, run = {}) {
      if (disposed) return Promise.reject(new Error("The layout runner has been disposed."));
      stop();
      if (run.signal?.aborted) return Promise.reject(cancelled());
      const id = sequence;
      return new Promise<LayoutPlan>((resolve, reject) => {
        let worker: LayoutWorkerPort | undefined,
          settled = false;
        const typed = configuration.algorithm === "typed";
        const layered = configuration.algorithm === "layered-enhanced";
        const constrained =
          isBalancedRouting(configuration) || configuration.preserveGroups === true;
        const checkpointFallback = (typed || layered) && !constrained;
        const liveRoutes = run.liveHierarchyRoutes === true;
        const duration = liveRoutes
          ? Math.min(timeoutMs, 3_500)
          : checkpointFallback
            ? Math.min(timeoutMs, typed ? TYPED_LAYOUT_BUDGET_MS : LAYERED_LAYOUT_BUDGET_MS)
            : timeoutMs;
        const deadlineAt = Date.now() + (liveRoutes ? Math.min(duration, 3_000) : duration);
        let checkpoint: LayoutPlan | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const abort = () => finish(cancelled());
        const finish = (error?: Error, plan?: LayoutPlan) => {
          if (settled) return;
          settled = true;
          if (timer !== undefined) clearTimeout(timer);
          run.signal?.removeEventListener("abort", abort);
          if (pending?.id === id) pending = undefined;
          if (worker) {
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
            try {
              worker.terminate();
            } catch (cause) {
              error ??= asError(cause);
            }
          }
          if (error) reject(error);
          else resolve(plan!);
        };
        const active = () => !settled && !disposed && pending?.id === id && id === sequence;
        const progress = (value: LayoutProgress) => {
          if (!active()) return;
          try {
            run.onProgress?.(value);
          } catch (error) {
            finish(asError(error));
          }
        };
        pending = { id, finish };
        run.signal?.addEventListener("abort", abort, { once: true });
        if (run.signal?.aborted) {
          finish(cancelled());
          return;
        }
        timer = setTimeout(
          () =>
            checkpointFallback && typed
              ? finish(
                  undefined,
                  typedLayoutAtDeadline(checkpoint as SchematicLayoutPlan | undefined, duration),
                )
              : checkpointFallback && layered
                ? finish(undefined, layeredLayoutAtDeadline(checkpoint, duration))
                : finish(
                    new Error("Layout took too long. Try a smaller selection or simpler settings."),
                  ),
          duration,
        );
        progress({ stage: "preparing" });
        if (!active()) return;
        try {
          worker =
            options.workerFactory?.() ??
            new Worker(
              options.workerUrl ?? new URL("./schematic-layout-worker.js", import.meta.url),
              { type: "module" },
            );
          if (!active()) {
            worker.terminate();
            return;
          }
          worker.onmessage = ({ data }) => {
            if (!active() || !data || data.id !== id) return;
            if ("progress" in data) {
              const update = readLayoutProgress(data.progress);
              if (update) progress(update);
              else finish(new Error("The layout worker returned invalid progress."));
            } else if ("checkpoint" in data && constrained) {
              // A placement checkpoint cannot fulfill a routing or group constraint.
              return;
            } else if (
              "checkpoint" in data &&
              checkpointFallback &&
              data.checkpoint &&
              Array.isArray(data.checkpoint.operations) &&
              (!typed || ("stats" in data.checkpoint && data.checkpoint.stats))
            ) {
              checkpoint = data.checkpoint;
            } else if ("error" in data) finish(new Error(data.error));
            else if ("plan" in data && data.plan && Array.isArray(data.plan.operations))
              finish(undefined, data.plan);
            else finish(new Error("The layout worker returned an invalid plan."));
          };
          worker.onerror = (event) => {
            event.preventDefault?.();
            if (active())
              finish(new Error(event.message || "The layout worker stopped unexpectedly."));
          };
          worker.onmessageerror = () => {
            if (active()) finish(new Error("The layout worker returned an unreadable response."));
          };
          worker.postMessage({
            id,
            document,
            profile,
            viewId,
            options: configuration,
            ...(typed || layered || configuration.preserveGroups === true || liveRoutes
              ? { deadlineAt }
              : {}),
            ...(liveRoutes ? { liveHierarchyRoutes: true as const } : {}),
          });
        } catch (error) {
          finish(asError(error));
        }
      });
    },
    cancel: stop,
    dispose() {
      if (!disposed) {
        disposed = true;
        stop();
      }
    },
  };
}

export function createSchematicLayoutRunner(
  options: LayoutRunnerOptions = {},
): SchematicLayoutRunner {
  return createLayoutRunner(options);
}
