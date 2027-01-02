import type {
  EdgeGeometry,
  EdgeGeometryPatch,
  ModelDocument,
  NodeLayoutHint,
  Operation,
  Profile,
  ViewLayoutSettings,
  ViewProjection,
} from "../contracts.js";
import { allNodeLayout } from "../projections.js";

function edgePatch<T extends EdgeGeometry>(current: T, patch: EdgeGeometryPatch): T {
  const next = { ...current };
  for (const key of ["routingPoints", "routing", "routeMode", "labelPlacement"] as const) {
    if (patch[key] === undefined) continue;
    if (patch[key] === null) delete next[key];
    else Object.assign(next, { [key]: patch[key] });
  }
  return next;
}

/** Pure preview: apply the same per-view geometry fields as a saved operation,
 * without executing domain commands or changing semantic objects. */
export function previewLayoutDocument(
  model: ModelDocument,
  profile: Profile,
  view: ViewProjection,
  operations: readonly Operation[],
): ModelDocument {
  if (!operations.length) return model;
  const base = view.all ? model.allLayout : model.views[view.id];
  let layout: ViewLayoutSettings | undefined = base?.layout && { ...base.layout };
  const nodeHints: Record<string, NodeLayoutHint> = { ...base?.nodeHints };
  const applyMetadata = (operation: Extract<Operation, { kind: "updateViewLayout" }>) => {
    if (operation.settings === null) layout = undefined;
    else if (operation.settings) layout = { ...operation.settings };
    for (const [id, hint] of Object.entries(operation.nodeHints ?? {})) {
      if (hint === null) delete nodeHints[id];
      else nodeHints[id] = { ...hint };
    }
  };
  if (view.all) {
    const nodes = allNodeLayout(model, profile);
    const edges = { ...model.allLayout?.edges };
    for (const operation of operations) {
      if (!("viewId" in operation) || operation.viewId !== view.id) continue;
      if (operation.kind === "updateNodeOccurrence")
        nodes[operation.occurrenceId] = operation.bounds;
      if (operation.kind === "updateEdgeOccurrence")
        edges[operation.occurrenceId] = edgePatch(edges[operation.occurrenceId] ?? {}, operation);
      if (operation.kind === "updateViewLayout") {
        Object.assign(nodes, operation.nodes);
        for (const [id, patch] of Object.entries(operation.edges ?? {}))
          edges[id] = edgePatch(edges[id] ?? {}, patch);
        applyMetadata(operation);
      }
    }
    return { ...model, allLayout: { ...model.allLayout, nodes, edges, layout, nodeHints } };
  }
  const saved = model.views[view.id];
  const nodes = { ...saved.nodes },
    edges = { ...saved.edges };
  for (const operation of operations) {
    if (!("viewId" in operation) || operation.viewId !== view.id) continue;
    if (operation.kind === "updateNodeOccurrence" && nodes[operation.occurrenceId]) {
      nodes[operation.occurrenceId] = { ...nodes[operation.occurrenceId], ...operation.bounds };
    }
    if (operation.kind === "updateEdgeOccurrence" && edges[operation.occurrenceId])
      edges[operation.occurrenceId] = edgePatch(edges[operation.occurrenceId], operation);
    if (operation.kind === "updateViewLayout") {
      for (const [id, bounds] of Object.entries(operation.nodes ?? {}))
        if (nodes[id]) nodes[id] = { ...nodes[id], ...bounds };
      for (const [id, patch] of Object.entries(operation.edges ?? {}))
        if (edges[id]) edges[id] = edgePatch(edges[id], patch);
      applyMetadata(operation);
    }
  }
  return {
    ...model,
    views: { ...model.views, [view.id]: { ...saved, nodes, edges, layout, nodeHints } },
  };
}
