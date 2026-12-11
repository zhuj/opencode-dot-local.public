import type { EstimationTree, EstimationTreeNode } from "../subsystems/estimation/contracts.ts";
import type { Bounds } from "./contracts.js";
export interface EstimationPlacement extends Bounds {
    id: string;
    parentId: string | null;
    side: "left" | "right" | "center";
    depth: number;
}
export interface EstimationLayout {
    nodes: EstimationPlacement[];
    roots: string[];
    order: string[];
    bounds: Bounds;
}
export interface EstimationLayoutOptions {
    /** View membership and transient visibility, not the scope used for calculation. */
    visibleIds?: ReadonlySet<string>;
    collapsed?: ReadonlySet<string>;
}
export declare function estimationNodeSize(node: Pick<EstimationTreeNode, "kind" | "label">): {
    width: number;
    height: number;
};
/** A deterministic, iterative two-sided mind map. It never changes saved graph geometry. */
export declare function layoutEstimationTree(tree: EstimationTree, options?: EstimationLayoutOptions): EstimationLayout;
