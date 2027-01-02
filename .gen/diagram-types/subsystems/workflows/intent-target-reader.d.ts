import type { ObjectFacade } from "../../lib/types.ts";
import type { WorkIntentReference } from "./contracts.ts";
import type { IntentReferenceInspection } from "./traceability.ts";
export interface ModeledIntentSource {
    type: string;
    id: string;
    title: string;
    path: string;
    checksum: string;
    partial?: boolean;
    retired?: boolean;
    viewTypeId?: string;
    renderer?: string;
    memberReferences?: readonly string[];
    membershipFingerprint?: string;
}
export type ModeledIntentReader = (reference: WorkIntentReference, signal?: AbortSignal) => Promise<ModeledIntentSource>;
/** Host-supplied scoped source reader. A tool cannot choose roots or bypass an owner. */
export declare function registerModeledIntentReader(facade: ObjectFacade, reader: ModeledIntentReader): void;
export declare function readModeledIntentTarget(facade: ObjectFacade, reference: WorkIntentReference, signal?: AbortSignal): Promise<IntentReferenceInspection>;
