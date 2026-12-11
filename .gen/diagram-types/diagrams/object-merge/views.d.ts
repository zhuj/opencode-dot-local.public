import type { EdgeGeometry, ModelDocument } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergePlan, ObjectMergeResolutions } from "./contracts.js";
export declare function clearChangedRoute<T extends EdgeGeometry>(edge: T): T;
/** Opposing durable inclusion/exclusion intentions must not acquire an arbitrary winner. */
export declare function resolveMergedMembershipIntent(before: ModelDocument, after: ModelDocument, entityAliases: Record<string, string>, resolutions: ObjectMergeResolutions, conflicts: ObjectMergeConflict[]): void;
/** Repair all saved occurrences, including derived views, without evaluating any source query. */
export declare function repairMergedViews(before: ModelDocument, after: ModelDocument, entityAliases: Record<string, string>, relationshipAliases: Record<string, string | null>): ObjectMergePlan["occurrenceAliases"];
