import type { ModelDocument } from "../contracts.js";
import { DYNAMIC_VIEW_LABEL, DYNAMIC_VIEW_MARKER, isDynamicView } from "../view-kind.js";

export {
  DYNAMIC_VIEW_LABEL,
  DYNAMIC_VIEW_MARKER,
  isDynamicView,
  isDynamicViewReference,
} from "../view-kind.js";

/** A presentation badge, separate from the authored name and source properties. */
export function dynamicViewMarker(): HTMLSpanElement {
  const marker = document.createElement("span");
  marker.className = "dynamic-view-marker";
  marker.textContent = DYNAMIC_VIEW_MARKER;
  marker.setAttribute("role", "img");
  marker.setAttribute("aria-label", DYNAMIC_VIEW_LABEL);
  marker.title = DYNAMIC_VIEW_LABEL;
  return marker;
}

export function viewAccessibleLabel(name: string, dynamic: boolean): string {
  return dynamic ? `${name}, ${DYNAMIC_VIEW_LABEL}` : name;
}

/** Keep actionable layout warnings without reporting dynamic membership totals. */
export function layoutWarningsForView(
  document: Pick<ModelDocument, "views">,
  viewId: string,
  warnings: readonly string[],
  filtered = false,
): string[] {
  if (!filtered && !isDynamicView(document, viewId)) return [...warnings];
  return warnings.map((warning) =>
    warning
      .replace(
        /^\d+ manual (?:route keeps its|routes keep their) saved bends/,
        "Manual routes keep their saved bends",
      )
      .replace(/^\d+ manual routes? preserved;/, "Manual routes preserved;")
      .replace(
        /^Arrangement left \d+ connections? without a clear corridor\./,
        "The arrangement left connections without a clear corridor.",
      ),
  );
}
