import type { Profile } from "../contracts.js";
export * from "../../subsystems/estimation/vocabulary.ts";
export declare const estimationProfile: Profile;
export declare function estimationViewType(profile: Profile): string | undefined;
export declare function isEstimationView(profile: Profile, viewTypeId: string | undefined): boolean;
