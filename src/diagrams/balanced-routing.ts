import {
  BALANCED_ROUTING_DEFAULTS,
  balancedCaptionMeetsRoute,
  balancedFeatureObstacles,
  balancedRouteCaption,
  balancedRouteProblems,
  coincidentCrossingPoints,
  measureBalancedPair,
  type PreparedBalancedRoute,
  prepareBalancedRoute,
} from "./balanced-route-geometry.js";
import { resolveConnectionPreferences } from "./connection-preferences.js";
import type { Bounds, EdgeGeometry, EdgeLabelPlacement, Point } from "./contracts.js";
import { centerBodyAnchor, orthogonalBodyAnchor } from "./edge-anchors.js";
import { portTabs } from "./port-geometry.js";
import { assignSchematicEndpointLanes, type SchematicEndpoint } from "./schematic-endpoints.js";
import {
  inflate,
  measureSchematicCaption,
  overlaps,
  SchematicSpatialIndex,
  samePoint,
  schematicRound,
  simplifyOrthogonal,
} from "./schematic-geometry.js";
import {
  schematicGroupEndpoints,
  schematicGroupObstacles,
  schematicGroupPathProblem,
  schematicNodeObstacles,
  schematicObstacleIndex,
} from "./schematic-groups.js";
import { distinctSchematicPath, quickSchematicPath } from "./schematic-lanes.js";
import { schematicPathProblem } from "./schematic-route-validation.js";
import {
  type SchematicRoutingOptions,
  type SchematicRoutingResult,
  schematicEndpoint,
  schematicEndpointPreferences,
} from "./schematic-routing.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import { SchematicWorkBudget } from "./schematic-work-budget.js";

export interface BalancedRoutingDiagnostics {
  unresolved: { edgeId: string; reason: string }[];
  refinements: number;
  workUnits: number;
  workLimit: number;
  budgetExhausted: boolean;
  candidateEvaluations: number;
}
type Obstacle = Bounds & { id: string };
interface Candidate {
  route: SchematicRoutedEdge;
  geometry: EdgeGeometry;
  prepared: PreparedBalancedRoute;
  cost: number;
  original: boolean;
}
const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const pathKey = (points: readonly Point[]) =>
  JSON.stringify(points.map((point) => [schematicRound(point.x), schematicRound(point.y)]));
const samePath = (a: readonly Point[], b: readonly Point[]) =>
  a.length === b.length && a.every((point, index) => samePoint(point, b[index]));
const geometryOf = (edge: SchematicEdge): EdgeGeometry => ({
  ...(edge.occurrence.routing === undefined ? {} : { routing: edge.occurrence.routing }),
  ...(edge.occurrence.routeMode === undefined ? {} : { routeMode: edge.occurrence.routeMode }),
  ...(edge.occurrence.routingPoints === undefined
    ? {}
    : { routingPoints: edge.occurrence.routingPoints.map((point) => ({ ...point })) }),
  ...(edge.occurrence.labelPlacement === undefined
    ? {}
    : { labelPlacement: edge.occurrence.labelPlacement }),
});

/** Same attachment rules as the SVG renderer; no synthetic center-to-center obstacle paths. */
export function originalBalancedRoute(
  edge: SchematicEdge,
  nodes: ReadonlyMap<string, SchematicNode>,
): SchematicRoutedEdge | undefined {
  const { source, target } = schematicGroupEndpoints(nodes, edge);
  if (!source || !target) return;
  const center = (node: SchematicNode) => ({
    x: node.occurrence.x + node.occurrence.width / 2,
    y: node.occurrence.y + node.occurrence.height / 2,
  });
  const port = (node: SchematicNode, id?: string) => {
    const tab =
      node.slotDisplay !== "collapsed" && id !== undefined
        ? portTabs(node.ports, node.occurrence).find((tab) => tab.id === id)
        : undefined;
    return tab
      ? { x: node.occurrence.x + tab.anchor.x, y: node.occurrence.y + tab.anchor.y }
      : undefined;
  };
  const a = port(source, edge.relationship.sourcePortId),
    b = port(target, edge.relationship.targetPortId);
  const bends = edge.occurrence.routingPoints?.length
    ? edge.occurrence.routingPoints
    : source === target
      ? [
          {
            x: source.occurrence.x + source.occurrence.width + 36,
            y: source.occurrence.y + source.occurrence.height / 3,
          },
          { x: source.occurrence.x + source.occurrence.width + 36, y: source.occurrence.y - 36 },
          { x: source.occurrence.x + source.occurrence.width / 2, y: source.occurrence.y - 36 },
        ]
      : [];
  const anchor = (node: SchematicNode, toward: Point) =>
    (edge.occurrence.routeMode === "auto" &&
      bends.length &&
      (edge.occurrence.routing ?? "orthogonal-rounded") === "orthogonal-rounded"
      ? orthogonalBodyAnchor
      : centerBodyAnchor)(node.occurrence, node.type.shape, toward);
  return {
    edge,
    points: [
      a ?? anchor(source, bends[0] ?? b ?? center(target)),
      ...bends.map((point) => ({ ...point })),
      b ?? anchor(target, bends.at(-1) ?? a ?? center(source)),
    ],
  };
}

function routeWithGeometry(
  edge: SchematicEdge,
  points: readonly Point[],
  geometry: EdgeGeometry,
): SchematicRoutedEdge {
  return { edge: { ...edge, occurrence: { ...edge.occurrence, ...geometry } }, points };
}

/** Label candidates stay on the same route; a collision is never accepted at a finite penalty. */
export function balancedCaptionPlacement(
  route: SchematicRoutedEdge,
  nodes: readonly SchematicNode[],
  others: readonly PreparedBalancedRoute[],
  preferred?: EdgeLabelPlacement | null,
): EdgeLabelPlacement | null | undefined {
  if (!route.edge.caption.trim()) return preferred;
  const size = measureSchematicCaption(route.edge.caption.replace(/\r\n?/g, "\n")),
    prepared = prepareBalancedRoute(route, nodes);
  const clear = (placement: EdgeLabelPlacement | null | undefined) => {
    const caption = balancedRouteCaption(route, placement);
    if (
      !caption ||
      nodes.some((node) =>
        schematicNodeObstacles(node, route.edge).some((bounds) =>
          overlaps(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance), bounds),
        ),
      ) ||
      schematicGroupPathProblem(route.points, nodes, route.edge, [caption])
    )
      return false;
    if (balancedCaptionMeetsRoute(caption, prepared)) return false;
    return others.every(
      (other) =>
        !balancedCaptionMeetsRoute(caption, other) &&
        !other.captions.some((otherCaption) =>
          overlaps(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance), otherCaption),
        ),
    );
  };
  if (clear(preferred)) return preferred;
  const segments = route.points
    .slice(1)
    .map((b, segment) => {
      const a = route.points[segment],
        length = Math.hypot(b.x - a.x, b.y - a.y);
      return { segment, length, horizontal: Math.abs(a.y - b.y) < 0.001 };
    })
    .filter((part) => part.length > 2)
    .sort(
      (a, b) =>
        Number(b.horizontal) - Number(a.horizontal) || b.length - a.length || a.segment - b.segment,
    );
  for (const part of segments) {
    const margin = (part.horizontal ? size.width / 2 + 8 : size.height / 2 + 8) / part.length;
    // A short endpoint segment can still carry a clear offset caption. Its
    // rectangle may overhang the segment while clearing every actual node,
    // marker and path; the exact guards above decide whether it is usable.
    const ratios =
      margin >= 0.5
        ? [0.5]
        : [0.5, Math.max(margin, 0.25), Math.min(1 - margin, 0.75), margin, 1 - margin];
    const offsets = part.horizontal
      ? [-12, 24, -32, 44, -52, 64]
      : [-(size.width / 2 + 12), size.width / 2 + 12, -(size.width / 2 + 32), size.width / 2 + 32];
    for (const ratio of ratios)
      for (const offset of offsets) {
        const placement = { segment: part.segment, ratio: schematicRound(ratio), offset };
        if (clear(placement)) return placement;
      }
  }
  // `undefined` is a legal default placement; use the caller's explicit validity
  // check below to distinguish it from an exhausted label search.
}

/** Deterministic bounded route-only search; all candidates pass rendered hard geometry checks. */
export function routeBalancedEdges(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  options: SchematicRoutingOptions = {},
): SchematicRoutingResult {
  const preferences = resolveConnectionPreferences(undefined, options);
  const clearance = preferences.minimumNodeEdgeDistance,
    gap = preferences.minimumEdgeDistance;
  const diagnostics: BalancedRoutingDiagnostics = {
    unresolved: [],
    refinements: 0,
    workUnits: 0,
    workLimit: BALANCED_ROUTING_DEFAULTS.workLimit,
    budgetExhausted: false,
    candidateEvaluations: 0,
  };
  const result: SchematicRoutingResult = {
    edges: {},
    paths: {},
    warnings: [],
    failed: [],
    balanced: diagnostics,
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
  const budget = new SchematicWorkBudget(BALANCED_ROUTING_DEFAULTS.workLimit, options.shouldStop);
  const consume = (units: number) =>
    budget.consume(units) && (options.workBudget?.consume(units) ?? true);
  const stopped = () =>
    budget.exhausted || options.workBudget?.exhausted || options.shouldStop?.() === true;
  let refining = false;
  const refinementLimit = budget.limit * 0.9;
  // Keep the last tenth for the mandatory full-result validity sweep. An
  // optional improvement cannot spend the budget needed to verify its result.
  const searchStopped = () =>
    stopped() || (refining && budget.used >= refinementLimit) || !consume(64);
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const originals = new Map(
    edges.flatMap((edge) => {
      const route = originalBalancedRoute(edge, byId);
      return route ? [[edge.occurrence.id, route] as const] : [];
    }),
  );
  const fixed = [...(options.fixedRoutes ?? [])].sort((a, b) =>
    compareId(a.edge.occurrence.id, b.edge.occurrence.id),
  );
  const chosen = new Map<string, Candidate>(),
    unresolved = new Map<string, string>();
  const originalClear = new Set<string>();
  for (const [id, route] of originals) {
    const prepared = prepareBalancedRoute(route, nodes);
    if (!consume(Math.max(1, prepared.pieces.length * (prepared.pieces.length + nodes.length))))
      break;
    if (!balancedRouteProblems(prepared, nodes, preferences).problem) originalClear.add(id);
  }
  const ordered = [...edges].sort(
    (a, b) =>
      Number(originalClear.has(b.occurrence.id)) - Number(originalClear.has(a.occurrence.id)) ||
      compareId(a.occurrence.id, b.occurrence.id),
  );
  const availableRoutes = (exclude: string) => [
    ...fixed,
    ...[...chosen].filter(([id]) => id !== exclude).map(([, candidate]) => candidate.route),
    ...[...originals]
      .filter(
        ([id]) => id !== exclude && originalClear.has(id) && !chosen.has(id) && !unresolved.has(id),
      )
      .map(([, route]) => route),
    ...[...unresolved.keys()]
      .filter((id) => id !== exclude)
      .flatMap((id) => (originals.has(id) ? [originals.get(id)!] : [])),
  ];

  const choose = (
    edge: SchematicEdge,
    others: readonly SchematicRoutedEdge[],
    retained?: Candidate,
  ): { candidate?: Candidate; reason: string } => {
    const baseRectangles = schematicGroupObstacles(nodes, edge, clearance),
      baseIndex = schematicObstacleIndex(baseRectangles);
    const endpointNodes = schematicGroupEndpoints(byId, edge),
      endpointMap = new Map(byId);
    if (endpointNodes.source)
      endpointMap.set(endpointNodes.source.occurrence.id, endpointNodes.source);
    if (endpointNodes.target)
      endpointMap.set(endpointNodes.target.occurrence.id, endpointNodes.target);
    const otherPrepared = others.map((route) => prepareBalancedRoute(route, nodes)),
      checked = new Set<string>();
    const unassessable = otherPrepared.find((route) => !route.valid);
    if (unassessable)
      return {
        reason: `retained edge ${unassessable.route.edge.occurrence.id} cannot be assessed: ${unassessable.problem ?? "invalid rendered geometry"}`,
      };
    let best = retained,
      reason = "no clear route within the bounded candidate search";
    const existingCrossings: Point[] = [];
    for (let i = 0; i < otherPrepared.length; i++)
      for (let j = 0; j < i; j++) {
        if (!consume(Math.max(1, otherPrepared[i].pieces.length * otherPrepared[j].pieces.length)))
          return { candidate: best, reason: "routing search budget exhausted" };
        existingCrossings.push(
          ...measureBalancedPair(otherPrepared[i], otherPrepared[j], gap).crossings,
        );
      }
    const interaction = (prepared: PreparedBalancedRoute): { cost: number; reason?: string } => {
      let cost = prepared.length + prepared.bends.length * BALANCED_ROUTING_DEFAULTS.bendPenalty;
      const crossingPoints: Point[] = [];
      for (const other of otherPrepared) {
        const pair = measureBalancedPair(prepared, other, gap);
        if (pair.problem) return { cost, reason: pair.problem };
        cost += pair.crossingCost;
        crossingPoints.push(...pair.crossings);
      }
      if (coincidentCrossingPoints(crossingPoints).length)
        return { cost, reason: "a coincident crossing with multiple edges looks like a junction" };
      for (let i = 0; i < crossingPoints.length; i++)
        for (const other of [...existingCrossings, ...crossingPoints.slice(0, i)])
          if (
            Math.hypot(crossingPoints[i].x - other.x, crossingPoints[i].y - other.y) <
            BALANCED_ROUTING_DEFAULTS.crossingClusterDistance
          )
            cost += BALANCED_ROUTING_DEFAULTS.crossingClusterPenalty;
      return { cost };
    };
    if (best) {
      const assessed = interaction(best.prepared);
      best = assessed.reason ? undefined : { ...best, cost: assessed.cost };
    }
    const check = (
      points: readonly Point[],
      geometry: EdgeGeometry,
      original = false,
      endpoints?: { source: SchematicEndpoint; target: SchematicEndpoint },
    ) => {
      const key = pathKey(points) + JSON.stringify(geometry.labelPlacement ?? null);
      if (
        checked.has(key) ||
        (refining && budget.used >= refinementLimit) ||
        !consume(Math.max(1, points.length * (nodes.length + others.length * 8)))
      )
        return;
      checked.add(key);
      diagnostics.candidateEvaluations++;
      if (endpoints) {
        const problem = schematicPathProblem(
          points,
          endpoints.source,
          endpoints.target,
          baseIndex,
          clearance,
        );
        if (problem) {
          reason = problem;
          return;
        }
      }
      let candidateRoute = routeWithGeometry(edge, points, geometry);
      const placement = balancedCaptionPlacement(
        candidateRoute,
        nodes,
        otherPrepared,
        geometry.labelPlacement,
      );
      if (placement !== geometry.labelPlacement)
        geometry = { ...geometry, labelPlacement: placement ?? null };
      candidateRoute = routeWithGeometry(edge, points, geometry);
      const prepared = prepareBalancedRoute(candidateRoute, nodes);
      if (
        !consume(
          Math.max(
            1,
            prepared.pieces.length *
              (prepared.pieces.length +
                nodes.length +
                otherPrepared.reduce((count, other) => count + other.pieces.length, 0)),
          ),
        )
      )
        return;
      const own = balancedRouteProblems(prepared, nodes, preferences);
      if (own.problem) {
        reason = own.problem;
        return;
      }
      const assessed = interaction(prepared);
      if (assessed.reason) {
        reason = assessed.reason;
        return;
      }
      const cost = assessed.cost;
      // Sub-unit changes are not a useful reason to rewrite an existing route.
      if (
        !best ||
        cost < best.cost - 0.01 ||
        (Math.abs(cost - best.cost) <= 0.01 && original && !best.original)
      )
        best = { route: candidateRoute, geometry, prepared, cost, original };
    };
    const original = originals.get(edge.occurrence.id);
    if (!retained && original) check(original.points, geometryOf(edge), true);
    if (stopped() || (refining && budget.used >= refinementLimit))
      return { candidate: best, reason: "routing search budget exhausted" };
    const { source: sourceNode, target: targetNode } = endpointNodes;
    if (!sourceNode || !targetNode)
      return { candidate: best, reason: "a visible endpoint is unavailable" };
    const a = sourceNode.occurrence,
      b = targetNode.occurrence;
    const lowerBound = Math.hypot(
      Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
      Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height),
    );
    if (best && best.cost <= lowerBound + 0.01) return { candidate: best, reason };
    const self = sourceNode === targetNode;
    const sourceSides = schematicEndpointPreferences(sourceNode, targetNode, self, "source");
    const targetSides = schematicEndpointPreferences(targetNode, sourceNode, self, "target");
    const pairs = sourceSides
      .flatMap((source, i) => targetSides.map((target, j) => ({ source, target, order: i + j })))
      .sort((a, b) => a.order - b.order);
    const endpointKeys = new Set<string>();
    // The wider search envelope reserves room for the renderer's 10-unit
    // rounded corners. Tight corridors get a second pass with exact clearance.
    for (const extra of [10, 0]) {
      if (stopped() || (refining && budget.used >= refinementLimit)) break;
      const rectangles = schematicGroupObstacles(nodes, edge, clearance + extra);
      const index = new SchematicSpatialIndex<Obstacle>();
      rectangles.forEach((rect) => index.add(rect));
      for (const other of otherPrepared)
        for (const [i, rect] of balancedFeatureObstacles(other).entries()) {
          // A shared named port must remain reachable. Its tiny outward fan is
          // assessed by the exact validator instead of a square marker obstacle.
          const sourceShared =
            edge.relationship.sourcePortId !== undefined &&
            other.route.edge.relationship.sourcePortId === edge.relationship.sourcePortId &&
            other.route.edge.occurrence.sourceOccurrenceId === edge.occurrence.sourceOccurrenceId;
          const targetShared =
            edge.relationship.targetPortId !== undefined &&
            other.route.edge.relationship.targetPortId === edge.relationship.targetPortId &&
            other.route.edge.occurrence.targetOccurrenceId === edge.occurrence.targetOccurrenceId;
          if (
            (sourceShared || targetShared) &&
            i >= other.bends.length &&
            i < other.bends.length + other.markers.length
          )
            continue;
          const obstacle = {
            ...rect,
            id: `balanced-feature:${other.route.edge.occurrence.id}:${i}`,
          };
          rectangles.push(obstacle);
          index.add(obstacle);
        }
      for (const [pairIndex, pair] of pairs.entries()) {
        if (stopped() || (refining && budget.used >= refinementLimit)) break;
        const source = schematicEndpoint(
          sourceNode,
          edge.relationship.sourcePortId,
          [pair.source],
          baseIndex,
          clearance + extra,
        );
        const target = schematicEndpoint(
          targetNode,
          edge.relationship.targetPortId,
          [pair.target],
          baseIndex,
          clearance + extra,
        );
        if (!source || !target) {
          reason = "no clear fixed endpoint or slot departure";
          continue;
        }
        const work = [{ edge, source, target }];
        if (
          assignSchematicEndpointLanes(
            work,
            endpointMap,
            baseIndex,
            others,
            false,
            searchStopped,
            gap + 10,
            true,
            true,
          ).has(edge.occurrence.id)
        ) {
          reason = "no clear distinct attachment lane";
          continue;
        }
        const endpointKey = JSON.stringify([source.lead, target.lead]);
        if (endpointKeys.has(endpointKey)) continue;
        endpointKeys.add(endpointKey);
        const occupied = others.map((route) => route.points);
        const proposed = (core: Point[] | undefined) => {
          if (!core?.length) return;
          let points = simplifyOrthogonal([...source.lead, ...core, ...[...target.lead].reverse()]);
          if (points.length === 2)
            points = [
              points[0],
              {
                x: schematicRound((points[0].x + points[1].x) / 2),
                y: schematicRound((points[0].y + points[1].y) / 2),
              },
              points[1],
            ];
          const geometry: EdgeGeometry = {
            ...(edge.occurrence.routing === undefined ? {} : { routing: edge.occurrence.routing }),
            routeMode: "auto",
            routingPoints: points.slice(1, -1),
            labelPlacement: null,
          };
          const reconstructed = originalBalancedRoute(
            { ...edge, occurrence: { ...edge.occurrence, ...geometry } },
            byId,
          );
          if (!reconstructed || !samePath(reconstructed.points, points)) {
            reason = "saved attachment reconstruction changes the route";
            return;
          }
          check(points, geometry, false, { source, target });
        };
        const core = quickSchematicPath(
          source.stub,
          target.stub,
          rectangles,
          index,
          occupied,
          searchStopped,
          BALANCED_ROUTING_DEFAULTS.crossingPenalty,
          gap + 10,
          occupied,
        );
        proposed(core);
        // Detailed search is bounded to the leading endpoint choices or an
        // otherwise unresolved edge; native WASM is unnecessary for this mode.
        if (!stopped() && (!best || pairIndex < 2)) {
          result.repairAttempts++;
          proposed(
            distinctSchematicPath(
              source.stub,
              target.stub,
              rectangles,
              index,
              occupied,
              core ?? [],
              searchStopped,
              BALANCED_ROUTING_DEFAULTS.crossingPenalty,
              gap + 10,
              occupied,
            ),
          );
        }
      }
      if (best) break;
    }
    return {
      candidate: best,
      reason: stopped() && !best ? "routing search budget exhausted" : reason,
    };
  };

  options.onProgress?.({ stage: "routing", completed: 0, total: edges.length });
  for (const [index, edge] of ordered.entries()) {
    const selected = choose(edge, availableRoutes(edge.occurrence.id));
    if (selected.candidate) chosen.set(edge.occurrence.id, selected.candidate);
    else unresolved.set(edge.occurrence.id, selected.reason);
    options.onProgress?.({ stage: "routing", completed: index + 1, total: edges.length });
  }
  // One stable improvement pass accounts for routes chosen later in the first
  // pass. An original route wins ties; the refinement cannot introduce churn.
  refining = true;
  for (const edge of ordered) {
    if (stopped() || budget.used >= refinementLimit) break;
    const current = chosen.get(edge.occurrence.id);
    if (!current) continue;
    const others = availableRoutes(edge.occurrence.id),
      preparedOthers = others.map((route) => prepareBalancedRoute(route, nodes));
    let validCurrent = !balancedRouteProblems(current.prepared, nodes, preferences).problem;
    let currentCost =
      current.prepared.length +
      current.prepared.bends.length * BALANCED_ROUTING_DEFAULTS.bendPenalty;
    for (const other of preparedOthers) {
      const pair = measureBalancedPair(current.prepared, other, gap);
      if (pair.problem) validCurrent = false;
      currentCost += pair.crossingCost;
    }
    const selected = choose(
      edge,
      others,
      validCurrent ? { ...current, cost: currentCost } : undefined,
    );
    if (selected.candidate) {
      if (
        pathKey(selected.candidate.route.points) !== pathKey(current.route.points) ||
        JSON.stringify(selected.candidate.geometry.labelPlacement) !==
          JSON.stringify(current.geometry.labelPlacement)
      )
        diagnostics.refinements++;
      chosen.set(edge.occurrence.id, selected.candidate);
    } else {
      chosen.delete(edge.occurrence.id);
      unresolved.set(edge.occurrence.id, selected.reason);
    }
  }
  refining = false;
  // Failed edges retain their original visible route. Remove proposals that
  // would conflict with it, repeating only when removal adds a retained route.
  // This is a validity sweep, not an unbounded retry of the path search.
  audit: for (let pass = 0; pass <= edges.length; pass++) {
    let changed = false;
    for (const edge of ordered) {
      const candidate = chosen.get(edge.occurrence.id);
      if (!candidate) continue;
      let conflict: { other: PreparedBalancedRoute; reason: string } | undefined;
      const crossingPoints: Point[] = [];
      for (const otherRoute of availableRoutes(edge.occurrence.id)) {
        const other = prepareBalancedRoute(otherRoute, nodes);
        if (!other.valid) {
          conflict = {
            other,
            reason: `unassessable rendered geometry (${other.problem ?? "invalid route"})`,
          };
          break;
        }
        if (!consume(Math.max(1, candidate.prepared.pieces.length * other.pieces.length))) {
          for (const id of chosen.keys())
            unresolved.set(id, "complete-view validation budget exhausted");
          chosen.clear();
          break audit;
        }
        const pair = measureBalancedPair(candidate.prepared, other, gap);
        if (pair.problem) {
          conflict = { other, reason: pair.problem };
          break;
        }
        crossingPoints.push(...pair.crossings);
        if (coincidentCrossingPoints(crossingPoints).length)
          conflict = {
            other,
            reason: "a coincident crossing with multiple edges looks like a junction",
          };
        if (conflict) break;
      }
      if (!conflict) continue;
      chosen.delete(edge.occurrence.id);
      unresolved.set(
        edge.occurrence.id,
        `${conflict.reason} with retained edge ${conflict.other.route.edge.occurrence.id}`,
      );
      changed = true;
    }
    if (!changed) break;
  }
  for (const [id, candidate] of chosen) {
    result.edges[id] = candidate.geometry;
    result.paths[id] = candidate.route.points.map((point) => ({ ...point }));
    if (candidate.original) result.reusedRoutes++;
    else result.fastPathCandidates++;
  }
  for (const [edgeId, reason] of [...unresolved].sort(([a], [b]) => compareId(a, b))) {
    diagnostics.unresolved.push({ edgeId, reason });
    result.failed.push(edgeId);
    result.warnings.push(
      `Edge ${edgeId}: ${reason}; unresolved original route retained and excluded from the valid partial proposal.`,
    );
  }
  diagnostics.workUnits = budget.used;
  diagnostics.budgetExhausted = stopped();
  result.refinementAborted = stopped();
  result.invalidatedRoutes = edges.filter(
    (edge) =>
      edge.occurrence.routeMode === "auto" &&
      edge.occurrence.routingPoints?.length &&
      !chosen.get(edge.occurrence.id)?.original,
  ).length;
  return result;
}
