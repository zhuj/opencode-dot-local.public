import type { ObjectMutationChange } from "../../../lib/mutation-types.ts";
import type { ObjectFacade, StoredObject } from "../../../lib/types.ts";
export declare function hasTaskContract(object: unknown): boolean;
export declare function workParentId(object: unknown): string | undefined;
/** Application-level guard used inside the storage engine's existing mutation lock. */
export declare function guardTaskMutation(facade: ObjectFacade, type: string, current: StoredObject | null, change: ObjectMutationChange, signal?: AbortSignal): Promise<ObjectMutationChange>;
