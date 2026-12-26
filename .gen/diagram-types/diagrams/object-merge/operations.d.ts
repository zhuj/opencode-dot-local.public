import type { Entity, ModelDocument, Operation, Profile, Relationship } from "../contracts.js";
export declare const nativeMergeEntity: (entity: Entity, profile: Profile) => boolean;
export declare const nativeMergeRelationship: (edge: Relationship, profile: Profile) => boolean;
/** Exact authored subset. Native source mutations are owned by the separately prepared adapter. */
export declare function objectMergeOperations(before: ModelDocument, after: ModelDocument, profile: Profile): Operation[];
