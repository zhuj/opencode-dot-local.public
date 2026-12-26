import { type ThreePointEstimate } from "../subsystems/estimation/model.ts";
import type { EstimationEdgeKind, EstimationNodeKind } from "../subsystems/estimation/vocabulary.ts";
import { type ModelDocument, type Operation, type Profile, type Properties } from "./contracts.js";
import { type EstimationBranchSide } from "./estimation-view.js";
export interface EstimationCreateInput {
    rootId: string;
    label: string;
    viewId: string;
    viewName?: string;
}
/** One guarded batch creates the root and its tree view inside an existing model. */
export declare function estimationCreateOperations(document: ModelDocument, profile: Profile, input: EstimationCreateInput): Operation[];
export interface EstimationAddInput {
    id: string;
    kind: EstimationNodeKind;
    label: string;
    parentId?: string;
    relationshipId?: string;
    properties?: Properties;
    viewId?: string;
    beforeId?: string;
    afterId?: string;
    branchSide?: EstimationBranchSide;
}
export declare function estimationAddNodeOperations(document: ModelDocument, profile: Profile, input: EstimationAddInput): Operation[];
export declare function estimationSetEstimateOperations(document: ModelDocument, profile: Profile, nodeId: string, points: ThreePointEstimate | null): Operation[];
export declare function estimationUpdateNodeOperations(document: ModelDocument, profile: Profile, input: {
    nodeId: string;
    label?: string;
    properties?: Properties;
    unsetProperties?: string[];
    viewId?: string;
    branchSide?: EstimationBranchSide;
}): Operation[];
export interface EstimationReparentInput {
    nodeId: string;
    parentId: string;
    relationshipId?: string;
    viewId?: string;
}
export declare function estimationReparentOperations(document: ModelDocument, profile: Profile, input: EstimationReparentInput): Operation[];
export declare function estimationReorderOperations(document: ModelDocument, profile: Profile, input: {
    parentId: string;
    childIds: readonly string[];
}): Operation[];
export declare function estimationLinkOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    kind: Exclude<EstimationEdgeKind, "parent-of">;
    sourceId: string;
    targetId: string;
    label?: string;
    viewId?: string;
}): Operation[];
