import type { ModelDocument, Operation, Profile } from "./contracts.js";
/** Reset occurrence overrides for the entire view, including manually shaped connections. */
export declare function resetViewEdgeStyles(document: ModelDocument, profile: Profile, viewId: string, clearBends: boolean): Operation[];
