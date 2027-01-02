import type { Profile } from "../contracts.js";
export * from "../../subsystems/progress/planning/vocabulary.ts";
export declare const planningProfile: Profile;
export declare const planningViewType: (profile: Profile) => string | undefined;
export declare const isPlanningView: (profile: Profile, id: string | undefined) => boolean;
