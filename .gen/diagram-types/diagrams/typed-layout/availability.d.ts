import type { Profile } from "../contracts.js";
import type { TypedViewLayout } from "./contracts.js";
/** Origin metadata, not namespace guessing, decides which subsystem owns a view. */
export declare function typedLayoutsForView(profile: Profile, viewTypeId: string): TypedViewLayout[];
