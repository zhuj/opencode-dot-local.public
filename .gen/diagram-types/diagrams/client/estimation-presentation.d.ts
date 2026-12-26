import type { EstimationCalculation, EstimationDocument, EstimationProfile, EstimationTree, EstimationTreeNode } from "../../subsystems/estimation/contracts.ts";
import type { EstimationBranchSide } from "../estimation-view.js";
export interface EstimationPresentation {
    tree: EstimationTree;
    calculation: EstimationCalculation;
    byId: Map<string, EstimationTreeNode>;
    /** Only topology, ordering, side and measured node dimensions affect layout. */
    geometryKey: string;
}
export declare function estimationGeometryKey(tree: EstimationTree): string;
/** Derive a valid subtree from the already-built forest instead of projecting the whole model again. */
export declare function scopeEstimationTree(full: EstimationTree, document: EstimationDocument, profile: EstimationProfile, rootId: string): EstimationTree;
/** Snapshot checksums also change for unrelated General edits. Observe only estimation dependencies. */
export declare function createEstimationPresentationCache(): {
    read(document: EstimationDocument, profile: EstimationProfile, rootId?: string, branchSides?: Readonly<Record<string, EstimationBranchSide>>): {
        fullTree: EstimationTree;
        presentation: EstimationPresentation;
        generation: number;
    };
    clear(): void;
};
