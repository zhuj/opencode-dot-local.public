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
