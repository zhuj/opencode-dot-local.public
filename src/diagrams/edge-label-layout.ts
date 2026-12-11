import { previewLayoutDocument } from "./client/layout-preview.js";
import { effectiveEdgeRouting } from "./connection-preferences.js";
import type {
  DiagramDisplayOptions,
  EdgeGeometryPatch,
  ModelDocument,
  Operation,
  Profile,
  ViewProjection,
} from "./contracts.js";
import { edgeLabelBindings, resolveEdgeLabelGeometry } from "./edge-label-geometry.js";
import { recenterOrthogonalRoute } from "./edge-route-editing.js";
import { compactGeometryOperations } from "./geometry-operations.js";
import type { LayoutPlan } from "./layout.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";

export interface EdgeLabelLayoutInput {
  document: ModelDocument;
  view: ViewProjection;
  bindings: Map<string, string>;
  dependentEdges: Set<string>;
}

export interface EdgeLabelLayoutOptions {
  nodeIds?: string[];
  rootIds?: string[];
  preserveManualRoutes?: boolean;
  resetRoutes?: boolean;
  routeEdges?: boolean;
  operation?: "arrange-route" | "route-only";
  display?: DiagramDisplayOptions;
}

/** A layout planner works on real cards; label anchors are derived afterwards. */
export function edgeLabelLayoutInput(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): EdgeLabelLayoutInput | undefined {
  const view = projectView(document, profile, viewId),
    bindings = edgeLabelBindings(document, view);
  if (!bindings.size) return;
  const dependentEdges = new Set(
    Object.values(view.edges)
      .filter(
        (edge) => bindings.has(edge.sourceOccurrenceId) || bindings.has(edge.targetOccurrenceId),
      )
      .map((edge) => edge.id),
  );
  const nodes = Object.fromEntries(Object.entries(view.nodes).filter(([id]) => !bindings.has(id)));
  const edges = Object.fromEntries(
    Object.entries(view.edges).filter(([id]) => !dependentEdges.has(id)),
  );
  const nodeHints = Object.fromEntries(
    Object.entries(view.nodeHints ?? {}).filter(([id]) => !bindings.has(id)),
  );
  if (viewId !== ALL_VIEW_ID)
    return {
      view,
      bindings,
      dependentEdges,
      document: {
        ...document,
        views: {
          ...document.views,
          [viewId]: { ...document.views[viewId], nodes, edges, nodeHints },
        },
      },
    };
  // All model derives appearances from semantic identities. This is only a
  // private calculation snapshot; no object deletion is returned as an edit.
  const hidden = new Set([...bindings.keys()].map((id) => view.nodes[id]!.entityId));
  return {
    view,
    bindings,
    dependentEdges,
    document: {
      ...document,
      entities: Object.fromEntries(
        Object.entries(document.entities).filter(([id]) => !hidden.has(id)),
      ),
    },
  };
}

/** Keep manual dependent endpoints and the routes that define them fixed. */
export function edgeLabelLayoutOptions<T extends EdgeLabelLayoutOptions>(
  input: EdgeLabelLayoutInput,
  options: T,
): T {
  const { view, bindings, dependentEdges } = input,
    protectedNodes = new Set<string>();
  if (options.preserveManualRoutes && !options.resetRoutes && options.operation !== "route-only") {
    const visited = new Set<string>();
    const protect = (id: string): void => {
      const pending = [id];
      while (pending.length) {
        const nodeId = pending.pop()!;
        if (visited.has(nodeId)) continue;
        visited.add(nodeId);
        const backing = bindings.get(nodeId),
          edge = backing && view.edges[backing];
        if (edge) pending.push(edge.sourceOccurrenceId, edge.targetOccurrenceId);
        else protectedNodes.add(nodeId);
      }
    };
    for (const id of dependentEdges) {
      const edge = view.edges[id]!;
      if (
        edge.routeMode === "manual" ||
        (edge.routeMode !== "auto" && edge.routingPoints?.length)
      ) {
        protect(edge.sourceOccurrenceId);
        protect(edge.targetOccurrenceId);
      }
    }
  }
  const available = (id: string) => !bindings.has(id) && !protectedNodes.has(id);
  const nodeIds =
    options.nodeIds?.filter(available) ??
    (protectedNodes.size ? Object.keys(view.nodes).filter(available) : undefined);
  const rootIds = options.rootIds?.filter(available);
  return {
    ...options,
    ...(nodeIds === undefined ? {} : { nodeIds }),
    ...(rootIds === undefined ? {} : { rootIds }),
  };
}

/**
 * Finish with the original view membership. The main router never treats a
 * label as a card or reroutes a backing edge around its own attachment.
 */
export function finishEdgeLabelLayout<T extends LayoutPlan>(
  document: ModelDocument,
  profile: Profile,
  input: EdgeLabelLayoutInput,
  plan: T,
  options: EdgeLabelLayoutOptions,
): T {
  if (!plan.operations.length && options.operation !== "route-only") return plan;
  const { view, bindings, dependentEdges } = input;
  const next = previewLayoutDocument(document, profile, view, plan.operations);
  const nextView = projectView(next, profile, view.id);
  const before = resolveEdgeLabelGeometry(document, profile, view, options.display);
  const patches: Record<string, EdgeGeometryPatch> = {};
  const selected = options.nodeIds && new Set(options.nodeIds);
  const depths = new Map<string, number>(),
    active = new Set<string>();
  const depth = (id: string, level = 0): number => {
    if (depths.has(id)) return depths.get(id)!;
    if (active.has(id) || level >= 128) return 0;
    active.add(id);
    const edge = view.edges[id];
    const sources = edge
      ? [edge.sourceOccurrenceId, edge.targetOccurrenceId].flatMap((nodeId) =>
          bindings.has(nodeId) ? [bindings.get(nodeId)!] : [],
        )
      : [];
    const result = sources.length
      ? 1 + Math.max(...sources.map((source) => depth(source, level + 1)))
      : 0;
    active.delete(id);
    depths.set(id, result);
    return result;
  };
  const levels = new Map<number, string[]>();
  for (const id of dependentEdges) {
    const level = depth(id),
      values = levels.get(level) ?? [];
    values.push(id);
    levels.set(level, values);
  }
  let current = nextView;
  for (const [, ids] of [...levels].sort(([a], [b]) => a - b)) {
    const geometry = resolveEdgeLabelGeometry(next, profile, current, options.display);
    for (const id of ids.sort()) {
      const edge = current.edges[id]!,
        old = view.edges[id]!;
      const source = geometry.nodes[edge.sourceOccurrenceId],
        target = geometry.nodes[edge.targetOccurrenceId];
      if (!source || !target) continue;
      const inScope =
        !selected ||
        selected.has(edge.sourceOccurrenceId) ||
        selected.has(edge.targetOccurrenceId) ||
        [edge.sourceOccurrenceId, edge.targetOccurrenceId].some((nodeId) => {
          const backing = bindings.get(nodeId),
            base = backing && view.edges[backing];
          return (
            !!base &&
            (selected.has(base.sourceOccurrenceId) || selected.has(base.targetOccurrenceId))
          );
        });
      if (!inScope) continue;
      if (options.resetRoutes) {
        patches[id] = { routing: null, routingPoints: [], routeMode: "auto", labelPlacement: null };
        continue;
      }
      const manual =
        old.routeMode === "manual" || (old.routeMode !== "auto" && !!old.routingPoints?.length);
      if (manual && options.preserveManualRoutes) continue;
      const oldSource = before.nodes[old.sourceOccurrenceId],
        oldTarget = before.nodes[old.targetOccurrenceId];
      const changed =
        !oldSource ||
        !oldTarget ||
        [
          source.x - oldSource.x,
          source.y - oldSource.y,
          target.x - oldTarget.x,
          target.y - oldTarget.y,
          source.width - oldSource.width,
          source.height - oldSource.height,
          target.width - oldTarget.width,
          target.height - oldTarget.height,
        ].some((value) => Math.abs(value) > 0.001);
      if (!changed && options.operation !== "route-only") continue;
      // Placement-only leaves authored geometry alone; renderers still derive
      // the current border intersection at the moving caption.
      if (options.routeEdges === false) continue;
      if (effectiveEdgeRouting(edge, current.layout) !== "orthogonal-rounded") {
        if (edge.routingPoints?.length) patches[id] = { routingPoints: [], routeMode: "auto" };
        continue;
      }
      const route = before.routes.get(id) ?? geometry.routes.get(id) ?? [];
      const bends = recenterOrthogonalRoute(
        route,
        { x: source.x + source.width / 2, y: source.y + source.height / 2 },
        { x: target.x + target.width / 2, y: target.y + target.height / 2 },
      ).slice(1, -1);
      if (bends.length <= 128 && JSON.stringify(bends) !== JSON.stringify(edge.routingPoints ?? []))
        patches[id] = { routingPoints: bends, routeMode: "auto" };
    }
    // Later attachment levels follow the preceding level's final caption.
    const operations: Operation[] = [{ kind: "updateViewLayout", viewId: view.id, edges: patches }];
    current = projectView(
      previewLayoutDocument(next, profile, nextView, operations),
      profile,
      view.id,
    );
  }
  const edgeCount = Object.keys(patches).length;
  if (!edgeCount) return plan;
  const operations = compactGeometryOperations([
    ...plan.operations,
    { kind: "updateViewLayout", viewId: view.id, edges: patches },
  ]);
  return {
    ...plan,
    operations,
    edgeCount: plan.edgeCount + edgeCount,
    ...("stats" in plan
      ? {
          stats: {
            ...(plan.stats as object),
            routedEdges:
              Number((plan.stats as { routedEdges?: number }).routedEdges ?? 0) + edgeCount,
          },
        }
      : {}),
  };
}
