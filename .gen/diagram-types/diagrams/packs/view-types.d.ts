import type { Profile, ViewType } from "../contracts.js";
export declare const ALL_VIEW_ID = "@all";
export declare const GENERAL_VIEW_TYPE_ID = "general";
export declare function archimateViewTypes(profile: Profile): ViewType[];
export declare function safeViewTypes(profile: Profile, aiNative?: boolean): ViewType[];
