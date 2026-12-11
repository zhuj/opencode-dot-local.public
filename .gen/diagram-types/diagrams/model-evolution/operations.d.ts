import { type ModelDocument, type Operation, type Profile } from "../contracts.js";
/** Authoritative semantic adapters own native facts; no generic source writes are synthesized. */
export declare function assertAuthoredOperations(document: ModelDocument, profile: Profile, operations: Operation[]): void;
export declare function documentOperations(before: ModelDocument, after: ModelDocument, profile: Profile): Operation[];
