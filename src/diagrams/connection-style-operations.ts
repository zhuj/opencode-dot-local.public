import type { EdgeGeometryPatch, ModelDocument, Operation, Profile } from "./contracts.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";

/** Reset occurrence overrides for the entire view, including manually shaped connections. */
export function resetViewEdgeStyles(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  clearBends: boolean,
): Operation[] {
  const projection = projectView(document, profile, viewId);
  const source = viewId === ALL_VIEW_ID ? projection.edges : document.views[viewId].edges;
  const edges: Record<string, EdgeGeometryPatch> = {};
  for (const [id, edge] of Object.entries(source)) {
    if (clearBends) {
      if (
        edge.routing === undefined &&
        !edge.routingPoints?.length &&
        edge.routeMode === "auto" &&
        !edge.labelPlacement
      )
        continue;
      edges[id] = { routing: null, routingPoints: [], routeMode: "auto", labelPlacement: null };
    } else if (edge.routing !== undefined) {
      edges[id] = {
        routing: null,
        ...(edge.routingPoints === undefined
          ? {}
          : { routingPoints: structuredClone(edge.routingPoints) }),
      };
    }
  }
  return Object.keys(edges).length ? [{ kind: "updateViewLayout", viewId, edges }] : [];
}

/** Restore only caption inheritance, retaining placement, styling and manual routing. */
export function resetViewEdgeLabels(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): Operation[] {
  const source =
    viewId === ALL_VIEW_ID
      ? projectView(document, profile, viewId).edges
      : document.views[viewId].edges;
  const edges: Record<string, EdgeGeometryPatch> = {};
  for (const [id, edge] of Object.entries(source)) {
    if (!edge.labelAppearance?.mode) continue;
    const { mode: _mode, ...appearance } = edge.labelAppearance;
    edges[id] = { labelAppearance: Object.keys(appearance).length ? appearance : null };
  }
  return Object.keys(edges).length ? [{ kind: "updateViewLayout", viewId, edges }] : [];
}

/** Use every view default without changing bends or manual route protection. */
export function resetAllEdgeDefaults(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): Operation[] {
  const source =
    viewId === ALL_VIEW_ID
      ? projectView(document, profile, viewId).edges
      : document.views[viewId].edges;
  const edges: Record<string, EdgeGeometryPatch> = {};
  for (const [id, edge] of Object.entries(source)) {
    if (!edge.routing && !edge.labelPlacement && !edge.labelAppearance) continue;
    edges[id] = {
      ...(edge.routing ? { routing: null } : {}),
      ...(edge.labelPlacement ? { labelPlacement: null } : {}),
      ...(edge.labelAppearance ? { labelAppearance: null } : {}),
    };
  }
  return Object.keys(edges).length ? [{ kind: "updateViewLayout", viewId, edges }] : [];
}
