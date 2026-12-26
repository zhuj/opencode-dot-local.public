import { type ConnectionLayoutPreferences, type DiagramDisplayOptions, type LayerLayoutPreferences, type LayoutDirection, type ModelDocument, type Operation, type Profile } from "./contracts.js";
import { type LayeredLayoutRuntime } from "./layered-layout/execution.js";
import { type EdgeLengthSummary } from "./layered-layout/metrics.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
interface PositionLayoutOptions extends ConnectionLayoutPreferences {
    direction: LayoutDirection;
    /** Occurrence IDs used as presentation roots; semantic relationships never change. */
    rootIds?: string[];
    spacing: number;
    nodeIds?: string[];
    /** Preserve saved pins only when explicitly requested. */
    respectPins?: boolean;
    /** Preserve authored bends and their endpoints only when explicitly requested. */
    preserveManualRoutes?: boolean;
    /** Clear bends and shape overrides on scoped incident edges, restoring automatic View default geometry. */
    resetRoutes?: boolean;
    /** Global editor presentation used only for this calculation; never saved in the view. */
    display?: DiagramDisplayOptions;
}
export interface BasicLayoutOptions extends PositionLayoutOptions {
    algorithm: "layered" | "radial" | "grid" | "circle";
}
export interface EnhancedLayeredLayoutOptions extends PositionLayoutOptions, LayerLayoutPreferences {
    algorithm: "layered-enhanced";
}
export type LayoutOptions = BasicLayoutOptions | EnhancedLayeredLayoutOptions;
export interface LayoutPlan {
    operations: Operation[];
    nodeCount: number;
    edgeCount: number;
    warnings: string[];
    layeredRefinement?: {
        iterations: number;
        improvements: number;
        stopReason: "converged" | "budget";
        maxLayerSpan: number;
        wrappedLayers: number;
        edgeLengthBasis: "adjacent-layer-center-estimate";
        edgeLengths: EdgeLengthSummary;
    };
}
export declare const MIN_LAYOUT_SPACING = 1;
export declare const MAX_LAYOUT_SPACING = 400;
/** Plan one view-local change. Empty operations indicate a no-op or a warning that blocks application. */
export declare function planViewLayout(document: ModelDocument, profile: Profile, viewId: string, options: LayoutOptions, onProgress?: LayoutProgressReporter, runtime?: LayeredLayoutRuntime): LayoutPlan;
export {};
