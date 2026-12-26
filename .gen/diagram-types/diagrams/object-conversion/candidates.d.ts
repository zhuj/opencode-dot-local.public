import type { Entity, NodeType, Profile } from "../contracts.js";
export declare function isConceptType(type: NodeType | undefined, profile: Pick<Profile, "id">): boolean;
export declare function conceptType(profile: Profile): NodeType | undefined;
export declare function objectConversionTargets(profile: Profile): NodeType[];
/** Endpoint compatibility is a candidate filter; complete graph and port constraints are validated by the plan. */
export declare function objectConversionRelationshipCandidates(profile: Profile, source: Entity, target: Entity): string[];
