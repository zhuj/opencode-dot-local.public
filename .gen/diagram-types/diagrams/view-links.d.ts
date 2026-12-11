import type { ModelDocument, Profile } from "./contracts.js";
export interface MissingViewRelationship {
    relationshipId: string;
    sourceOccurrenceId: string;
    targetOccurrenceId: string;
    eligible: boolean;
    reason?: string;
}
/** Find unplaced model relationships between the visible nodes of an ordinary view. */
export declare function missingViewRelationships(document: ModelDocument, profile: Profile, viewId: string): MissingViewRelationship[];
