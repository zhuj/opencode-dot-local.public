import { viewRoutePoints } from "./client/view-route-geometry.js";
import { effectiveEdgeRouting, resolveConnectionPreferences } from "./connection-preferences.js";
import {
  groupEndpointBounds,
  viewGroupFrames,
  visibleViewEdges,
} from "./container-presentation.js";
import {
  type Bounds,
  type DiagramView,
  DomainError,
  type EdgeOccurrence,
  type ModelDocument,
  type Operation,
  type Point,
  type Profile,
} from "./contracts.js";
import { edgeLabelBindings, resolveEdgeLabelGeometry } from "./edge-label-geometry.js";
import { EdgeSpacingIndex } from "./edge-spacing.js";
import { nodePortLayoutBounds, portTabs } from "./port-geometry.js";
import { portsForView } from "./port-placement.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";
import { inflate } from "./schematic-geometry.js";
import { routeSchematicEdgesSync } from "./schematic-routing.js";
import { type SchematicRoutedEdge, schematicSegmentCrossesBounds } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import { SchematicWorkBudget } from "./schematic-work-budget.js";

const same = (left: number, right: number) => Math.abs(left - right) < 0.01;
const center = (bounds: Bounds): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});
const equalBounds = (left: Bounds, right: Bounds) =>
  left.x === right.x &&
  left.y === right.y &&
  left.width === right.width &&
  left.height === right.height;
const horizontal = (from: Point, to: Point) =>
  same(from.y, to.y) || (!same(from.x, to.x) && Math.abs(to.x - from.x) >= Math.abs(to.y - from.y));

/**
 * Rebase terminal runs on virtual body centers (or fixed named-port anchors).
 * Interior route choices remain in place. Endpoints are clipped only when drawn;
 * a previous border intersection must never become the next editing anchor.
 */
export function recenterOrthogonalRoute(
  route: readonly Point[],
  source: Point,
  target: Point,
): Point[] {
  if (route.length < 2) return [];
  const last = route.length - 1;
  const sourceHorizontal = horizontal(route[0], route[1]);
  const sourceAxis = sourceHorizontal ? "y" : "x",
    sourceAlong = sourceHorizontal ? "x" : "y";
  const targetHorizontal = horizontal(route[last - 1], route[last]);
  const targetAxis = targetHorizontal ? "y" : "x";
  // A formerly straight connection needs a new parallel terminal run when one
  // endpoint moves sideways. Reuse an existing middle coordinate when possible.
  if (route.length === 2 || route.every((point) => same(point[sourceAxis], route[0][sourceAxis]))) {
    if (same(source[sourceAxis], target[sourceAxis])) {
      return [
        { ...route[0], ...source },
        ...route.slice(1, -1).map((point) => ({ ...point, [sourceAxis]: source[sourceAxis] })),
        { ...route[last], ...target },
      ];
    }
    const inner = route.slice(1, -1).map((point) => ({ ...point }));
    if (!inner.length) {
      const middle = (source[sourceAlong] + target[sourceAlong]) / 2;
      return [
        { ...route[0], ...source },
        { ...source, [sourceAlong]: middle },
        { ...target, [sourceAlong]: middle },
        { ...route[last], ...target },
      ];
    }
    const split = Math.floor((inner.length - 1) / 2);
    for (let index = 0; index < inner.length; index++)
      inner[index][sourceAxis] = index <= split ? source[sourceAxis] : target[sourceAxis];
    if (inner.length === 1) inner.push({ ...target, [sourceAlong]: inner[0][sourceAlong] });
    else if (!same(inner[split][sourceAlong], inner[split + 1][sourceAlong]))
      inner.splice(split + 1, 0, { ...source, [sourceAlong]: inner[split + 1][sourceAlong] });
    return [{ ...route[0], ...source }, ...inner, { ...route[last], ...target }];
  }
  const points = route.map((point) => ({ ...point }));
  points[0] = { ...route[0], ...source };
  points[last] = { ...route[last], ...target };
  let firstEnd = 0;
  while (firstEnd + 1 < last && same(route[firstEnd + 1][sourceAxis], route[0][sourceAxis]))
    firstEnd++;
  for (let index = 1; index <= firstEnd; index++) points[index][sourceAxis] = source[sourceAxis];
  let lastStart = last;
  while (lastStart - 1 > 0 && same(route[lastStart - 1][targetAxis], route[last][targetAxis]))
    lastStart--;
  for (let index = lastStart; index < last; index++) points[index][targetAxis] = target[targetAxis];
  // Some planned routes have a diagonal terminal fan. Keep that authored point
  // and introduce a center-facing elbow instead of moving the interior fan.
  if (
    lastStart === last &&
    !same(points[last - 1].x, target.x) &&
    !same(points[last - 1].y, target.y)
  )
    points.splice(
      last,
      0,
      targetHorizontal
        ? { x: points[last - 1].x, y: target.y }
        : { x: target.x, y: points[last - 1].y },
    );
  if (firstEnd === 0 && !same(points[1].x, source.x) && !same(points[1].y, source.y))
    points.splice(
      1,
      0,
      sourceHorizontal ? { x: points[1].x, y: source.y } : { x: source.x, y: points[1].y },
    );
  return points;
}

type RouteEdit = Extract<Operation, { kind: "updateEdgeOccurrence" }>;

/**
 * Bounds-only edits share this normalization across persistence and optimistic
 * projection. Explicit routes from a layout or a rigid group move take priority.
 */
export function routeEditsForBoundsChanges(
  before: ModelDocument,
  after: ModelDocument,
  profile: Profile | undefined,
  operations: readonly Operation[],
  warnings?: string[],
  onAutomaticRoutingRead?: (viewId: string) => void,
): RouteEdit[] {
  const changed = new Map<string, Set<string>>(),
    explicit = new Map<string, Set<string>>();
  const added = new Map<string, Set<string>>();
  const mark = (map: Map<string, Set<string>>, viewId: string, ids: readonly string[]) => {
    const values = map.get(viewId) ?? new Set<string>();
    ids.forEach((id) => values.add(id));
    map.set(viewId, values);
  };
  for (const operation of operations) {
    if (operation.kind === "updateNodeOccurrence")
      mark(changed, operation.viewId, [operation.occurrenceId]);
    if (operation.kind === "updateViewLayout") {
      mark(changed, operation.viewId, Object.keys(operation.nodes ?? {}));
      mark(
        explicit,
        operation.viewId,
        Object.entries(operation.edges ?? {})
          .filter(([, patch]) => patch.routingPoints !== undefined)
          .map(([id]) => id),
      );
    }
    if (operation.kind === "updateEdgeOccurrence" && operation.routingPoints !== undefined)
      mark(explicit, operation.viewId, [operation.occurrenceId]);
    // Moving a backing route or its caption moves its label endpoints even
    // though no persisted node bounds changed.
    if (operation.kind === "updateEdgeOccurrence" && !changed.has(operation.viewId))
      changed.set(operation.viewId, new Set());
    if (
      operation.kind === "updateEdgeOccurrence" &&
      operation.routeMode === "auto" &&
      operation.routingPoints === undefined
    ) {
      // @all creates its occurrence through createRelationship; the companion
      // auto-mode patch identifies a newly projected connection without bends.
      mark(added, operation.viewId, [operation.occurrenceId]);
      if (!changed.has(operation.viewId)) changed.set(operation.viewId, new Set());
    }
    // Re-adding an occurrence restores its complete route, including an
    // intentionally implicit route with no saved bends. Do not derive it again
    // from the removed occurrence's geometry during the same bounds edit.
    if (operation.kind === "addEdgeOccurrence") {
      if (
        operation.occurrence.routeMode === "auto" &&
        operation.occurrence.routingPoints === undefined
      )
        mark(added, operation.viewId, [operation.occurrence.id]);
      else mark(explicit, operation.viewId, [operation.occurrence.id]);
      if (!changed.has(operation.viewId)) changed.set(operation.viewId, new Set());
    }
  }
  const view = (document: ModelDocument, id: string): DiagramView | undefined =>
    id === ALL_VIEW_ID
      ? profile
        ? projectView(document, profile, id)
        : undefined
      : document.views[id];
  const types = new Map(profile?.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile?.edgeTypes.map((type) => [type.id, type]));
  const result: RouteEdit[] = [];
  for (const [viewId, candidates] of changed) {
    const savedOldView = view(before, viewId),
      savedNextView = view(after, viewId);
    if (!savedOldView || !savedNextView) continue;
    const oldBindings = edgeLabelBindings(before, savedOldView),
      nextBindings = edgeLabelBindings(after, savedNextView);
    const oldLabels =
      profile && oldBindings.size
        ? resolveEdgeLabelGeometry(before, profile, savedOldView)
        : undefined;
    const nextLabels =
      profile && nextBindings.size
        ? resolveEdgeLabelGeometry(after, profile, savedNextView)
        : undefined;
    const oldView = oldLabels ? { ...savedOldView, nodes: oldLabels.nodes } : savedOldView;
    const nextView = nextLabels ? { ...savedNextView, nodes: nextLabels.nodes } : savedNextView;
    const preferences = resolveConnectionPreferences(
      viewId === ALL_VIEW_ID ? after.allLayout?.layout : nextView.layout,
    );
    // A reintroduced edge is a full historical restore, not a newly drawn edge.
    const newEdges = new Set([...(added.get(viewId) ?? [])].filter((id) => !oldView.edges[id]));
    for (const id of added.get(viewId) ?? []) if (oldView.edges[id]) mark(explicit, viewId, [id]);
    const moved = new Set(
      [...new Set([...candidates, ...oldBindings.keys(), ...nextBindings.keys()])].filter(
        (id) =>
          oldView.nodes[id] &&
          nextView.nodes[id] &&
          !equalBounds(oldView.nodes[id], nextView.nodes[id]),
      ),
    );
    if (!moved.size && !newEdges.size) continue;
    const ports = (document: ModelDocument, current: DiagramView) =>
      profile
        ? portsForView(document, profile, current)
        : new Map(
            Object.values(current.nodes).map((node) => [
              node.id,
              document.entities[node.entityId]?.ports ?? [],
            ]),
          );
    const previousPorts = ports(before, oldView),
      nextPorts = ports(after, nextView);
    const previousGroups = profile && viewGroupFrames(before, profile, oldView),
      nextGroups = profile && viewGroupFrames(after, profile, nextView);
    const visibleEdges =
      profile && nextGroups
        ? visibleViewEdges(after, profile, nextView, nextGroups)
        : Object.values(nextView.edges);
    const endpoint = (nodeId: string, otherId: string, portId: string | undefined): Point => {
      const node = nextView.nodes[nodeId];
      const tab =
        portId === undefined
          ? undefined
          : portTabs(nextPorts.get(nodeId), node).find((item) => item.id === portId);
      return tab
        ? { x: node.x + tab.anchor.x, y: node.y + tab.anchor.y }
        : center(groupEndpointBounds(nextGroups?.get(nodeId), otherId) ?? node);
    };
    for (const edge of visibleEdges) {
      if (
        explicit.get(viewId)?.has(edge.id) ||
        (!moved.has(edge.sourceOccurrenceId) && !moved.has(edge.targetOccurrenceId))
      )
        continue;
      const previous: EdgeOccurrence | undefined = oldView.edges[edge.id];
      const source = previous && oldView.nodes[previous.sourceOccurrenceId],
        target = previous && oldView.nodes[previous.targetOccurrenceId];
      const nextSource = nextView.nodes[edge.sourceOccurrenceId],
        nextTarget = nextView.nodes[edge.targetOccurrenceId];
      const relationship = after.relationships[edge.relationshipId];
      if (!previous || !source || !target || !nextSource || !nextTarget || !relationship) continue;
      const dx = nextSource.x - source.x,
        dy = nextSource.y - source.y;
      if (
        (dx || dy) &&
        dx === nextTarget.x - target.x &&
        dy === nextTarget.y - target.y &&
        source.width === nextSource.width &&
        source.height === nextSource.height &&
        target.width === nextTarget.width &&
        target.height === nextTarget.height
      ) {
        if (edge.routingPoints?.length)
          result.push({
            kind: "updateEdgeOccurrence",
            viewId,
            occurrenceId: edge.id,
            routingPoints: edge.routingPoints.map((point) => ({
              x: point.x + dx,
              y: point.y + dy,
            })),
          });
        continue;
      }
      // Implicit self-loop controls are derived from the current body bounds by
      // every renderer; persisting their old location would freeze that default.
      if (edge.sourceOccurrenceId === edge.targetOccurrenceId && !edge.routingPoints?.length)
        continue;
      // A free polyline has no axis contract: its live center ray is enough and
      // its authored bends must stay exactly where the user put them.
      if (effectiveEdgeRouting(edge, preferences) !== "orthogonal-rounded") continue;
      const route =
        oldLabels?.routes.get(previous.id) ??
        viewRoutePoints(
          before,
          previous,
          source,
          target,
          previousPorts,
          types.get(before.entities[source.entityId]?.type),
          types.get(before.entities[target.entityId]?.type),
          viewId === ALL_VIEW_ID ? before.allLayout?.layout : oldView.layout,
          previousGroups,
        );
      const routingPoints = recenterOrthogonalRoute(
        route,
        endpoint(edge.sourceOccurrenceId, edge.targetOccurrenceId, relationship.sourcePortId),
        endpoint(edge.targetOccurrenceId, edge.sourceOccurrenceId, relationship.targetPortId),
      ).slice(1, -1);
      if (routingPoints.length > 128)
        throw new DomainError(
          "ROUTE_BEND_LIMIT",
          "This endpoint edit would exceed 128 bends. Remove a bend from the affected relationship before moving the node.",
          [
            {
              code: "ROUTE_BEND_LIMIT",
              message: "The centered route needs more than 128 bends.",
              severity: "error",
              elementIds: [edge.id],
            },
          ],
        );
      if (JSON.stringify(routingPoints) === JSON.stringify(edge.routingPoints ?? [])) continue;
      result.push({ kind: "updateEdgeOccurrence", viewId, occurrenceId: edge.id, routingPoints });
    }
    if (!profile) continue;
    const patches = new Map(
      result
        .filter((patch) => patch.viewId === viewId)
        .map((patch) => [patch.occurrenceId, patch.routingPoints]),
    );
    // Derived label anchors follow backing routes. They cannot become obstacles
    // that reroute those same routes and make their own position drift.
    const nodes: SchematicNode[] = Object.values(nextView.nodes)
      .filter((node) => !nextBindings.has(node.id))
      .flatMap((node) => {
        const type = types.get(after.entities[node.entityId]?.type);
        return type
          ? [
              {
                occurrence: node,
                type,
                ports: nextPorts.get(node.id),
                groupFrame: nextGroups?.get(node.id),
                envelope: nodePortLayoutBounds(node, nextPorts.get(node.id)),
                band: { id: "", order: 0 },
              },
            ]
          : [];
      });
    const allEdges: SchematicEdge[] = visibleEdges
      .filter(
        (edge) =>
          !nextBindings.has(edge.sourceOccurrenceId) && !nextBindings.has(edge.targetOccurrenceId),
      )
      .flatMap((original) => {
        const relationship = after.relationships[original.relationshipId],
          type = relationship && edgeTypes.get(relationship.type);
        const occurrence = patches.has(original.id)
          ? { ...original, routingPoints: patches.get(original.id) }
          : original;
        return relationship && type
          ? [
              {
                occurrence,
                relationship,
                type,
                role: { role: "association", direction: "forward" },
                caption: "",
                groupingTitle: "",
              },
            ]
          : [];
      });
    const path = (edge: SchematicEdge): Point[] | undefined => {
      const source = nextView.nodes[edge.occurrence.sourceOccurrenceId],
        target = nextView.nodes[edge.occurrence.targetOccurrenceId];
      return source && target
        ? viewRoutePoints(
            after,
            edge.occurrence,
            source,
            target,
            nextPorts,
            types.get(after.entities[source.entityId]?.type),
            types.get(after.entities[target.entityId]?.type),
            preferences,
            nextGroups,
          )
        : undefined;
    };
    const movedObstacles = nodes
      .filter((node) => moved.has(node.occurrence.id))
      .map((node) => ({
        ...inflate(node.envelope, preferences.minimumNodeEdgeDistance),
        id: node.occurrence.id,
      }));
    const eligible = allEdges.filter((edge) => {
      const occurrence = edge.occurrence,
        original = nextView.edges[occurrence.id],
        previous = oldView.edges[occurrence.id];
      if (
        explicit.get(viewId)?.has(occurrence.id) ||
        effectiveEdgeRouting(original, preferences) !== "orthogonal-rounded" ||
        original.routeMode === "manual" ||
        (original.routeMode !== "auto" && !!previous?.routingPoints?.length)
      )
        return false;
      // Renderers derive the default self-loop from current bounds. A move is
      // not permission to replace that implicit loop with a different preset.
      if (
        !newEdges.has(occurrence.id) &&
        occurrence.sourceOccurrenceId === occurrence.targetOccurrenceId &&
        !original.routingPoints?.length
      )
        return false;
      if (
        newEdges.has(occurrence.id) ||
        moved.has(occurrence.sourceOccurrenceId) ||
        moved.has(occurrence.targetOccurrenceId)
      )
        return true;
      const points = path(edge);
      return (
        !!points &&
        movedObstacles.some(
          (obstacle) =>
            obstacle.id !== occurrence.sourceOccurrenceId &&
            obstacle.id !== occurrence.targetOccurrenceId &&
            points.some(
              (point, index) =>
                index > 0 && schematicSegmentCrossesBounds(points[index - 1], point, obstacle),
            ),
        )
      );
    });
    if (!eligible.length) continue;
    // Even a reused or unchanged path was checked against the entire view.
    // Optimistic callers capture those geometric reads before applying edits.
    onAutomaticRoutingRead?.(viewId);
    const ids = new Set(eligible.map((edge) => edge.occurrence.id));
    const fixedRoutes: SchematicRoutedEdge[] = allEdges
      .filter((edge) => !ids.has(edge.occurrence.id))
      .flatMap((edge) => {
        const points = path(edge);
        return points ? [{ edge, points }] : [];
      });
    // Deterministic work units, never a wall-clock-dependent persisted result.
    const budget = new SchematicWorkBudget(750_000);
    const routed = routeSchematicEdgesSync(nodes, eligible, {
      fixedRoutes,
      minimumNodeEdgeDistance: preferences.minimumNodeEdgeDistance,
      minimumEdgeDistance: preferences.minimumEdgeDistance,
      edgeOverlap: preferences.edgeOverlap,
      reuseRoutes: true,
      workBudget: budget,
      shouldStop: () => !budget.consume(1),
    });
    if (routed.refinementAborted)
      warnings?.push(
        "Automatic connection routing reached its work limit. Existing connection styles and the last route were kept; use Route connections to retry.",
      );
    warnings?.push(...routed.warnings);
    for (const edge of eligible) {
      const geometry = routed.edges[edge.occurrence.id];
      if (
        !geometry?.routingPoints ||
        JSON.stringify(geometry.routingPoints) ===
          JSON.stringify(edge.occurrence.routingPoints ?? [])
      )
        continue;
      const existing = result.find(
        (patch) => patch.viewId === viewId && patch.occurrenceId === edge.occurrence.id,
      );
      if (existing) existing.routingPoints = geometry.routingPoints;
      else
        result.push({
          kind: "updateEdgeOccurrence",
          viewId,
          occurrenceId: edge.occurrence.id,
          routingPoints: geometry.routingPoints,
        });
    }
  }
  return result;
}

/** Read-only settled-view feedback; a warning never causes an implicit style change. */
export function connectionSpacingWarnings(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): string[] {
  const view = projectView(document, profile, viewId);
  const saved =
    viewId === ALL_VIEW_ID ? document.allLayout?.layout : document.views[viewId]?.layout;
  const preferences = resolveConnectionPreferences(saved),
    ports = portsForView(document, profile, view);
  const groups = viewGroupFrames(document, profile, view);
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type])),
    edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const routes: SchematicRoutedEdge[] = visibleViewEdges(document, profile, view, groups).flatMap(
    (occurrence) => {
      const relationship = document.relationships[occurrence.relationshipId],
        type = relationship && edgeTypes.get(relationship.type);
      const source = view.nodes[occurrence.sourceOccurrenceId],
        target = view.nodes[occurrence.targetOccurrenceId];
      if (!type || !source || !target) return [];
      return [
        {
          edge: {
            occurrence,
            relationship,
            type,
            role: { role: "association", direction: "forward" },
            caption: "",
          },
          points: viewRoutePoints(
            document,
            occurrence,
            source,
            target,
            ports,
            nodeTypes.get(document.entities[source.entityId]?.type),
            nodeTypes.get(document.entities[target.entityId]?.type),
            preferences,
            groups,
          ),
        },
      ];
    },
  );
  const nodes = new Map(
    Object.values(view.nodes).flatMap((occurrence) => {
      const type = nodeTypes.get(document.entities[occurrence.entityId]?.type);
      return type
        ? [
            [
              occurrence.id,
              {
                occurrence,
                type,
                ports: ports.get(occurrence.id),
                groupFrame: groups.get(occurrence.id),
                envelope: nodePortLayoutBounds(occurrence, ports.get(occurrence.id)),
                band: { id: "", order: 0 },
              },
            ] as const,
          ]
        : [];
    }),
  );
  const index = new EdgeSpacingIndex(
      preferences.minimumEdgeDistance,
      nodes,
      preferences.edgeOverlap,
    ),
    warnings: string[] = [];
  const perpendicular = routes.filter(
    (route) => effectiveEdgeRouting(route.edge.occurrence, preferences) === "orthogonal-rounded",
  );
  for (const route of routes)
    if (effectiveEdgeRouting(route.edge.occurrence, preferences) !== "orthogonal-rounded")
      index.add(route);
  for (const route of perpendicular) {
    const conflict = index.problem(route);
    if (conflict)
      warnings.push(
        `Connections ${route.edge.occurrence.id} and ${conflict.edgeId} are closer than the ${preferences.minimumEdgeDistance}-unit minimum outside their endpoint fans. Use Route connections or adjust protected routes.`,
      );
    index.add(route);
    if (warnings.length >= 8) break;
  }
  return warnings;
}
