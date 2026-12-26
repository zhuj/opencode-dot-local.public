import {
  balancedRouteProblems,
  measureBalancedPair,
  prepareBalancedRoute,
} from "./balanced-route-geometry.js";
import { balancedCaptionPlacement, originalBalancedRoute } from "./balanced-routing.js";
import { samePoint } from "./schematic-geometry.js";
import { schematicNodesForGroupRoute } from "./schematic-groups.js";
import type { SchematicRoutingOptions, SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import { SchematicWorkBudget } from "./schematic-work-budget.js";

export interface GroupRoutingRequest {
  nodes: SchematicNode[];
  edges: SchematicEdge[];
  options: SchematicRoutingOptions;
}
/** Each connection sees its own legal group interiors. The established router
 * still decides standard vs shared endpoint paths; only its obstacles differ. */
export function* schematicGroupRoutingSteps(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  options: SchematicRoutingOptions,
): Generator<GroupRoutingRequest, SchematicRoutingResult, SchematicRoutingResult> {
  const result: SchematicRoutingResult = {
    edges: {},
    paths: {},
    warnings: [],
    failed: [],
    libavoidUsed: false,
    fastPathCandidates: 0,
    nativeFallbackEdges: 0,
    repairAttempts: 0,
    channelRoutedEdges: 0,
    channelGroups: 0,
    channelTracks: 0,
    reusedRoutes: 0,
    invalidatedRoutes: 0,
    refinementAborted: false,
  };
  const fixed: SchematicRoutedEdge[] = [...(options.fixedRoutes ?? [])],
    byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const budget = options.workBudget ?? new SchematicWorkBudget(undefined, options.shouldStop);
  const ordered = [...edges].sort((a, b) =>
    a.occurrence.id < b.occurrence.id ? -1 : a.occurrence.id > b.occurrence.id ? 1 : 0,
  );
  if (options.edgeOrder === "reverse") ordered.reverse();
  const counters = [
    "fastPathCandidates",
    "nativeFallbackEdges",
    "repairAttempts",
    "channelRoutedEdges",
    "channelGroups",
    "channelTracks",
    "reusedRoutes",
    "invalidatedRoutes",
  ] as const;
  for (const [index, edge] of ordered.entries()) {
    if (options.shouldStop?.() || budget.exhausted) {
      result.refinementAborted = true;
      break;
    }
    let accepted = false,
      reason = "no valid route within its groups";
    let messages: string[] = [];
    for (const cornerReserve of [10, 0]) {
      const planned = yield {
        nodes: schematicNodesForGroupRoute(nodes, edge, cornerReserve),
        edges: [edge],
        options: {
          ...options,
          fixedRoutes: fixed,
          workBudget: budget,
          channelDirection: undefined,
          channelCompaction: undefined,
          // No single native obstacle graph can represent different permeable
          // ancestors. The bounded in-process router uses the same final guards.
          allowNative: false,
          edgeOrder: "id",
          onProgress: undefined,
        },
      };
      result.libavoidUsed ||= planned.libavoidUsed;
      for (const key of counters) result[key] += planned[key];
      result.refinementAborted ||= planned.refinementAborted;
      messages = planned.warnings;
      let geometry = planned.edges[edge.occurrence.id];
      const points = planned.paths[edge.occurrence.id];
      let saved =
        geometry &&
        originalBalancedRoute({ ...edge, occurrence: { ...edge.occurrence, ...geometry } }, byId);
      if (saved && edge.caption.trim()) {
        if (
          !budget.consume(Math.max(1, saved.points.length * 30 * (nodes.length + fixed.length * 8)))
        ) {
          result.refinementAborted = true;
          break;
        }
        // Corner-search padding is not rendered ink. Place labels against the
        // real frames, cards and routes without changing standard path policy.
        const placement = balancedCaptionPlacement(
          saved,
          nodes,
          fixed.map((route) => prepareBalancedRoute(route, nodes)),
          geometry.labelPlacement,
        );
        if (placement !== geometry.labelPlacement) {
          geometry = { ...geometry, labelPlacement: placement ?? null };
          saved = originalBalancedRoute(
            { ...edge, occurrence: { ...edge.occurrence, ...geometry } },
            byId,
          );
        }
      }
      const assessed =
        saved && balancedRouteProblems(prepareBalancedRoute(saved, nodes), nodes, options);
      // Segment sharing and crossings retain the requested standard policy;
      // frame, node, caption and saved-anchor validity are hard requirements.
      const valid =
        !!saved &&
        !!points &&
        saved.points.length === points.length &&
        saved.points.every((point, i) => samePoint(point, points[i])) &&
        assessed &&
        !assessed.problem;
      if (valid && saved) {
        messages = messages.filter(
          (message) =>
            !message.startsWith(`Edge ${edge.occurrence.id}: no clear segment fits its caption;`),
        );
        result.edges[edge.occurrence.id] = geometry;
        result.paths[edge.occurrence.id] = points;
        fixed.push(saved);
        accepted = true;
        break;
      }
      reason = assessed?.problem ?? reason;
      if (result.refinementAborted || budget.exhausted || options.shouldStop?.()) break;
    }
    result.warnings.push(...messages);
    if (!accepted) {
      result.failed.push(edge.occurrence.id);
      result.warnings.push(`Edge ${edge.occurrence.id}: ${reason}; existing route kept.`);
      const retained = originalBalancedRoute(edge, byId);
      if (retained) fixed.push(retained);
    }
    options.onProgress?.({ stage: "routing", completed: index + 1, total: edges.length });
  }
  if (result.refinementAborted)
    for (const edge of ordered)
      if (!result.edges[edge.occurrence.id] && !result.failed.includes(edge.occurrence.id))
        result.failed.push(edge.occurrence.id);
  // A failed or unprocessed edge keeps its original geometry. Replacing one
  // candidate can expose that retained caption to an earlier candidate, so
  // check the complete final set until no proposed route has to be removed.
  options.onProgress?.({ stage: "verifying" });
  for (let pass = 0; pass <= edges.length; pass++) {
    const complete = [
      ...(options.fixedRoutes ?? []),
      ...edges.flatMap((edge) => {
        const geometry = result.edges[edge.occurrence.id];
        const route = originalBalancedRoute(
          geometry ? { ...edge, occurrence: { ...edge.occurrence, ...geometry } } : edge,
          byId,
        );
        return route ? [route] : [];
      }),
    ].map((route) => prepareBalancedRoute(route, nodes));
    const rejected = new Map<string, string>();
    for (const candidate of complete) {
      const id = candidate.route.edge.occurrence.id;
      if (!result.edges[id]) continue;
      for (const other of complete) {
        if (id === other.route.edge.occurrence.id) continue;
        if (!budget.consume(candidate.pieces.length * other.pieces.length + 1)) {
          rejected.set(id, "final group routing audit budget exhausted");
          result.refinementAborted = true;
          break;
        }
        if (
          !other.valid ||
          measureBalancedPair(candidate, other, options.minimumEdgeDistance).captionCollisions
        ) {
          rejected.set(
            id,
            `cannot keep the retained caption and geometry of ${other.route.edge.occurrence.id} clear`,
          );
          break;
        }
      }
    }
    if (!rejected.size) break;
    for (const [id, reason] of rejected) {
      delete result.edges[id];
      delete result.paths[id];
      if (!result.failed.includes(id)) result.failed.push(id);
      result.warnings.push(`Edge ${id}: ${reason}; existing route kept.`);
    }
  }
  result.warnings = [...new Set(result.warnings)];
  return result;
}
