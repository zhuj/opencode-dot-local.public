import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
/**
 * Source editors use the same intent owner rules as progress_intent_refs, under
 * their existing source mutation lock. Unchanged historical references remain
 * readable/repairable when an unrelated work field changes.
 */
export declare function guardSourceIntentChange(facade: ObjectFacade, type: string, current: StoredObject | null, candidate: unknown, signal?: AbortSignal): Promise<unknown>;
