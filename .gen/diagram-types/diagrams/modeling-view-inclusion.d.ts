import type { EdgeOccurrence, Entity, ModelDocument, Operation, Profile } from "./contracts.js";
/** Canonical writes may cross a view's boundary; only eligible appearances follow them. */
export declare function modelingViewInclusion(document: Pick<ModelDocument, "entities" | "relationships">, profile: Profile, input: {
    viewId: string;
    viewTypeId?: string;
    entityIds: readonly string[];
    relationshipIds?: readonly string[];
    operations?: readonly Operation[];
    projectedEntities?: readonly Entity[];
    edgeOccurrences?: readonly EdgeOccurrence[];
}): Operation[];
