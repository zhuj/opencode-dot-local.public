import type { ModelDocument, Operation, Profile } from "./contracts.js";
/** Reset occurrence overrides for the entire view, including manually shaped connections. */
export declare function resetViewEdgeStyles(document: ModelDocument, profile: Profile, viewId: string, clearBends: boolean): Operation[];
/** Restore only caption inheritance, retaining placement, styling and manual routing. */
export declare function resetViewEdgeLabels(document: ModelDocument, profile: Profile, viewId: string): Operation[];
/** Use every view default without changing bends or manual route protection. */
export declare function resetAllEdgeDefaults(document: ModelDocument, profile: Profile, viewId: string): Operation[];
