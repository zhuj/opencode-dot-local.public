import type { ObjectMutationRequest, ObjectMutationResult } from "../../lib/mutation-types.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { type ObjectLifecycleAction } from "./object-lifecycle.ts";
export interface WorkflowMutationRequest extends ObjectMutationRequest {
    readonly claimToken?: string;
}
interface ObjectLifecycleRequest {
    readonly type: string;
    readonly id: string;
    readonly expectedChecksum: string;
    readonly action: Exclude<ObjectLifecycleAction, "delete">;
}
export declare function mutateObjectLifecycle(facade: ObjectFacade, { type, id, expectedChecksum, action }: ObjectLifecycleRequest, signal?: AbortSignal): Promise<StoredObject>;
export declare function mutateObjectLifecycleWithReceipt(facade: ObjectFacade, request: ObjectLifecycleRequest & {
    readonly requestId?: string;
}, signal?: AbortSignal): Promise<{
    readonly receipt: ObjectMutationResult["receipt"];
    readonly result: StoredObject;
}>;
/** Only collection can turn a guarded lifecycle tombstone into an actual unlink. */
export declare function purgeDeletedObject(facade: ObjectFacade, request: {
    readonly type: string;
    readonly id: string;
    readonly expectedChecksum: string;
    readonly cutoff: number;
}, signal?: AbortSignal): Promise<void>;
export declare function assertWorkflowClaim(facade: ObjectFacade, current: StoredObject | null, token?: string): void;
/** All application writes use the same source lock; claims fence every supported mutation route. */
export declare function mutateWorkflow(facade: ObjectFacade, request: WorkflowMutationRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
/** Validate the same application policy for a prepared multi-source transaction.
 * The caller must hold the native source lease and bind the observed checksums.
 * A frozen timestamp lets lifecycle disposal remain part of the exact reviewed plan.
 */
export declare function guardWorkflowMutation(facade: ObjectFacade, request: WorkflowMutationRequest, current: StoredObject | null, signal?: AbortSignal, now?: Date): Promise<import("../../lib/mutation-types.ts").ObjectMutationChange>;
/** Coordination is an application operation, never a general-purpose metadata convention. */
export declare function mutateClaim(facade: ObjectFacade, request: ObjectMutationRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function withWorkflowGuards<T extends ObjectFacade>(facade: T): T;
export {};
