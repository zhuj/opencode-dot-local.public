import { ORTHOGONAL_CORNER_RADIUS } from "./client/routing.js";
import { MAX_NODE_EDGE_DISTANCE, resolveConnectionPreferences } from "./connection-preferences.js";
import {
  type Bounds,
  DomainError,
  type ModelDocument,
  type Operation,
  type Profile,
} from "./contracts.js";
import { applyOperations } from "./domain.js";
import { isAuthoredRoute } from "./edge-route-editing.js";
import { isSchematicLayout } from "./finite-layout.js";
import { layoutActionOptions } from "./layout-actions.js";
import { inspectLayout } from "./layout-review.js";
import { archimateEdge, archimateKind } from "./packs/archimate/layouts/shared.js";
import {
  checkEnclosures,
  containerBounds,
  selectionTiles,
} from "./packs/archimate/layouts/tiles.js";
import { distributeSelection } from "./selection-distribution.js";
import { selectionGeometry } from "./selection-geometry.js";
import { typedLayoutContext } from "./typed-layout/context.js";

export const layoutFixes = [
  "size-peers",
  "align-domains",
  "straighten-path",
  "distribute-x",
  "distribute-y",
  "reduce-crossings",
  "tidy-container",
  "fit-container",
  "capability-tiles",
  "nest-members",
  "repair-connections",
] as const;
export type LayoutFix = (typeof layoutFixes)[number];
type Update = Extract<Operation, { kind: "updateViewLayout" }>;

export function dependencyKeys(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  ids: readonly string[],
) {
  const { edges } = typedLayoutContext(document, profile, viewId);
  const incoming = new Map<string, (typeof edges)[number][]>();
  for (const edge of edges) {
    if (!archimateEdge(edge, "serving", "realization", "assignment")) continue;
    const list = incoming.get(edge.target) ?? [];
    list.push(edge);
    incoming.set(edge.target, list);
  }
  const reached = new Set(ids),
    keys = new Set(ids.map((id) => `node:${id}`));
  for (const id of reached)
    for (const edge of incoming.get(id) ?? []) {
      keys.add(`edge:${edge.id}`);
      keys.add(`node:${edge.source}`);
      reached.add(edge.source);
    }
  return [...keys];
}

function refuse(message: string): never {
  throw new DomainError("LAYOUT_FIX_CONFLICT", message);
}

/** Plan one presentation-only change. The caller must recheck the original revision on apply. */
export async function planLayoutFix(
  document: ModelDocument,
  profile: Profile,
  request: { viewId: string; action: LayoutFix; nodeIds: readonly string[] },
) {
  const { viewId, action } = request;
  const context = typedLayoutContext(document, profile, viewId),
    { view, edges } = context;
  const selected = new Set(request.nodeIds);
  const ids = [...selected];
  const kinds = new Map(context.nodes.map((node) => [node.id, archimateKind(node)]));
  if (view.all || !ids.length || ids.some((id) => !kinds.get(id)))
    return refuse("Select ArchiMate node occurrences in a saved view.");
  const { report: baseline, crossedEdges, groups } = inspectLayout(document, profile, viewId);
  if (!baseline.complete || !groups) return refuse("This view exceeds the review limit.");
  let nested: Map<string, string[]> | undefined;
  const fixed = new Set([
    ...groups.blockedNodeIds,
    ...Object.keys(view.nodes).filter((id) => view.nodeHints?.[id]?.pinned),
  ]);
  for (const edge of edges)
    if (isAuthoredRoute(edge.occurrence)) {
      fixed.add(edge.source);
      fixed.add(edge.target);
    }
  const check = (update: Update) => {
    for (const id of Object.keys(update.nodes ?? {})) {
      if (fixed.has(id) || (groups.fixedGroupIds.has(id) && action !== "fit-container"))
        return refuse(`Protected geometry: ${id}. Check pins, manual routes and containers.`);
    }
    const operations = [update];
    const proposed = applyOperations(document, profile, operations);
    const { report: review, groups: next } = inspectLayout(proposed, profile, viewId);
    if (!next?.complete) return refuse("Cannot verify container membership.");
    checkEnclosures(groups, next, { nodes: proposed.views[viewId].nodes, selected, nested });
    const readability = {
      viewId,
      complete: review.complete,
      before: baseline.metrics,
      after: review.metrics,
    };
    const { before, after } = readability;
    if (
      !readability.complete ||
      after.nodeOverlaps ||
      after.invalidRoutes ||
      after.routeObstacles ||
      after.captionCollisions > before.captionCollisions ||
      after.sharedSegments > before.sharedSegments
    )
      return refuse(
        "Layout would leave overlaps or obstructed routes. Check surrounding geometry.",
      );
    return { operations, proposed, readability };
  };
  const update: Update = { kind: "updateViewLayout", viewId };
  if (action === "repair-connections") {
    const saved = resolveConnectionPreferences(view.layout);
    const options = layoutActionOptions(document, profile, viewId, {
      preset: "route",
      preserveManualRoutes: true,
      nodeIds: ids,
      connectionRouting: "perpendicular",
      // Rounded corners cut inside the straight segments checked by the router.
      minimumNodeEdgeDistance: Math.min(
        MAX_NODE_EDGE_DISTANCE,
        saved.minimumNodeEdgeDistance + ORTHOGONAL_CORNER_RADIUS,
      ),
      edgeOverlap: "none",
    });
    if (!isSchematicLayout(options)) return refuse("Connection repair requires route-only layout.");
    const { planSchematicLayout } = await import("./schematic-layout.js");
    const plan = await planSchematicLayout(document, profile, viewId, options, undefined, {
      preserveSettings: true,
      // Like typed layout, use the portable router. Native bindings need eval, blocked by editor CSP.
      routing: { allowNative: false },
    });
    const patches = plan.operations.flatMap((op) =>
      op.kind === "updateViewLayout" ? Object.entries(op.edges ?? {}) : [],
    );
    update.edges = {};
    for (const [id, patch] of patches) {
      const edge = view.edges[id];
      if (
        !edge ||
        isAuthoredRoute(edge) ||
        !(selected.has(edge.sourceOccurrenceId) || selected.has(edge.targetOccurrenceId))
      )
        continue;
      update.edges[id] = patch;
    }
    if (!Object.keys(update.edges).length)
      return refuse("No automatic connection repair is available for this selection.");
    return check(update);
  }
  if (action === "reduce-crossings") {
    if (!baseline.metrics.crossings) return refuse("No crossings to reduce.");
    if (ids.length > 20 || context.nodes.length > 80 || edges.length > 100)
      return refuse("Select at most 20 peers in a view with up to 80 nodes and 100 connections.");
    const endpoints = new Set(
      edges
        .filter((edge) => crossedEdges.has(edge.id))
        .flatMap((edge) => [edge.source, edge.target]),
    );
    if (!ids.some((id) => endpoints.has(id)))
      return refuse("Select at least one endpoint of a crossing.");
    // Check crossed peers first. Each trial validates and reroutes the full document.
    ids.sort((a, b) => Number(endpoints.has(b)) - Number(endpoints.has(a)));
    let trials = 0;
    for (const [i, a] of ids.entries())
      for (const b of ids.slice(i + 1)) {
        const first = view.nodes[a],
          second = view.nodes[b];
        if (
          !endpoints.has(a) ||
          kinds.get(a) !== kinds.get(b) ||
          fixed.has(a) ||
          fixed.has(b) ||
          (first.x !== second.x && first.y !== second.y)
        )
          continue;
        if (trials++ >= 12) return refuse("Swap search limit reached. Select fewer peers.");
        if (trials > 1) await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const swap = (a: Bounds, b: Bounds) => ({
          x: b.x,
          y: b.y,
          width: a.width,
          height: a.height,
        });
        try {
          const plan = check({
            ...update,
            nodes: { [a]: swap(first, second), [b]: swap(second, first) },
          });
          const { before, after } = plan.readability;
          if (
            after.crossings < before.crossings &&
            after.mainPathCrossings <= before.mainPathCrossings &&
            after.backwards <= before.backwards
          )
            return plan;
        } catch (error) {
          if (!(error instanceof DomainError) || error.code !== "LAYOUT_FIX_CONFLICT") throw error;
        }
      }
    return refuse("No safe same-row or same-column peer swap reduced crossings.");
  }
  let bounds: Record<string, Bounds>;
  if (action === "capability-tiles" || action === "nest-members") {
    const tiles = selectionTiles(context, ids, action === "capability-tiles");
    bounds = tiles.bounds;
    nested = tiles.children;
  } else if (action === "tidy-container" || action === "fit-container")
    bounds = containerBounds(view, groups, { ids, fit: action === "fit-container" });
  else if (action === "distribute-x" || action === "distribute-y") {
    const result = distributeSelection(
      ids.map((id) => ({ ...view.nodes[id], pinned: fixed.has(id) })),
      action === "distribute-x" ? "x" : "y",
      view.layout?.minimumNodeDistance ?? 40,
    );
    if (result.kind === "pinned-conflict")
      return refuse("Protected nodes leave insufficient space.");
    bounds = Object.fromEntries(result.bounds);
  } else bounds = selectionGeometry(context, ids, action);
  update.nodes = Object.fromEntries(
    Object.entries(bounds).filter(([id, b]) =>
      (["x", "y", "width", "height"] as const).some((k) => view.nodes[id][k] !== b[k]),
    ),
  );
  if (!Object.keys(update.nodes).length)
    return refuse("No geometry change for the selected occurrences.");
  return check(update);
}
