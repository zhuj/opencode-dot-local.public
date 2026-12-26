import type { DiagramView, ModelDocument, NodeLayoutHint, Operation, Profile } from "./contracts.js";
export type EstimationBranchSide = NonNullable<NodeLayoutHint["branchSide"]>;
/** A tree renders one row per object; conflicting historical occurrences resolve by stable occurrence ID. */
export declare function estimationViewBranchSides(view: Pick<DiagramView, "nodes" | "nodeHints">): Record<string, EstimationBranchSide>;
/** Append presentation changes after any preceding include/create operations, preserving all other layout hints. */
export declare function withEstimationBranchSide(document: ModelDocument, profile: Profile, operations: Operation[], input: {
    nodeId: string;
    viewId?: string;
    branchSide?: unknown;
}): Operation[];
