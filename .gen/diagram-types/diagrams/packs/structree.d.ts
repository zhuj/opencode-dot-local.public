import type { Profile, TypeOrigin } from "../contracts.js";
export { structreeDefinitions, structreeProfile } from "../dot-local/catalog.js";
export declare const LEGACY_STRUCTREE_SYSTEM_ID = "structree";
/** Compatibility schema for persisted diagram objects and their system pins. */
export declare const legacyStructreeProfile: Profile;
export declare function isLegacyStructreeType(type: TypeOrigin | undefined): boolean;
