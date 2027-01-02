import type { DiagramView, ModelDocument } from "./contracts.js";
/** Expand a pasted/duplicated label join to include the edge appearance it joins. */
export declare function includeEdgeLabelDependencies(document: ModelDocument, view: DiagramView, nodeIds: Set<string>): void;
/**
 * Removing a backing appearance also hides its label joins and their incident
 * links. Compute after the entire edit, so reconnect's remove/add pair retains
 * all joins. Invalid newly-authored references remain for validation to reject.
 */
export declare function removedEdgeLabelOccurrences(previous: DiagramView | undefined, view: DiagramView): {
    nodeIds: string[];
    edgeIds: string[];
};
