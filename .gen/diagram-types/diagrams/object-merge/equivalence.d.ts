import { type Entity, type ModelDocument, type Profile } from "../contracts.js";
import type { CanonicalObjectType, EquivalenceClass, EquivalenceOptions } from "./contracts.js";
export declare function canonicalObjectType(document: ModelDocument, profile: Profile, entity: Entity): CanonicalObjectType;
export declare function equivalenceRelationshipTypes(profile: Profile): Set<string>;
export declare class EquivalenceComponents {
    private parents;
    constructor(ids: readonly string[]);
    find(id: string): string;
    join(a: string, b: string): boolean;
}
export declare function equivalenceClasses(document: ModelDocument, profile: Profile, options?: EquivalenceOptions): EquivalenceClass[];
