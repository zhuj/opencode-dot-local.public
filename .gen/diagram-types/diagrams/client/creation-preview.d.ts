import type { EstimationTree } from "../../subsystems/estimation/contracts.ts";
import type { Bounds, Entity, ModelSnapshot, Operation, Profile } from "../contracts.js";
/** Preview state never advances a model revision, a checksum, or undo history. */
export type CreationState = "saving" | "confirmed" | "failed" | "uncertain";
export interface CreationCounts {
    saving: number;
    failed: number;
    uncertain: number;
}
export interface CreationPreviewHandle {
    confirm(snapshot: ModelSnapshot): void;
    fail(error: unknown, sent: boolean): void;
    cancel(): void;
}
export interface CreationNode {
    entity: Entity;
    occurrenceId: string;
    bounds: Bounds;
}
export declare function creationFailure(error: unknown, sent: boolean): CreationState;
export declare function creationMessage(state: CreationState): string;
export declare function creationCounts(states: Iterable<CreationState>): CreationCounts;
/** Only new placements are previewed; existing canonical objects stay untouched. */
export declare function creationNodes(operations: readonly Operation[], base: ModelSnapshot, profile: Profile, viewId: string): CreationNode[];
/** Layer only new estimation nodes over the already cached semantic tree. */
export declare function previewEstimationTree(tree: EstimationTree, operations: readonly Operation[], profile: Profile, scoped: boolean): EstimationTree;
