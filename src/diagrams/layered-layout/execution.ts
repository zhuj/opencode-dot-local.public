import type { LayoutPlan } from "../layout.js";

export const LAYERED_LAYOUT_BUDGET_MS = 5_000;
export interface LayeredLayoutRuntime {
  now?(): number;
  budgetMs?: number;
  signal?: AbortSignal;
  /** Only complete, geometry-verified plans are published to a worker watchdog. */
  checkpoint?(plan: LayoutPlan): void;
}

export class LayeredLayoutDeadline extends Error {
  constructor() {
    super("The layered layout time budget is exhausted.");
    this.name = "LayeredLayoutDeadline";
  }
}

/** One clock for preparation, every candidate, validation and finalization. */
export class LayeredLayoutBudget {
  readonly now: () => number;
  readonly deadline: number;
  readonly duration: number;
  constructor(readonly runtime: LayeredLayoutRuntime = {}) {
    this.now = runtime.now ?? (() => performance.now());
    this.duration = Math.min(
      LAYERED_LAYOUT_BUDGET_MS,
      Math.max(0, runtime.budgetMs ?? LAYERED_LAYOUT_BUDGET_MS),
    );
    if (!Number.isFinite(this.duration))
      throw new RangeError("The layered layout budget must be finite.");
    this.deadline = this.now() + this.duration;
  }
  check = (): void => {
    if (this.runtime.signal?.aborted)
      throw Object.assign(new Error("Layout was cancelled."), { name: "AbortError" });
    if (this.now() >= this.deadline) throw new LayeredLayoutDeadline();
  };
}

export function layeredLayoutAtDeadline(
  plan?: LayoutPlan,
  budgetMs = LAYERED_LAYOUT_BUDGET_MS,
): LayoutPlan {
  const duration = budgetMs >= 1000 ? `${budgetMs / 1000}-second` : `${budgetMs}-millisecond`;
  const outcome = plan
    ? plan.operations.length
      ? "The best fully verified layered arrangement is ready to apply."
      : "The current layered arrangement was fully verified and needs no changes."
    : "No complete layered arrangement could be verified. The current view is unchanged; try a smaller selection.";
  return {
    ...plan,
    operations: plan?.operations ?? [],
    nodeCount: plan?.nodeCount ?? 0,
    edgeCount: plan?.edgeCount ?? 0,
    warnings: [
      ...new Set([
        ...(plan?.warnings ?? []),
        `The ${duration} layout budget was reached. ${outcome}`,
      ]),
    ],
    ...(plan?.layeredRefinement
      ? { layeredRefinement: { ...plan.layeredRefinement, stopReason: "budget" as const } }
      : {}),
  };
}
