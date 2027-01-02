import type { ModelDocument, Operation, Profile, ViewProjection } from "../contracts.js";
/** Pure preview: apply the same per-view geometry fields as a saved operation,
 * without executing domain commands or changing semantic objects. */
export declare function previewLayoutDocument(model: ModelDocument, profile: Profile, view: ViewProjection, operations: readonly Operation[]): ModelDocument;
