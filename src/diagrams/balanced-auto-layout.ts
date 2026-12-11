import { measureBalancedRoutes } from "./balanced-route-geometry.js";
import { effectiveEdgeRouting, resolveConnectionPreferences } from "./connection-preferences.js";
import { viewGroupFrames, visibleViewEdges } from "./container-presentation.js";
import type {
  Bounds,
  DiagramDisplayOptions,
  EdgeGeometry,
  EdgeGeometryPatch,
  EdgeOccurrence,
  ModelDocument,
  Operation,
  Profile,
  ViewLayoutSettings,
} from "./contracts.js";
import { applyOperations } from "./domain.js";
import { routeEditsForBoundsChanges } from "./edge-route-editing.js";
import {
  type FiniteLayoutOptions,
  type FiniteLayoutRuntime,
  isSchematicLayout,
} from "./finite-layout.js";
import {
  groupedPlacementProblem,
  nonFreeformGroupLayoutRenderer,
  planGroupedPlacement,
} from "./grouped-layout.js";
import { type LayoutPlan, planViewLayout } from "./layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { isBalancedRouting } from "./layout-routing-strategy.js";
import { portTabs } from "./port-geometry.js";
import { portsForView } from "./port-placement.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";
import {
  planSchematicLayout,
  type SchematicLayoutOptions,
  type SchematicLayoutPlan,
  type SchematicLayoutRuntime,
} from "./schematic-layout.js";

type ViewUpdate = Extract<Operation, { kind: "updateViewLayout" }>;
const signature = (value: unknown) =>
  JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : entry,
  );
const settingsFor = (document: ModelDocument, viewId: string) =>
  (viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId])?.layout;
const boundsFor = ({ x, y, width, height }: Bounds): Bounds => ({ x, y, width, height });
const geometryFor = (edge: EdgeGeometry): EdgeGeometryPatch => ({
  routing: edge.routing ?? null,
  routeMode: edge.routeMode ?? null,
  routingPoints: edge.routingPoints ?? [],
  labelPlacement: edge.labelPlacement ?? null,
});
const manual = (edge: EdgeOccurrence) =>
  edge.routeMode === "manual" || (edge.routeMode !== "auto" && !!edge.routingPoints?.length);

/** Collect even small plans: batching only large plans would change bounds normalization semantics. */
function collectPlacement(viewId: string, plan: LayoutPlan): ViewUpdate {
  const result: ViewUpdate = { kind: "updateViewLayout", viewId, nodes: {}, edges: {} };
  for (const operation of plan.operations) {
    if (!("viewId" in operation) || operation.viewId !== viewId)
      throw new Error("A layout proposal must affect only its requested view.");
    if (operation.kind === "updateNodeOccurrence")
      result.nodes![operation.occurrenceId] = operation.bounds;
    else if (operation.kind === "updateEdgeOccurrence") {
      const { kind: _kind, viewId: _viewId, occurrenceId, ...geometry } = operation;
      result.edges![occurrenceId] = { ...result.edges![occurrenceId], ...geometry };
    } else if (operation.kind === "updateViewLayout") {
      Object.assign(result.nodes!, operation.nodes);
      for (const [id, geometry] of Object.entries(operation.edges ?? {}))
        result.edges![id] = { ...result.edges![id], ...geometry };
      if (operation.settings !== undefined) result.settings = operation.settings;
      if (operation.nodeHints && Object.keys(operation.nodeHints).length)
        throw new Error("Automatic layout must preserve saved node and port hints.");
    } else
      throw new Error(
        "A layout proposal must contain only node, route, and view presentation geometry.",
      );
  }
  return result;
}

/** Freeze the complete placement baseline before routing, including routes outside the selection. */
function stagePlacement(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  plan: LayoutPlan,
  preserveAllRoutes = false,
): ModelDocument {
  const view = projectView(document, profile, viewId),
    update = collectPlacement(viewId, plan);
  const candidate = {
    ...view,
    nodes: Object.fromEntries(
      Object.entries(view.nodes).map(([id, node]) => [id, { ...node, ...update.nodes?.[id] }]),
    ),
  };
  const visibleIds = new Set(
    visibleViewEdges(
      document,
      profile,
      candidate,
      viewGroupFrames(document, profile, candidate, options.display),
    ).map((edge) => edge.id),
  );
  const preferences = resolveConnectionPreferences(settingsFor(document, viewId), options);
  const selected = options.nodeIds && new Set(options.nodeIds);
  for (const edge of Object.values(view.edges)) {
    const fixed =
      (selected &&
        !selected.has(edge.sourceOccurrenceId) &&
        !selected.has(edge.targetOccurrenceId)) ||
      (options.preserveManualRoutes !== false && manual(edge)) ||
      effectiveEdgeRouting(edge, preferences) !== "orthogonal-rounded";
    const moved =
      !!update.nodes?.[edge.sourceOccurrenceId] || !!update.nodes?.[edge.targetOccurrenceId];
    // Explicit full paths stop bounds normalization from routing other edges or
    // translating authored control points before the balanced audit sees them.
    update.edges![edge.id] =
      preserveAllRoutes || fixed || !visibleIds.has(edge.id)
        ? geometryFor(edge)
        : moved
          ? { ...geometryFor(edge), routeMode: "auto", routingPoints: [], labelPlacement: null }
          : { ...geometryFor(edge), ...update.edges![edge.id] };
  }
  return applyOperations(document, profile, [update]);
}

function routingOptions(
  document: ModelDocument,
  viewId: string,
  options: FiniteLayoutOptions,
): SchematicLayoutOptions {
  const saved = settingsFor(document, viewId);
  return {
    ...resolveConnectionPreferences(saved, options),
    operation: "route-only",
    ...(isBalancedRouting(options) ? { crossingPolicy: "balanced" as const } : {}),
    arrangement: saved?.arrangement ?? "banded",
    direction: options.direction ?? saved?.direction ?? "down",
    spacing: Math.max(24, Math.min(400, options.spacing)),
    caption: saved?.caption ?? "type",
    preserveManualRoutes: options.preserveManualRoutes ?? true,
    respectPins: options.respectPins,
    ...(options.nodeIds === undefined ? {} : { nodeIds: options.nodeIds }),
    ...(options.display === undefined ? {} : { display: options.display }),
  };
}

/** Fixed bends also require fixed anchors, including automatically placed named ports. */
function protectedAttachmentsMoved(
  document: ModelDocument,
  staged: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
): boolean {
  const before = projectView(document, profile, viewId),
    after = projectView(staged, profile, viewId);
  const selected = options.nodeIds && new Set(options.nodeIds),
    fixed = new Set<string>();
  const frames = viewGroupFrames(document, profile, before, options.display);
  for (const edge of visibleViewEdges(document, profile, before, frames))
    if (
      (options.preserveManualRoutes !== false && manual(edge)) ||
      (selected && !selected.has(edge.sourceOccurrenceId) && !selected.has(edge.targetOccurrenceId))
    ) {
      fixed.add(edge.sourceOccurrenceId);
      fixed.add(edge.targetOccurrenceId);
    }
  if (!fixed.size) return false;
  const oldPorts = portsForView(document, profile, before, options.display),
    newPorts = portsForView(staged, profile, after, options.display);
  return [...fixed].some(
    (id) =>
      signature({
        bounds: boundsFor(before.nodes[id]),
        ports: portTabs(oldPorts.get(id), before.nodes[id]),
      }) !==
      signature({
        bounds: boundsFor(after.nodes[id]),
        ports: portTabs(newPorts.get(id), after.nodes[id]),
      }),
  );
}

function visibleGeometry(document: ModelDocument, profile: Profile, viewId: string): string {
  const view = projectView(document, profile, viewId);
  return signature({
    nodes: view.nodes,
    edges: Object.fromEntries(
      Object.entries(view.edges).map(([id, edge]) => [
        id,
        {
          relationshipId: edge.relationshipId,
          sourceOccurrenceId: edge.sourceOccurrenceId,
          targetOccurrenceId: edge.targetOccurrenceId,
          ...geometryFor(edge),
        },
      ]),
    ),
    settings: settingsFor(document, viewId),
    nodeHints: view.nodeHints,
  });
}

/** The exact transaction returned to Apply must reproduce the geometry that was audited. */
function compose(
  document: ModelDocument,
  final: ModelDocument,
  profile: Profile,
  viewId: string,
  display?: DiagramDisplayOptions,
): ViewUpdate | undefined {
  const before = projectView(document, profile, viewId),
    after = projectView(final, profile, viewId);
  const visibleIds = new Set(
    visibleViewEdges(final, profile, after, viewGroupFrames(final, profile, after, display)).map(
      (edge) => edge.id,
    ),
  );
  const nodes: Record<string, Bounds> = {},
    edges: Record<string, EdgeGeometryPatch> = {};
  for (const [id, node] of Object.entries(after.nodes))
    if (signature(boundsFor(node)) !== signature(boundsFor(before.nodes[id])))
      nodes[id] = boundsFor(node);
  for (const [id, edge] of Object.entries(after.edges))
    if (
      signature(geometryFor(edge)) !== signature(geometryFor(before.edges[id])) ||
      (visibleIds.has(id) && (nodes[edge.sourceOccurrenceId] || nodes[edge.targetOccurrenceId]))
    )
      edges[id] = geometryFor(edge);
  const oldSettings = settingsFor(document, viewId),
    newSettings = settingsFor(final, viewId);
  const settings: ViewLayoutSettings | null | undefined =
    signature(oldSettings) === signature(newSettings) ? undefined : (newSettings ?? null);
  if (!Object.keys(nodes).length && !Object.keys(edges).length && settings === undefined) return;
  const update: ViewUpdate = {
    kind: "updateViewLayout",
    viewId,
    ...(Object.keys(nodes).length ? { nodes } : {}),
    ...(Object.keys(edges).length ? { edges } : {}),
    ...(settings === undefined ? {} : { settings }),
  };
  // A moved obstacle can trigger routing even when both endpoints stay put.
  // Freeze those paths as well; never allow a save to introduce unaudited bends.
  for (const patch of routeEditsForBoundsChanges(document, final, profile, [update])) {
    (update.edges ??= {})[patch.occurrenceId] = geometryFor(after.edges[patch.occurrenceId]);
  }
  const saved = applyOperations(document, profile, [update]);
  if (visibleGeometry(saved, profile, viewId) !== visibleGeometry(final, profile, viewId))
    throw new Error(
      "The saved layout would differ from its verified preview. Nothing was applied.",
    );
  return update;
}

/** Arrange with the selected algorithm, then route and verify that exact arrangement. */
export async function planBalancedAutoLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime: FiniteLayoutRuntime = {},
): Promise<SchematicLayoutPlan> {
  const balanced = isBalancedRouting(options),
    routeLabel = balanced ? "Balanced routing" : "Routing";
  if (
    !balanced &&
    options.resetRoutes === true &&
    !nonFreeformGroupLayoutRenderer(document, profile, viewId)
  ) {
    runtime.signal?.throwIfAborted();
    const view = projectView(document, profile, viewId),
      selected = options.nodeIds && new Set(options.nodeIds);
    const frames = viewGroupFrames(document, profile, view, options.display);
    const edges = Object.fromEntries(
      visibleViewEdges(document, profile, view, frames)
        .filter(
          (edge) =>
            !selected ||
            selected.has(edge.sourceOccurrenceId) ||
            selected.has(edge.targetOccurrenceId),
        )
        .map((edge) => [
          edge.id,
          { routing: null, routeMode: "auto" as const, routingPoints: [], labelPlacement: null },
        ]),
    );
    // Reset is an explicit scoped operation, including when no node can move.
    // Audit and arrange its actual baseline, then compose one transaction back
    // onto the original so overrides cannot reappear during a fallback.
    const baseline = Object.keys(edges).length
      ? applyOperations(document, profile, [{ kind: "updateViewLayout", viewId, edges }])
      : document;
    const plan = await planBalancedAutoLayout(
      baseline,
      profile,
      viewId,
      { ...options, resetRoutes: false, preserveManualRoutes: false },
      onProgress,
      runtime,
    );
    const final = plan.operations.length
      ? applyOperations(baseline, profile, plan.operations)
      : baseline;
    const update = compose(document, final, profile, viewId, options.display);
    runtime.signal?.throwIfAborted();
    const nodeCount = Object.keys(update?.nodes ?? {}).length,
      edgeCount = Object.keys(update?.edges ?? {}).length;
    return {
      ...plan,
      operations: update ? [update] : [],
      nodeCount,
      edgeCount,
      stats: { ...plan.stats, movedNodes: nodeCount },
    };
  }
  options = { ...options, preserveManualRoutes: options.preserveManualRoutes ?? balanced };
  const positionsOnly = !balanced && options.algorithm === "typed" && options.routeEdges === false;
  const check = () => runtime.signal?.throwIfAborted();
  check();
  // Intermediate placement is never a successful balanced checkpoint.
  const placementRuntime: FiniteLayoutRuntime = { ...runtime, checkpoint: undefined };
  const place = async (
    input: ModelDocument,
    inputProfile: Profile,
    inputViewId: string,
    inputOptions: FiniteLayoutOptions,
    progress?: LayoutProgressReporter,
    inputRuntime: FiniteLayoutRuntime = {},
  ): Promise<LayoutPlan> => {
    if (isSchematicLayout(inputOptions))
      return planSchematicLayout(input, inputProfile, inputViewId, inputOptions, progress, {
        placementOnly: true,
        check: () => inputRuntime.signal?.throwIfAborted(),
      });
    if (inputOptions.algorithm === "typed") {
      const { planTypedViewLayout } = await import("./typed-layout/engine.js");
      return planTypedViewLayout(
        input,
        inputProfile,
        inputViewId,
        { ...inputOptions, routeEdges: false },
        progress,
        inputRuntime,
      );
    }
    return planViewLayout(input, inputProfile, inputViewId, inputOptions, progress, inputRuntime);
  };
  const placement = options.preserveGroups
    ? await planGroupedPlacement(
        document,
        profile,
        viewId,
        options,
        place,
        onProgress,
        placementRuntime,
      )
    : await place(document, profile, viewId, options, onProgress, placementRuntime);
  check();
  const placementStats =
    "stats" in placement ? (placement as SchematicLayoutPlan).stats : undefined;
  const positionsPlan = (final: ModelDocument, warning?: string): SchematicLayoutPlan => {
    const update = warning ? undefined : compose(document, final, profile, viewId, options.display);
    const nodeCount = Object.keys(update?.nodes ?? {}).length,
      edgeCount = Object.keys(update?.edges ?? {}).length;
    return {
      ...placement,
      operations: update ? [update] : [],
      nodeCount,
      edgeCount,
      warnings: [...new Set([...placement.warnings, ...(warning ? [warning] : [])])],
      stats: {
        selectedNodes:
          options.nodeIds?.length ??
          Object.keys(projectView(document, profile, viewId).nodes).length,
        routedEdges: 0,
        preservedManualEdges: 0,
        failedEdges: 0,
        elkUsed: false,
        libavoidUsed: false,
        ...placementStats,
        movedNodes: nodeCount,
      },
    };
  };
  const routeCurrent = async (warning: string, includePlacementWarnings = false) => {
    if (positionsOnly) return positionsPlan(document, warning);
    const currentOptions = balanced
      ? options
      : { ...options, ...resolveConnectionPreferences(settingsFor(document, viewId)) };
    const plan = await planSchematicLayout(
      document,
      profile,
      viewId,
      routingOptions(document, viewId, currentOptions),
      onProgress,
      { check, preserveSettings: true },
    );
    return {
      ...plan,
      warnings: [
        ...new Set([
          warning,
          ...(includePlacementWarnings
            ? placement.warnings.map((message) => `Arrangement: ${message}`)
            : []),
          ...plan.warnings,
        ]),
      ],
    };
  };
  if (options.preserveGroups && nonFreeformGroupLayoutRenderer(document, profile, viewId))
    return positionsPlan(document);
  if (!placement.operations.length)
    return routeCurrent(
      positionsOnly
        ? "No node arrangement was proposed; saved geometry and settings were kept."
        : `No node arrangement was proposed. ${routeLabel} was evaluated at the current positions.`,
      true,
    );
  const staged = stagePlacement(document, profile, viewId, options, placement, positionsOnly);
  check();
  if (protectedAttachmentsMoved(document, staged, profile, viewId, options))
    return routeCurrent(
      "The proposed arrangement would move an attachment of a protected or out-of-scope connection. " +
        `Node positions and saved view settings were kept; ${routeLabel.toLowerCase()} was retried at the current positions.`,
    );
  let standardGeometryConflicts = 0;
  const audit: SchematicLayoutRuntime["routes"] = balanced
    ? undefined
    : ({ nodes, routes }) => {
        const after = measureBalancedRoutes(
          nodes,
          routes,
          resolveConnectionPreferences(settingsFor(staged, viewId), options),
        );
        // Standard sharing and point crossings remain governed by its policy.
        // Node moves can still block an unchanged Direct/Smooth or manual edge,
        // so node, caption and enclosing-content validity covers every route.
        standardGeometryConflicts =
          after.nodeCollisions +
          after.captionCollisions +
          after.invalidRoutes +
          after.selfIntersections;
      };
  if (positionsOnly) {
    const groupProblem =
      options.preserveGroups && groupedPlacementProblem(document, staged, profile, viewId, options);
    if (groupProblem)
      return positionsPlan(
        document,
        `${groupProblem} Node positions and saved view settings were kept.`,
      );
    // An empty routing scope reads every rendered path without changing any
    // bends. Placement alone can put an unrelated card across a saved edge.
    await planSchematicLayout(
      staged,
      profile,
      viewId,
      routingOptions(staged, viewId, { ...options, nodeIds: [] }),
      onProgress,
      { check, preserveSettings: true, routes: audit },
    );
    check();
    return standardGeometryConflicts
      ? positionsPlan(
          document,
          "The proposed arrangement would leave retained geometry conflicts. Node positions, routes and saved view settings were kept.",
        )
      : positionsPlan(staged);
  }
  const routed = await planSchematicLayout(
    staged,
    profile,
    viewId,
    routingOptions(staged, viewId, options),
    onProgress,
    { check, preserveSettings: true, routes: audit },
  );
  check();
  const metrics = routed.stats.balancedRouting?.after;
  const conflicts =
    metrics &&
    metrics.overlaps +
      metrics.nodeCollisions +
      metrics.captionCollisions +
      metrics.invalidRoutes +
      metrics.invalidCrossings +
      metrics.selfIntersections +
      metrics.spacingViolations;
  if (
    (balanced && (!metrics || conflicts)) ||
    routed.stats.failedEdges ||
    standardGeometryConflicts
  )
    return routeCurrent(
      `The proposed arrangement could not be combined with ${balanced ? "balanced" : "valid group-aware"} routes without unresolved connections or retained geometry conflicts. ` +
        `Node positions and saved view settings were kept; ${routeLabel.toLowerCase()} was retried at the current positions.`,
      true,
    );
  const final = routed.operations.length
    ? applyOperations(staged, profile, routed.operations)
    : staged;
  const groupProblem =
    options.preserveGroups && groupedPlacementProblem(document, final, profile, viewId, options);
  if (groupProblem)
    return routeCurrent(`${groupProblem} Node positions and saved view settings were kept.`, true);
  onProgress?.({ stage: "verifying" });
  const update = compose(document, final, profile, viewId, options.display);
  check();
  const nodeCount = Object.keys(update?.nodes ?? {}).length,
    edgeCount = Object.keys(update?.edges ?? {}).length;
  const balancedRouting = balanced
    ? { ...routed.stats.balancedRouting!, beforeStage: "after-layout" as const }
    : undefined;
  onProgress?.({ stage: "finalizing" });
  return {
    ...placement,
    operations: update ? [update] : [],
    nodeCount,
    edgeCount,
    warnings: [...new Set([...placement.warnings, ...routed.warnings])],
    stats: {
      ...placementStats,
      ...routed.stats,
      elkUsed: placementStats?.elkUsed ?? routed.stats.elkUsed,
      movedNodes: nodeCount,
      ...(balancedRouting ? { balancedRouting } : {}),
    },
  };
}
