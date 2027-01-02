import type { ObjectMutationChange } from "../../lib/mutation-types.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
export declare const isSafeObservationType: (facade: ObjectFacade, type: string) => boolean;
export declare function requireNewSafeObservation(): never;
export declare function readObservationObjective(facade: ObjectFacade, id: string, expectedChecksum: string, signal?: AbortSignal): Promise<{
    unit: string;
    value: number;
    direction?: "at-least" | "at-most" | "equal" | undefined;
}>;
/** Runs inside the source writer lock for any application route that creates an observation. */
export declare function guardSafeObservation(facade: ObjectFacade, current: StoredObject | null, change: ObjectMutationChange, signal?: AbortSignal): Promise<void>;
