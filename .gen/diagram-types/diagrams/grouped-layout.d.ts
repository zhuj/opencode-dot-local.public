import type { ModelDocument, Profile } from "./contracts.js";
import type { FiniteLayoutOptions, FiniteLayoutRuntime } from "./finite-layout.js";
import type { LayoutPlan } from "./layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
export type GroupPlacementPlanner = (document: ModelDocument, profile: Profile, viewId: string, options: FiniteLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: FiniteLayoutRuntime) => Promise<LayoutPlan> | LayoutPlan;
export interface GroupedPlacementPlan extends LayoutPlan {
    groupPlacement: {
        groups: number;
        arrangedRegions: number;
        retainedRegions: number;
        retainedNodeIds: string[];
    };
}
/** These views generate rows or lanes rather than displaying saved freeform bounds. */
export declare function nonFreeformGroupLayoutRenderer(document: ModelDocument, profile: Profile, viewId: string): "table" | "matrix" | "kanban" | "swimlanes" | undefined;
/** Recheck frozen original constraints after the full router reassigns ports.
 * Existing conflicts on completely unchanged geometry remain diagnostics; they
 * do not authorize a new spill or movement of a protected frame. */
export declare function groupedPlacementProblem(original: ModelDocument, final: ModelDocument, profile: Profile, viewId: string, options: FiniteLayoutOptions): string | undefined;
/** The callback is the actual chosen algorithm in placement-only mode. No local
 * routes or intermediate checkpoints can escape this constrained composition. */
export declare function planGroupedPlacement(document: ModelDocument, profile: Profile, viewId: string, options: FiniteLayoutOptions, planPlacement: GroupPlacementPlanner, onProgress?: LayoutProgressReporter, runtime?: FiniteLayoutRuntime): Promise<GroupedPlacementPlan>;
