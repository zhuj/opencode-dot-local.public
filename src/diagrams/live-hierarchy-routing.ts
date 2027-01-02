import { effectiveEdgeRouting, resolveConnectionPreferences } from "./connection-preferences.js";
import type {
  ConnectionLayoutPreferences,
  DiagramDisplayOptions,
  EdgeGeometryPatch,
  LayoutDirection,
  ModelDocument,
  Profile,
} from "./contracts.js";
import type { LayoutPlan } from "./layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";
import {
  MAX_SCHEMATIC_SPACING,
  MIN_SCHEMATIC_SPACING,
  planSchematicLayout,
  type SchematicLayoutPlan,
  type SchematicLayoutRuntime,
} from "./schematic-layout.js";
import type { SchematicRoutingOptions } from "./schematic-routing.js";
import {
  createTypedRouteQualityContext,
  prepareTypedRoute,
  type RouteQuality,
  routeBudgetAvailable,
  scoreTypedRoutes,
  validTypedRoute,
} from "./typed-layout/route-quality.js";
import { refineTypedRoutes } from "./typed-layout/route-refinement.js";

export const LIVE_HIERARCHY_ROUTING_BUDGET_MS = 3_000;

export interface LiveHierarchyRoutingQuality {
  crossings: number;
  overlaps: number;
  spacingViolations: number;
  obstacleViolations: number;
  selfIntersections: number;
  invalidRoutes: number;
  /** False when routing or the complete displayed-route assessment was interrupted. */
  complete: boolean;
  preservedManualEdges: number;
  failedEdges: number;
}
export interface LiveHierarchyRoutingPlan extends LayoutPlan {
  liveRouting: LiveHierarchyRoutingQuality;
}
export interface LiveHierarchyRoutingOptions extends ConnectionLayoutPreferences {
  respectPins?: boolean;
  preserveManualRoutes?: boolean;
  direction: LayoutDirection;
  spacing: number;
  display?: DiagramDisplayOptions;
}
export interface LiveHierarchyRoutingRuntime {
  budgetMs?: number;
  signal?: AbortSignal;
  now?(): number;
}

type CapturedRoutes = Parameters<NonNullable<SchematicLayoutRuntime["routes"]>>[0];
interface Candidate {
  captured: CapturedRoutes;
  quality: RouteQuality;
  edges: Record<string, EdgeGeometryPatch>;
  warnings: string[];
  baseline: boolean;
}

const cancelled = () =>
  Object.assign(new Error("Live hierarchy routing was cancelled."), { name: "AbortError" });
const manual = (edge: { routeMode?: string; routingPoints?: readonly unknown[] }) =>
  edge.routeMode === "manual" || (edge.routeMode !== "auto" && !!edge.routingPoints?.length);
const clear = (quality: RouteQuality) =>
  quality.complete &&
  !quality.invalidRoutes &&
  !quality.obstacleViolations &&
  !quality.selfIntersections &&
  !quality.overlaps &&
  !quality.spacingViolations &&
  !quality.crossings;

/** Only geometry quality can justify replacing the current routes; shorter paths alone cannot. */
function improves(candidate: RouteQuality, current: RouteQuality): boolean {
  if (!candidate.complete || !current.complete) return false;
  for (const key of [
    "invalidRoutes",
    "obstacleViolations",
    "selfIntersections",
    "spacingViolations",
    "spacingDeficit",
    "overlapLength",
    "crossings",
  ] as const) {
    const difference = candidate[key] - current[key];
    if (Math.abs(difference) > 0.001) return difference < 0;
  }
  return false;
}

/**
 * Complete-view, geometry-only routing after live node placement. All searches
 * and measurements share one deadline; explicitly protected routes and all node
 * bounds remain unchanged. The quality report includes preserved and failed/retained paths.
 */
export async function planLiveHierarchyRoutes(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: LiveHierarchyRoutingOptions,
  onProgress?: LayoutProgressReporter,
  runtime: LiveHierarchyRoutingRuntime = {},
): Promise<LiveHierarchyRoutingPlan> {
  const budgetMs = runtime.budgetMs ?? LIVE_HIERARCHY_ROUTING_BUDGET_MS;
  if (!Number.isFinite(budgetMs) || budgetMs < 0)
    throw new RangeError("Live routing requires a non-negative finite time budget.");
  if (!Number.isFinite(options.spacing) || options.spacing <= 0)
    throw new RangeError("Live routing spacing must be positive and finite.");
  const now = runtime.now ?? (() => performance.now()),
    deadline = now() + budgetMs;
  // Leave part of the same budget for measuring the actual candidate, including
  // routes the router could not change. A search never gets a renewed deadline.
  const routingDeadline = deadline - Math.min(250, budgetMs * 0.15);
  const check = () => {
    if (runtime.signal?.aborted) throw cancelled();
  };
  check();
  const projection = projectView(document, profile, viewId);
  const expectedNodes = Object.keys(projection.nodes).length,
    expectedEdges = Object.keys(projection.edges).length;
  const manualIds = new Set(
    Object.values(projection.edges)
      .filter((edge) => options.preserveManualRoutes === true && manual(edge))
      .map((edge) => edge.id),
  );
  const presentation = viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId];
  const connections = resolveConnectionPreferences(presentation?.layout, options);
  const schematicOptions = {
    operation: "route-only" as const,
    arrangement: "banded" as const,
    ...connections,
    direction: options.direction,
    spacing: Math.max(MIN_SCHEMATIC_SPACING, Math.min(MAX_SCHEMATIC_SPACING, options.spacing)),
    caption: presentation?.layout?.caption ?? "label",
    preserveManualRoutes: options.preserveManualRoutes === true,
    respectPins: options.respectPins === true,
    routingSpace: "compact" as const,
    ...(options.display ? { display: options.display } : {}),
  };
  const scoreBudget = { deadline, now, ...(runtime.signal ? { signal: runtime.signal } : {}) };
  const covered = (captured: CapturedRoutes) =>
    captured.nodes.length === expectedNodes &&
    new Set(captured.routes.map((route) => route.edge.occurrence.id)).size === expectedEdges;
  const measure = (captured: CapturedRoutes): RouteQuality => {
    onProgress?.({ stage: "verifying" });
    check();
    // Protection controls which paths may change, not which visible crossings
    // count. The scorer omits explicitly protected/protected pairs.
    const quality = scoreTypedRoutes(
      {
        nodes: captured.nodes,
        routes: captured.routes,
        spacingEdgeIds: captured.spacingEdgeIds,
        protectManual: false,
        minimumNodeEdgeDistance: connections.minimumNodeEdgeDistance,
        minimumEdgeDistance: connections.minimumEdgeDistance,
        edgeOverlap: connections.edgeOverlap,
      },
      scoreBudget,
    );
    quality.complete &&= covered(captured);
    if (quality.complete) {
      // The scorer's automatic orthogonal guard is deliberately stricter than
      // the renderer: authored diagonal polylines/splines and an unbent line are
      // valid displayed geometry. Keep their full intersection/obstacle scores,
      // but apply routing constraints only to automatic orthogonal bend paths.
      const context = createTypedRouteQualityContext(
        captured.nodes,
        connections.minimumEdgeDistance,
        connections.edgeOverlap,
        connections.minimumNodeEdgeDistance,
      );
      quality.invalidRoutes = 0;
      for (const route of captured.routes) {
        if (!routeBudgetAvailable(scoreBudget)) {
          quality.complete = false;
          break;
        }
        const prepared = prepareTypedRoute(route, context, { protectManual: false }),
          occurrence = route.edge.occurrence;
        if (
          !prepared.validCoordinates ||
          !prepared.segments.length ||
          !context.nodes.has(occurrence.sourceOccurrenceId) ||
          !context.nodes.has(occurrence.targetOccurrenceId) ||
          (!manual(occurrence) &&
            effectiveEdgeRouting(occurrence, connections) === "orthogonal-rounded" &&
            route.points.length > 2 &&
            !validTypedRoute(route, context))
        )
          quality.invalidRoutes++;
      }
    }
    return quality;
  };
  const edgePatches = (plan: SchematicLayoutPlan): Record<string, EdgeGeometryPatch> => {
    const edges: Record<string, EdgeGeometryPatch> = {};
    for (const operation of plan.operations)
      if (operation.kind === "updateViewLayout" && operation.edges) {
        for (const [id, patch] of Object.entries(operation.edges)) {
          if (patch && Object.hasOwn(projection.edges, id) && !manualIds.has(id)) edges[id] = patch;
        }
      }
    return edges;
  };
  const run = async (baseline: boolean, order: SchematicRoutingOptions["edgeOrder"] = "id") => {
    check();
    let captured: CapturedRoutes | undefined;
    const plan = await planSchematicLayout(
      document,
      profile,
      viewId,
      schematicOptions,
      onProgress,
      {
        check,
        routes: (value) => {
          captured = value;
        },
        routing: {
          allowNative: false,
          reuseRoutes: false,
          crossingPenalty: 100_000,
          edgeOrder: order,
          shouldStop: () =>
            baseline || runtime.signal?.aborted === true || now() >= routingDeadline,
        },
      },
    );
    check();
    if (!captured) throw new Error("Live routing did not return the displayed routes.");
    return { plan, captured };
  };

  // The route-only capture reconstructs every retained body/port endpoint using
  // exactly the renderer-compatible schematic helpers, without a second copy.
  const initial = await run(true);
  let best: Candidate = {
    captured: initial.captured,
    quality: measure(initial.captured),
    edges: {},
    warnings: initial.plan.warnings,
    baseline: true,
  };
  let interrupted = false,
    minimumFailed = Infinity;
  if (best.quality.complete && !clear(best.quality)) {
    for (const order of ["id", "reverse", "long-first"] as const) {
      if (now() >= routingDeadline) {
        interrupted = true;
        break;
      }
      onProgress?.({ stage: "improving" });
      const attempt = await run(false, order);
      const failed = Math.max(
        attempt.plan.stats.failedEdges,
        expectedEdges - manualIds.size - attempt.plan.stats.routedEdges,
        expectedEdges - attempt.captured.routes.length,
      );
      minimumFailed = Math.min(minimumFailed, failed);
      if (!attempt.captured.complete || !covered(attempt.captured)) {
        if (now() >= routingDeadline) {
          interrupted = true;
          break;
        }
        continue;
      }
      const quality = measure(attempt.captured);
      if (!quality.complete) {
        interrupted = true;
        break;
      }
      if (improves(quality, best.quality))
        best = {
          captured: attempt.captured,
          quality,
          edges: edgePatches(attempt.plan),
          warnings: attempt.plan.warnings,
          baseline: false,
        };
      if (clear(best.quality)) break;
    }
  }

  // Refine only a complete automatic candidate with unresolved crossings or
  // shared tracks. Retained manual geometry is protected throughout this pass.
  if (
    !best.baseline &&
    best.quality.complete &&
    (best.quality.crossings || best.quality.overlaps || best.quality.spacingViolations) &&
    now() < routingDeadline
  ) {
    onProgress?.({ stage: "improving" });
    const refined = await refineTypedRoutes(
      {
        ...best.captured,
        protectManual: options.preserveManualRoutes === true,
        minimumNodeEdgeDistance: connections.minimumNodeEdgeDistance,
        minimumEdgeDistance: connections.minimumEdgeDistance,
        edgeOverlap: connections.edgeOverlap,
      },
      {
        ...scoreBudget,
        maxPasses: 1,
        maxCandidates: 240,
        trackGap: connections.minimumEdgeDistance,
        checkpoint: async () => {
          check();
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        },
      },
    );
    check();
    if (refined.stopped === "deadline") interrupted = true;
    if (
      refined.after.complete &&
      refined.accepted &&
      (refined.after.spacingViolations < refined.before.spacingViolations ||
        refined.after.spacingDeficit < refined.before.spacingDeficit - 0.001 ||
        refined.after.crossings < refined.before.crossings ||
        refined.after.overlapLength < refined.before.overlapLength - 0.001)
    ) {
      const captured = { ...best.captured, routes: refined.routes };
      const quality = measure(captured);
      if (quality.complete && improves(quality, best.quality))
        best = {
          ...best,
          captured,
          quality,
          edges: {
            ...best.edges,
            ...Object.fromEntries(
              Object.entries(refined.edges).filter(([id]) => !manualIds.has(id)),
            ),
          },
        };
    }
  }
  check();
  interrupted ||= now() >= deadline;
  const failedEdges = best.baseline && Number.isFinite(minimumFailed) ? minimumFailed : 0;
  const warnings = [...best.warnings];
  if (interrupted || !best.quality.complete)
    warnings.push(
      "Live routing reached its time limit or could not assess every displayed path; the last verified geometry was kept.",
    );
  if (failedEdges)
    warnings.push(
      `${failedEdges} connection${failedEdges === 1 ? "" : "s"} could not be rerouted; existing paths were kept.`,
    );
  if (best.quality.spacingViolations)
    warnings.push(
      `${best.quality.spacingViolations} connection pair(s) remain closer than the ${connections.minimumEdgeDistance}-unit minimum. Fixed endpoints, protected routes or available space prevent full separation.`,
    );
  const edgeCount = Object.keys(best.edges).length;
  onProgress?.({ stage: "finalizing" });
  return {
    operations: edgeCount ? [{ kind: "updateViewLayout", viewId, edges: best.edges }] : [],
    nodeCount: 0,
    edgeCount,
    warnings: [...new Set(warnings)],
    liveRouting: {
      crossings: best.quality.crossings,
      overlaps: best.quality.overlaps,
      spacingViolations: best.quality.spacingViolations,
      obstacleViolations: best.quality.obstacleViolations,
      selfIntersections: best.quality.selfIntersections,
      invalidRoutes: best.quality.invalidRoutes,
      complete: best.quality.complete && !interrupted && failedEdges === 0,
      preservedManualEdges: manualIds.size,
      failedEdges,
    },
  };
}
