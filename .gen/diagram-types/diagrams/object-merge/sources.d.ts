import type { ModelDocument, Profile } from "../contracts.js";
import type { ObjectMergeChange, ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
/** Recompile declared anchors. Arbitrary query text never undergoes string replacement. */
export declare function repairMergedSources(document: ModelDocument, profile: Profile, entityAliases: Record<string, string>, relationshipAliases: Record<string, string | null>, resolutions: ObjectMergeResolutions, conflicts: ObjectMergeConflict[], changes: ObjectMergeChange[]): void;
