import type { ModelSnapshot, Operation } from "../contracts.js";
/** IDs affected by a pending deletion; the authoritative model is never mutated. */
export interface DeletionTargets {
    entityIds: Set<string>;
    relationshipIds: Set<string>;
    nodeIds: Set<string>;
    edgeIds: Set<string>;
}
export declare function deletionTargets(operations: readonly Operation[], base: ModelSnapshot, viewId: string): DeletionTargets;
export declare function deletionPresent(targets: DeletionTargets, next: ModelSnapshot, viewId: string): boolean;
