import type { Profile, ViewType } from "../contracts.js";
export declare const safeLegacyViewAliases: Readonly<Record<string, string>>;
export declare function safeUnifiedViewTypes(profile: Profile, nodeAliases: Readonly<Record<string, string>>): ViewType[];
