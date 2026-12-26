import type { ModelDocument, Profile, Relationship } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
export declare function preserveNativeRelationshipAnnotations(before: ModelDocument, after: ModelDocument, aliases: Record<string, string | null>, resolutions: ObjectMergeResolutions, conflicts: ObjectMergeConflict[]): void;
export declare function rewireMergedRelationships(before: ModelDocument, after: ModelDocument, profile: Profile, entityAliases: Record<string, string>, aliases: Record<string, string | null>, resolutions: ObjectMergeResolutions, conflicts: ObjectMergeConflict[], nativePrepared?: boolean): void;
export declare function relationshipChanged(before: Relationship | undefined, after: Relationship): boolean;
