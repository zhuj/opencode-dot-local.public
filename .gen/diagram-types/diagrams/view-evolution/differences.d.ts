import type { DiagramView, ModelDocument, Profile } from "../contracts.js";
import type { ViewReconciliationCounts, ViewReconciliationDifference } from "./contracts.js";
export declare const emptyReconciliationCounts: () => ViewReconciliationCounts;
export declare function describeViewDifferences(document: ModelDocument, profile: Profile, before: DiagramView, after: DiagramView): {
    differences: ViewReconciliationDifference[];
    counts: ViewReconciliationCounts;
};
