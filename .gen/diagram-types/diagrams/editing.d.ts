import { type ModelDocument, type Operation, type Point, type Profile } from "./contracts.js";
type PasteDestination = {
    document: ModelDocument;
    viewId: string;
    profile?: Profile;
};
/** Copy the visible subgraph with explicit occurrence mappings; references retain their target identity. */
export declare function cloneSelection(document: ModelDocument, profile: Profile, viewId: string, graphSelectionIds: readonly string[], offset: Point, makeId: (prefix: string) => string, destination?: PasteDestination): {
    operations: Operation[];
    selection: string[];
};
/** Place the copied subgraph again without creating or changing any shared object. */
export declare function reuseSelection(document: ModelDocument, profile: Profile, viewId: string, graphSelectionIds: readonly string[], offset: Point, makeId: (prefix: string) => string, destination?: PasteDestination): {
    operations: Operation[];
    selection: string[];
};
/** Reverse semantic direction and explicitly retain the chosen placement of each endpoint in every saved view. */
export declare function reverseRelationships(document: ModelDocument, relationshipIds: readonly string[]): Operation[];
/** Plan a historical state transition through the same guarded commands as an ordinary edit. */
export declare function restoreOperations(current: ModelDocument, target: ModelDocument, profile: Profile): Operation[];
export {};
