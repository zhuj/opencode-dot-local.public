import type { DiagramDisplayOptions, ModelDocument, Profile, ViewProjection } from "./contracts.js";
import type { LayoutPlan } from "./layout.js";
export interface EdgeLabelLayoutInput {
    document: ModelDocument;
    view: ViewProjection;
    bindings: Map<string, string>;
    dependentEdges: Set<string>;
}
export interface EdgeLabelLayoutOptions {
    nodeIds?: string[];
    rootIds?: string[];
    preserveManualRoutes?: boolean;
    resetRoutes?: boolean;
    routeEdges?: boolean;
    operation?: "arrange-route" | "route-only";
    display?: DiagramDisplayOptions;
}
/** A layout planner works on real cards; label anchors are derived afterwards. */
export declare function edgeLabelLayoutInput(document: ModelDocument, profile: Profile, viewId: string): EdgeLabelLayoutInput | undefined;
/** Keep manual dependent endpoints and the routes that define them fixed. */
export declare function edgeLabelLayoutOptions<T extends EdgeLabelLayoutOptions>(input: EdgeLabelLayoutInput, options: T): T;
/**
 * Finish with the original view membership. The main router never treats a
 * label as a card or reroutes a backing edge around its own attachment.
 */
export declare function finishEdgeLabelLayout<T extends LayoutPlan>(document: ModelDocument, profile: Profile, input: EdgeLabelLayoutInput, plan: T, options: EdgeLabelLayoutOptions): T;
