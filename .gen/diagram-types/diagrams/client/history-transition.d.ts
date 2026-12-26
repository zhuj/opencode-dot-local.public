import type { ModelDocument, Operation } from "../contracts.js";
/** Apply only this transition's changed fields, preserving unrelated concurrent edits. */
export declare function historyTransitionTarget(current: ModelDocument, from: ModelDocument, to: ModelDocument, check?: boolean): ModelDocument;
/** Replace a local transition's changed values with its own authoritative normalization. */
export declare function acknowledgedHistoryTarget(before: ModelDocument, after: ModelDocument, confirmed: ModelDocument): ModelDocument;
/** Source commands materialize fields absent from their optimistic projection.
 * Record their exact authoritative transition, including removals and geometry,
 * without attributing unrelated edits already present in the send base to us. */
export declare function acknowledgedDerivedHistory(before: ModelDocument, after: ModelDocument, confirmed: ModelDocument, operations: readonly Operation[], authoritativeBefore?: ModelDocument): {
    before: ModelDocument;
    after: ModelDocument;
};
