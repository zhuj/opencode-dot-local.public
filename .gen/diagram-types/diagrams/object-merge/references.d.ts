import type { ModelDocument, Profile } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
/** The universal relationship-object pointer is a declared reference, unlike arbitrary metadata. */
export declare function repairRelationshipObjectReferences(document: ModelDocument, profile: Profile, entityAliases: Record<string, string>, relationshipAliases: Record<string, string | null>, resolutions: ObjectMergeResolutions, conflicts: ObjectMergeConflict[]): void;
