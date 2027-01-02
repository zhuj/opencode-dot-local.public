import type { AllViewLayout, Diagnostic, DiagramView, Entity, Profile, Relationship } from "./contracts.js";
export { isRelationObjectId, isRelationObjectType, relationObjectId, relationObjectSourceId, } from "./relation-object-identity.js";
type RelationObjectSources = {
    readonly relationships: Readonly<Record<string, Relationship>>;
    readonly entities: Readonly<Record<string, Entity>>;
    readonly profile: Pick<Profile, "id" | "nodeTypes" | "edgeTypes">;
};
/** Resolve only explicitly used, absent pointers; unrelated edits do not scan or expand edges. */
export declare function projectRequestedRelationObjects(input: RelationObjectSources, objectIds: readonly string[]): Entity[];
/**
 * A relationship may be the endpoint of another relationship. Its node shape is
 * a read projection of that edge's identity, emitted only when referenced or placed.
 * Cyclic references are finite: IDs are computed directly, never recursively.
 * Unavailable backing edges propagate through dependants without fabricating objects.
 */
export declare function projectRelationObjects(input: RelationObjectSources & {
    readonly views?: Readonly<Record<string, Pick<DiagramView, "nodes">>>;
    readonly allLayout?: Pick<AllViewLayout, "nodes" | "nodeHints">;
    /** Guarded write preparation may request an endpoint before its first link exists. */
    readonly requestedRelationshipIds?: readonly string[];
}): {
    entities: Entity[];
    issues: Diagnostic[];
    unavailableRelationshipIds: string[];
};
