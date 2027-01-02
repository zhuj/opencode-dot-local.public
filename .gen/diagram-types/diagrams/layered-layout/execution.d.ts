import type { LayoutPlan } from "../layout.js";
export declare const LAYERED_LAYOUT_BUDGET_MS = 5000;
export interface LayeredLayoutRuntime {
    now?(): number;
    budgetMs?: number;
    signal?: AbortSignal;
    /** Only complete, geometry-verified plans are published to a worker watchdog. */
    checkpoint?(plan: LayoutPlan): void;
}
export declare class LayeredLayoutDeadline extends Error {
    constructor();
}
/** One clock for preparation, every candidate, validation and finalization. */
export declare class LayeredLayoutBudget {
    readonly runtime: LayeredLayoutRuntime;
    readonly now: () => number;
    readonly deadline: number;
    readonly duration: number;
    constructor(runtime?: LayeredLayoutRuntime);
    check: () => void;
}
export declare function layeredLayoutAtDeadline(plan?: LayoutPlan, budgetMs?: number): LayoutPlan;
