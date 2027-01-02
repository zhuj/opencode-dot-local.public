import type { EdgeLengthSummary } from "../layered-layout/metrics.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import type { LayerSpanQuality, RouteQuality } from "./route-quality.js";

/** One budget for placement, routing, verification, and every refinement pass. */
export const TYPED_LAYOUT_BUDGET_MS = 5_000;

export type TypedLayoutStopReason = "quality" | "converged" | "budget" | "positions-only";
/** Placement-only estimates are not a claim of obstacle-free or final routed geometry. */
export interface TypedPlacementQuality {
  edgeLengthBasis: "center-and-retained-route-estimate";
  edgeLengths: EdgeLengthSummary;
  layerSpan?: LayerSpanQuality;
}
export interface TypedLayoutRefinementStats {
  budgetMs: number;
  elapsedMs: number;
  iterations: number;
  improvements: number;
  stopReason: TypedLayoutStopReason;
  qualityBefore?: RouteQuality;
  qualityAfter?: RouteQuality;
  placementBefore?: TypedPlacementQuality;
  placementAfter?: TypedPlacementQuality;
}

/** Internal, non-persisted controls shared by direct calls and disposable workers. */
export interface TypedLayoutRuntime {
  now?(): number;
  budgetMs?: number;
  signal?: AbortSignal;
  checkpoint?(plan: SchematicLayoutPlan): void;
  yield?(): Promise<void>;
}

export class TypedLayoutDeadline extends Error {
  constructor() {
    super("The typed layout time budget is exhausted.");
    this.name = "TypedLayoutDeadline";
  }
}

export class TypedLayoutBudget {
  readonly now: () => number;
  readonly started: number;
  readonly deadline: number;
  readonly duration: number;
  constructor(readonly runtime: TypedLayoutRuntime = {}) {
    this.now = runtime.now ?? (() => performance.now());
    this.started = this.now();
    this.duration = Math.min(
      TYPED_LAYOUT_BUDGET_MS,
      Math.max(0, runtime.budgetMs ?? TYPED_LAYOUT_BUDGET_MS),
    );
    if (!Number.isFinite(this.duration))
      throw new RangeError("The typed layout budget must be finite.");
    this.deadline = this.started + this.duration;
  }
  get elapsed(): number {
    return Math.max(0, this.now() - this.started);
  }
  stopped = (): boolean => {
    if (this.runtime.signal?.aborted)
      throw Object.assign(new Error("Layout was cancelled."), { name: "AbortError" });
    return this.now() >= this.deadline;
  };
  check = (): void => {
    if (this.stopped()) throw new TypedLayoutDeadline();
  };
  async yield(): Promise<void> {
    this.check();
    await (this.runtime.yield?.() ?? new Promise<void>((resolve) => setTimeout(resolve, 0)));
    this.check();
  }
}

/** A watchdog can always return the last fully verified plan, never a partial pass. */
export function typedLayoutAtDeadline(
  plan?: SchematicLayoutPlan,
  budgetMs = TYPED_LAYOUT_BUDGET_MS,
): SchematicLayoutPlan {
  const previous = plan?.stats.typedRefinement;
  return {
    operations: plan?.operations ?? [],
    nodeCount: plan?.nodeCount ?? 0,
    edgeCount: plan?.edgeCount ?? 0,
    warnings: [
      ...new Set([
        ...(plan?.warnings ?? []),
        plan?.operations.length
          ? "The 5-second layout budget was reached. The best fully verified arrangement is ready to apply."
          : "The layout budget ended before a complete improvement could be verified. The current view is unchanged; try a smaller selection or more spacing.",
      ]),
    ],
    stats: {
      ...plan?.stats,
      selectedNodes: plan?.stats.selectedNodes ?? 0,
      movedNodes: plan?.stats.movedNodes ?? 0,
      routedEdges: plan?.stats.routedEdges ?? 0,
      preservedManualEdges: plan?.stats.preservedManualEdges ?? 0,
      failedEdges: plan?.stats.failedEdges ?? 0,
      elkUsed: plan?.stats.elkUsed ?? false,
      libavoidUsed: plan?.stats.libavoidUsed ?? false,
      typedRefinement: {
        ...previous,
        budgetMs,
        elapsedMs: budgetMs,
        iterations: previous?.iterations ?? 0,
        improvements: previous?.improvements ?? 0,
        stopReason: "budget",
      },
    },
  };
}
