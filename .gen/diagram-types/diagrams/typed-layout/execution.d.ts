import type { EdgeLengthSummary } from "../layered-layout/metrics.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import type { LayerSpanQuality, RouteQuality } from "./route-quality.js";
/** One budget for placement, routing, verification, and every refinement pass. */
export declare const TYPED_LAYOUT_BUDGET_MS = 5000;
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
export declare class TypedLayoutDeadline extends Error {
    constructor();
}
export declare class TypedLayoutBudget {
    readonly runtime: TypedLayoutRuntime;
    readonly now: () => number;
    readonly started: number;
    readonly deadline: number;
    readonly duration: number;
    constructor(runtime?: TypedLayoutRuntime);
    get elapsed(): number;
    stopped: () => boolean;
    check: () => void;
    yield(): Promise<void>;
}
/** A watchdog can always return the last fully verified plan, never a partial pass. */
export declare function typedLayoutAtDeadline(plan?: SchematicLayoutPlan, budgetMs?: number): SchematicLayoutPlan;
