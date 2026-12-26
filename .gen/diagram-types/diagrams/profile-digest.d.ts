import type { Profile } from "./contracts.js";
/** Stable rule identity for profile discovery, independent of model storage. */
export declare function profileDigest(profile: Profile): string;
