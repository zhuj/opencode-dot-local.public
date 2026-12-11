export { mergedIdentityAliases, resolveEntityAlias, resolveRelationshipAlias } from "./aliases.js";
export type * from "./contracts.js";
export {
  canonicalObjectType,
  equivalenceClasses,
  equivalenceRelationshipTypes,
} from "./equivalence.js";
export { nativeMergeEntity, nativeMergeRelationship, objectMergeOperations } from "./operations.js";
export { planEquivalenceChange, planObjectMerge } from "./planner.js";
export {
  equivalenceChangeRequestSchema,
  identityAliasesSchema,
  objectMergeRequestSchema,
  objectMergeResolutionSchema,
} from "./schemas.js";
export { mergeConflictId, mergeJsonValues, mergeValuesEqual, stableMergeJson } from "./values.js";
