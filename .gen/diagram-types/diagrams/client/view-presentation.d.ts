import type { ModelDocument } from "../contracts.js";
export { DYNAMIC_VIEW_LABEL, DYNAMIC_VIEW_MARKER, isDynamicView, isDynamicViewReference, } from "../view-kind.js";
/** A presentation badge, separate from the authored name and source properties. */
export declare function dynamicViewMarker(): HTMLSpanElement;
export declare function viewAccessibleLabel(name: string, dynamic: boolean): string;
/** Keep actionable layout warnings without reporting dynamic membership totals. */
export declare function layoutWarningsForView(document: Pick<ModelDocument, "views">, viewId: string, warnings: readonly string[], filtered?: boolean): string[];
