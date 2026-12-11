import type { ModelDocument, Profile } from "../contracts.js";
/** Historical rendering resolves everything from the captured payload. No live lookup or source evaluation. */
export declare function historicalCanvas(model: ModelDocument, profile: Profile, preferredViewId?: string): HTMLElement;
