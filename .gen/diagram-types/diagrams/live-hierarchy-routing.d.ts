import type { ConnectionLayoutPreferences, DiagramDisplayOptions, LayoutDirection, ModelDocument, Profile } from "./contracts.js";
import type { LayoutPlan } from "./layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
export declare const LIVE_HIERARCHY_ROUTING_BUDGET_MS = 3000;
export interface LiveHierarchyRoutingQuality {
    crossings: number;
    overlaps: number;
    spacingViolations: number;
    obstacleViolations: number;
    selfIntersections: number;
    invalidRoutes: number;
    /** False when routing or the complete displayed-route assessment was interrupted. */
    complete: boolean;
    preservedManualEdges: number;
    failedEdges: number;
}
export interface LiveHierarchyRoutingPlan extends LayoutPlan {
    liveRouting: LiveHierarchyRoutingQuality;
}
export interface LiveHierarchyRoutingOptions extends ConnectionLayoutPreferences {
    respectPins?: boolean;
    preserveManualRoutes?: boolean;
    direction: LayoutDirection;
    spacing: number;
    display?: DiagramDisplayOptions;
}
export interface LiveHierarchyRoutingRuntime {
    budgetMs?: number;
    signal?: AbortSignal;
    now?(): number;
}
/**
 * Complete-view, geometry-only routing after live node placement. All searches
 * and measurements share one deadline; explicitly protected routes and all node
 * bounds remain unchanged. The quality report includes preserved and failed/retained paths.
 */
export declare function planLiveHierarchyRoutes(document: ModelDocument, profile: Profile, viewId: string, options: LiveHierarchyRoutingOptions, onProgress?: LayoutProgressReporter, runtime?: LiveHierarchyRoutingRuntime): Promise<LiveHierarchyRoutingPlan>;
