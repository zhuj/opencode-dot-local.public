import { type ModelDocument, type Profile } from "../contracts.js";
import type { EquivalenceChangeRequest, ObjectMergeOptions, ObjectMergePlan, ObjectMergeRequest } from "./contracts.js";
/** Build an immutable, fully reviewed semantic consolidation. No query execution or storage writes occur. */
export declare function planObjectMerge(document: ModelDocument, profile: Profile, input: ObjectMergeRequest, options?: ObjectMergeOptions): ObjectMergePlan;
export declare function planEquivalenceChange(document: ModelDocument, profile: Profile, input: EquivalenceChangeRequest): ObjectMergePlan;
