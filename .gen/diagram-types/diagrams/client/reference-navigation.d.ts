import type { ModelDocument } from "../contracts.js";
import { type ViewReferenceAddress } from "../view-references.js";
import type { ModelObservation } from "./profile-load.js";
/** An explicit reference never inherits the current/default model or view. */
export declare function referenceNavigationAddress(modelId?: string, viewId?: string): ViewReferenceAddress;
export declare function assertReferencedView(document: Pick<ModelDocument, "id" | "views">, address: ViewReferenceAddress): void;
/** Read the canonical target once, even if an older cache still contains it.
 * A superseded request cannot navigate or report an obsolete failure. */
export declare function readReferencedModel<T extends ModelObservation>(address: ViewReferenceAddress, read: (modelId: string) => Promise<T>, isCurrent?: () => boolean): Promise<T | undefined>;
