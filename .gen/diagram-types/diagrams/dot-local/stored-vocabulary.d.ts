import type { ModelDocument, Profile } from "../contracts.js";
type StoredTypes = Partial<Pick<ModelDocument, "entities" | "relationships">>;
type ReservedTypes = {
    nodes: Map<string, string>;
    edges: Map<string, string>;
};
/** Keep the vocabulary of explicitly stored instances without promoting the whole archive
 * to a catalog of mounted sources. Historical IDs and origins are never reused by plugins. */
export declare function retainStoredVocabulary(live: Profile, history: Profile, document: StoredTypes, reserved: ReservedTypes): Profile;
export {};
