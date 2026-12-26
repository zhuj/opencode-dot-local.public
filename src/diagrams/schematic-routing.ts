import type { ConnRef } from "libavoid-js";
import { type BalancedRoutingDiagnostics, routeBalancedEdges } from "./balanced-routing.js";
import { resolveConnectionPreferences } from "./connection-preferences.js";
import type {
  Bounds,
  EdgeGeometry,
  EdgeLabelPlacement,
  EdgeOverlap,
  LayoutDirection,
  Point,
} from "./contracts.js";
import { EdgeSpacingIndex, minimumEdgeDistance, spacingOccupiedPaths } from "./edge-spacing.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { type PortSide, portTabs } from "./port-geometry.js";
import { channelSchematicPaths } from "./schematic-channels.js";
import {
  assignSchematicEndpointLanes,
  type SchematicEndpoint as Endpoint,
} from "./schematic-endpoints.js";
import {
  inflate,
  measureSchematicCaption,
  overlaps,
  pointInside,
  SchematicSpatialIndex,
  samePoint,
  schematicRound,
  segmentBounds,
  segmentCrossesRectangle,
  simplifyOrthogonal,
} from "./schematic-geometry.js";
import { schematicGroupRoutingSteps } from "./schematic-group-routing.js";
import { distinctSchematicPath, quickSchematicPath } from "./schematic-lanes.js";
import { reusableSchematicPath, schematicPathProblem } from "./schematic-route-validation.js";
import { schematicAvoidRuntime } from "./schematic-runtime.js";
import { type SchematicRoutedEdge, schematicSharingKey } from "./schematic-sharing.js";
import { SchematicTerminalReservations } from "./schematic-terminals.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import type { SchematicWorkBudget } from "./schematic-work-budget.js";

const trackGap = 18;
type Obstacle = Bounds & { id: string };
interface RouteWork {
  edge: SchematicEdge;
  source: Endpoint;
  target: Endpoint;
  groupCount: number;
  groupIndex: number;
}
export interface SchematicRoutingOptions {
  /** Request-only readable crossings policy; omitted/avoid retain the established router. */
  crossingPolicy?: "avoid" | "balanced";
  minimumNodeEdgeDistance?: number;
  minimumEdgeDistance?: number;
  edgeOverlap?: EdgeOverlap;
  fixedRoutes?: readonly SchematicRoutedEdge[];
  onProgress?: LayoutProgressReporter;
  /** Internal strategy, only after the planner has reserved complete-view routing bands. */
  channelDirection?: LayoutDirection;
  channelCompaction?: "packed" | "tracks";
  workBudget?: SchematicWorkBudget;
  /** Revalidate persisted auto geometry against this fresh graph before routing local changes. */
  reuseRoutes?: boolean;
  /** Typed refinement uses interruptible searches under one shared wall-clock budget. */
  shouldStop?: () => boolean;
  allowNative?: boolean;
  edgeOrder?: "id" | "reverse" | "short-first" | "long-first";
  crossingPenalty?: number;
}
export interface SchematicRoutingResult {
  balanced?: BalancedRoutingDiagnostics;
  edges: Record<string, EdgeGeometry>;
  paths: Record<string, Point[]>;
  warnings: string[];
  failed: string[];
  libavoidUsed: boolean;
  fastPathCandidates: number;
  nativeFallbackEdges: number;
  repairAttempts: number;
  channelRoutedEdges: number;
  channelGroups: number;
  channelTracks: number;
  reusedRoutes: number;
  invalidatedRoutes: number;
  refinementAborted: boolean;
}

function sidePoint(bounds: Bounds, side: PortSide): Point {
  return {
    x:
      side === "left"
        ? bounds.x
        : side === "right"
          ? bounds.x + bounds.width
          : bounds.x + bounds.width / 2,
    y:
      side === "top"
        ? bounds.y
        : side === "bottom"
          ? bounds.y + bounds.height
          : bounds.y + bounds.height / 2,
  };
}

function preferences(
  node: SchematicNode,
  other: SchematicNode,
  self: boolean,
  end: "source" | "target",
  sourceSide?: PortSide,
): PortSide[] {
  if (self) {
    const first = end === "source" ? "right" : sourceSide === "top" ? "right" : "top";
    return [
      first,
      ...(["top", "right", "bottom", "left"] as PortSide[]).filter((side) => side !== first),
    ];
  }
  const dx =
    other.envelope.x + other.envelope.width / 2 - node.envelope.x - node.envelope.width / 2;
  const dy =
    other.envelope.y + other.envelope.height / 2 - node.envelope.y - node.envelope.height / 2;
  const horizontal: PortSide = dx >= 0 ? "right" : "left",
    vertical: PortSide = dy >= 0 ? "bottom" : "top";
  return Math.abs(dx) >= Math.abs(dy)
    ? [
        horizontal,
        vertical,
        vertical === "top" ? "bottom" : "top",
        horizontal === "left" ? "right" : "left",
      ]
    : [
        vertical,
        horizontal,
        horizontal === "left" ? "right" : "left",
        vertical === "top" ? "bottom" : "top",
      ];
}

const channelBodySides = (node: SchematicNode, other: SchematicNode): PortSide[] =>
  other.occurrence.y < node.occurrence.y ? ["top", "bottom"] : ["bottom", "top"];

function endpoint(
  node: SchematicNode,
  portId: string | undefined,
  sides: PortSide[],
  obstacles: SchematicSpatialIndex<Obstacle>,
  clearance: number,
): Endpoint | undefined {
  if (node.slotDisplay === "collapsed") portId = undefined;
  const tabs = portTabs(node.ports, node.occurrence);
  const port = portId === undefined ? undefined : tabs.find((tab) => tab.id === portId);
  if (portId !== undefined && !port) return;
  const envelope = inflate(node.endpointEnvelope ?? node.envelope, clearance);
  for (const side of port ? [port.side] : sides) {
    const anchor = port
      ? { x: node.occurrence.x + port.anchor.x, y: node.occurrence.y + port.anchor.y }
      : sidePoint(node.occurrence, side);
    const stub = {
      x: side === "left" ? envelope.x : side === "right" ? envelope.x + envelope.width : anchor.x,
      y: side === "top" ? envelope.y : side === "bottom" ? envelope.y + envelope.height : anchor.y,
    };
    if (
      tabs.some(
        (tab) =>
          tab.id !== portId &&
          segmentCrossesRectangle(anchor, stub, {
            x: node.occurrence.x + tab.x,
            y: node.occurrence.y + tab.y,
            width: tab.width,
            height: tab.height,
          }),
      )
    )
      continue;
    if (
      obstacles
        .query(segmentBounds(anchor, stub, 0.1))
        .some(
          (rect) => rect.id !== node.occurrence.id && segmentCrossesRectangle(anchor, stub, rect),
        )
    )
      continue;
    return {
      anchor,
      stub,
      side,
      nodeId: node.occurrence.id,
      ...(portId === undefined ? {} : { portId }),
      lead: [anchor, stub],
    };
  }
}

function clearWaypoint(
  point: Point,
  side: "top" | "right",
  obstacles: SchematicSpatialIndex<Obstacle>,
): Point {
  const result = { ...point };
  for (let iteration = 0; iteration < 2048; iteration++) {
    const blocked = obstacles
      .query({ x: result.x, y: result.y, width: 0.01, height: 0.01 })
      .filter((rect) => pointInside(result, rect));
    if (!blocked.length) return result;
    if (side === "top") result.y = Math.min(...blocked.map((rect) => rect.y)) - trackGap;
    else result.x = Math.max(...blocked.map((rect) => rect.x + rect.width)) + trackGap;
  }
  return result;
}

function trackWaypoints(
  source: Endpoint,
  target: Endpoint,
  a: SchematicNode,
  b: SchematicNode,
  count: number,
  index: number,
  obstacles: SchematicSpatialIndex<Obstacle>,
  clearance: number,
): Point[] {
  if (a.occurrence.id !== b.occurrence.id && count === 1) return [];
  const track = clearance + trackGap * (index + 2);
  const left = Math.min(a.envelope.x, b.envelope.x) - track;
  const right = Math.max(a.envelope.x + a.envelope.width, b.envelope.x + b.envelope.width) + track;
  const top = Math.min(a.envelope.y, b.envelope.y) - track;
  const bottom =
    Math.max(a.envelope.y + a.envelope.height, b.envelope.y + b.envelope.height) + track;
  if (a.occurrence.id === b.occurrence.id) {
    if (source.side === target.side) {
      if (source.side === "right" || source.side === "left") {
        const x = source.side === "right" ? right : left;
        return [
          { x, y: source.stub.y },
          { x, y: top },
          { x: x + (source.side === "right" ? trackGap : -trackGap), y: top },
          { x: x + (source.side === "right" ? trackGap : -trackGap), y: target.stub.y },
        ].map((point) => clearWaypoint(point, "top", obstacles));
      }
      const y = source.side === "top" ? top : bottom;
      return [
        { x: source.stub.x, y },
        { x: right, y },
        { x: right, y: y + (source.side === "top" ? -trackGap : trackGap) },
        { x: target.stub.x, y: y + (source.side === "top" ? -trackGap : trackGap) },
      ].map((point) => clearWaypoint(point, "right", obstacles));
    }
    const horizontal = (side: PortSide) => side === "left" || side === "right";
    if (horizontal(source.side) !== horizontal(target.side)) {
      const h = horizontal(source.side) ? source.side : target.side;
      const v = horizontal(source.side) ? target.side : source.side;
      return [
        clearWaypoint(
          { x: h === "right" ? right : left, y: v === "top" ? top : bottom },
          v === "top" ? "top" : "right",
          obstacles,
        ),
      ];
    }
    if (horizontal(source.side))
      return [
        clearWaypoint({ x: source.stub.x, y: top }, "top", obstacles),
        clearWaypoint({ x: target.stub.x, y: top }, "top", obstacles),
      ];
    return [
      clearWaypoint({ x: right, y: source.stub.y }, "right", obstacles),
      clearWaypoint({ x: right, y: target.stub.y }, "right", obstacles),
    ];
  }
  const horizontal = Math.abs(a.envelope.x - b.envelope.x) >= Math.abs(a.envelope.y - b.envelope.y);
  return horizontal
    ? [
        clearWaypoint({ x: source.stub.x, y: top }, "top", obstacles),
        clearWaypoint({ x: target.stub.x, y: top }, "top", obstacles),
      ]
    : [
        clearWaypoint({ x: right, y: source.stub.y }, "right", obstacles),
        clearWaypoint({ x: right, y: target.stub.y }, "right", obstacles),
      ];
}

function placeCaption(
  points: Point[],
  caption: string,
  obstacles: SchematicSpatialIndex<Bounds>,
  labels: SchematicSpatialIndex<Bounds>,
  lines: SchematicSpatialIndex<Bounds & { edgeId: string }>,
  edgeId: string,
  budget?: SchematicWorkBudget,
): EdgeLabelPlacement | undefined {
  const size = measureSchematicCaption(caption);
  const segments = points
    .slice(1)
    .map((end, segment) => ({
      start: points[segment],
      end,
      segment,
      length: Math.hypot(end.x - points[segment].x, end.y - points[segment].y),
    }))
    .filter((item) => item.length > 2);
  segments.sort(
    (a, b) =>
      Number(Math.abs(b.start.y - b.end.y) < 0.01) - Number(Math.abs(a.start.y - a.end.y) < 0.01) ||
      b.length - a.length ||
      a.segment - b.segment,
  );
  let best: { placement: EdgeLabelPlacement; rect: Bounds; score: number } | undefined;
  for (const segment of segments) {
    const dx = (segment.end.x - segment.start.x) / segment.length,
      dy = (segment.end.y - segment.start.y) / segment.length;
    const horizontal = Math.abs(dy) < 0.01;
    if (
      (horizontal && segment.length < size.width + 12) ||
      (!horizontal && segment.length < size.height + 8)
    )
      continue;
    const margin = (horizontal ? size.width / 2 + 6 : size.height / 2 + 4) / segment.length;
    for (const ratio of [0.5, Math.max(margin, 0.25), Math.min(1 - margin, 0.75)]) {
      const distances = horizontal
        ? [-12, 22, -30, 40]
        : [
            -(size.width / 2 + 12),
            size.width / 2 + 12,
            -(size.width / 2 + 30),
            size.width / 2 + 30,
          ];
      for (const offset of distances) {
        const x = segment.start.x + (segment.end.x - segment.start.x) * ratio - dy * offset;
        const y = segment.start.y + (segment.end.y - segment.start.y) * ratio + dx * offset;
        const rect = { x: x - size.width / 2, y: y - 14, ...size };
        const nodeCandidates = obstacles.query(rect);
        if (budget && !budget.consume(nodeCandidates.length + 1)) return;
        if (nodeCandidates.some((item) => overlaps(rect, item))) continue;
        const padded = inflate(rect, 3),
          labelCandidates = labels.query(padded);
        if (budget && !budget.consume(labelCandidates.length + 1)) return;
        if (labelCandidates.some((item) => overlaps(padded, item))) continue;
        const lineCandidates = lines.query(rect);
        if (budget && !budget.consume(lineCandidates.length + 1)) return;
        const crossings = lineCandidates.filter(
          (item) => item.edgeId !== edgeId && overlaps(rect, item),
        ).length;
        const score =
          crossings * 1000 +
          Math.abs(offset) +
          Math.abs(ratio - 0.5) * 20 +
          (horizontal ? 0 : 30) -
          Math.min(200, segment.length) / 100;
        if (!best || score < best.score)
          best = {
            placement: {
              segment: segment.segment,
              ratio: schematicRound(ratio),
              offset: schematicRound(offset),
            },
            rect,
            score,
          };
      }
    }
  }
  if (best) {
    labels.add(best.rect);
    return best.placement;
  }
}

/** Native visibility search is reserved for paths that the bounded first pass cannot validate. */
async function nativeSchematicPaths(
  rectangles: readonly Obstacle[],
  work: readonly RouteWork[],
  nodes: ReadonlyMap<string, SchematicNode>,
  obstacles: SchematicSpatialIndex<Obstacle>,
  clearance: number,
): Promise<Map<string, Point[]>> {
  const paths = new Map<string, Point[]>();
  if (!work.length) return paths;
  const A = await schematicAvoidRuntime();
  // libavoid-js 0.5: router-owned plain-object API; router.delete() frees
  // shapes and connectors added through it.
  const router = new A.Router(A.RouterFlag.OrthogonalRouting);
  const references = new Map<RouteWork, ConnRef[]>();
  try {
    router.setRoutingParameter(A.RoutingParameter.segmentPenalty, 30);
    router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance, 0);
    // Native shared-segment nudging can stall; exact endpoint fans and semantic repairs own separation.
    router.setRoutingParameter(A.RoutingParameter.idealNudgingDistance, 0);
    router.setRoutingParameter(A.RoutingParameter.crossingPenalty, 0);
    router.setRoutingOption(A.RoutingOption.nudgeSharedPathsWithCommonEndPoint, true);
    router.setRoutingOption(A.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes, false);
    let shapeId = 1;
    for (const bounds of rectangles) {
      router.addShape(
        { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        { id: shapeId++ },
      );
    }
    let connectorId = shapeId + 1;
    for (const item of work) {
      const { edge, source, target } = item,
        occurrence = edge.occurrence;
      const a = nodes.get(occurrence.sourceOccurrenceId)!,
        b = nodes.get(occurrence.targetOccurrenceId)!;
      const guides = trackWaypoints(
        source,
        target,
        a,
        b,
        item.groupCount,
        item.groupIndex,
        obstacles,
        clearance,
      );
      const chain = [source.stub, ...guides, target.stub],
        refs: ConnRef[] = [];
      for (let index = 1; index < chain.length; index++) {
        if (samePoint(chain[index - 1], chain[index])) continue;
        const connector = router.addConnector(chain[index - 1], chain[index], {
          id: connectorId++,
        });
        connector.setRoutingType(A.ConnType.ConnType_Orthogonal);
        refs.push(connector);
      }
      references.set(item, refs);
    }
    router.processTransaction();
    for (const item of work) {
      const points: Point[] = [];
      for (const connector of references.get(item)!) {
        const line = connector.displayRoute();
        if (line.length > 132) {
          points.length = 0;
          break;
        }
        for (const current of line) points.push({ x: current.x, y: current.y });
      }
      paths.set(item.edge.occurrence.id, points);
    }
  } finally {
    router.delete();
  }
  return paths;
}

/** Route candidates, native fallbacks and repairs all pass the same exact geometry/semantic checks. */
function* schematicRoutingSteps(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  options: SchematicRoutingOptions = {},
): Generator<() => Promise<Map<string, Point[]>>, SchematicRoutingResult, Map<string, Point[]>> {
  const distance = minimumEdgeDistance(options.minimumEdgeDistance);
  const clearance = resolveConnectionPreferences(undefined, options).minimumNodeEdgeDistance;
  const overlap = options.edgeOverlap ?? "none";
  const warnings: string[] = [],
    failed: string[] = [];
  const result: SchematicRoutingResult = {
    edges: {},
    paths: {},
    warnings,
    failed,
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
  if (!edges.length) return result;
  const stopped = () => {
    if (!options.shouldStop?.()) return false;
    result.refinementAborted = true;
    return true;
  };
  if (stopped()) return result;
  options.onProgress?.({ stage: "routing" });
  const nodeById = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const obstacleIndex = new SchematicSpatialIndex<Obstacle>();
  const rectangles = nodes.map((node) => ({
    ...inflate(node.envelope, clearance),
    id: node.obstacleOwnerId ?? node.occurrence.id,
  }));
  for (const obstacle of rectangles) obstacleIndex.add(obstacle);
  if (
    options.workBudget &&
    !options.workBudget.consume(edges.length * (nodes.length + edges.length))
  ) {
    result.refinementAborted = true;
    return result;
  }
  const fixed = [...(options.fixedRoutes ?? [])].sort((a, b) =>
    a.edge.occurrence.id.localeCompare(b.edge.occurrence.id),
  );
  if (options.reuseRoutes && !options.channelDirection) {
    const index = new EdgeSpacingIndex(distance, nodeById, overlap);
    for (const route of fixed) index.add(route);
    const ordered = [...edges].sort((a, b) =>
      a.occurrence.id < b.occurrence.id ? -1 : a.occurrence.id > b.occurrence.id ? 1 : 0,
    );
    for (const edge of ordered) {
      if (stopped()) return result;
      if (edge.occurrence.routeMode !== "auto" || !edge.occurrence.routingPoints?.length) continue;
      const points = reusableSchematicPath(
        { ...edge, occurrence: { ...edge.occurrence, routing: "orthogonal-rounded" } },
        nodeById,
        obstacleIndex,
        distance,
        clearance,
      );
      if (!points || index.problem({ edge, points })) {
        result.invalidatedRoutes++;
        continue;
      }
      const route = { edge, points };
      fixed.push(route);
      index.add(route);
      result.paths[edge.occurrence.id] = points;
      result.edges[edge.occurrence.id] = {
        ...(edge.occurrence.routing === undefined ? {} : { routing: edge.occurrence.routing }),
        routeMode: "auto",
        routingPoints: points.slice(1, -1),
        labelPlacement: null,
      };
      result.reusedRoutes++;
    }
  }
  const groups = new Map<string, SchematicEdge[]>();
  const span = (edge: SchematicEdge) => {
    const a = nodeById.get(edge.occurrence.sourceOccurrenceId)?.occurrence,
      b = nodeById.get(edge.occurrence.targetOccurrenceId)?.occurrence;
    return a && b
      ? Math.abs(a.x + a.width / 2 - b.x - b.width / 2) +
          Math.abs(a.y + a.height / 2 - b.y - b.height / 2)
      : 0;
  };
  const compareEdges = (a: SchematicEdge, b: SchematicEdge) => {
    const id = a.occurrence.id < b.occurrence.id ? -1 : a.occurrence.id > b.occurrence.id ? 1 : 0;
    return options.edgeOrder === "reverse"
      ? -id
      : options.edgeOrder === "short-first"
        ? span(a) - span(b) || id
        : options.edgeOrder === "long-first"
          ? span(b) - span(a) || id
          : options.channelDirection || options.edgeOrder
            ? id
            : a.occurrence.id.localeCompare(b.occurrence.id);
  };
  for (const edge of [...edges].sort(compareEdges)) {
    if (result.paths[edge.occurrence.id]) continue;
    const key = [edge.occurrence.sourceOccurrenceId, edge.occurrence.targetOccurrenceId]
      .sort()
      .join("\u0000");
    const group = groups.get(key) ?? [];
    group.push(edge);
    groups.set(key, group);
  }
  const work: RouteWork[] = [];
  for (const group of groups.values())
    for (let index = 0; index < group.length; index++) {
      if (stopped()) return result;
      const edge = group[index],
        occurrence = edge.occurrence;
      const a = nodeById.get(occurrence.sourceOccurrenceId),
        b = nodeById.get(occurrence.targetOccurrenceId);
      if (!a || !b) {
        failed.push(occurrence.id);
        warnings.push(
          `Edge ${occurrence.id}: a visible endpoint is unavailable; existing route kept.`,
        );
        continue;
      }
      const self = a.occurrence.id === b.occurrence.id;
      // Side tabs often cover body left/right departures. Channel construction
      // keeps body anchors above/below, even when its routing bands run vertically.
      const source = endpoint(
        a,
        edge.relationship.sourcePortId,
        options.channelDirection ? channelBodySides(a, b) : preferences(a, b, self, "source"),
        obstacleIndex,
        clearance,
      );
      const target = endpoint(
        b,
        edge.relationship.targetPortId,
        options.channelDirection
          ? channelBodySides(b, a)
          : preferences(b, a, self, "target", source?.side),
        obstacleIndex,
        clearance,
      );
      if (!source || !target) {
        failed.push(occurrence.id);
        warnings.push(
          `Edge ${occurrence.id}: no clear fixed endpoint/slot departure; existing route kept.`,
        );
        continue;
      }
      work.push({ edge, source, target, groupCount: group.length, groupIndex: index });
    }
  const blocked = assignSchematicEndpointLanes(
    work,
    nodeById,
    obstacleIndex,
    fixed,
    false,
    options.shouldStop,
    distance,
    overlap === "none",
  );
  if (stopped()) return result;
  const available = work.filter((item) => !blocked.has(item.edge.occurrence.id));
  const channels = options.channelDirection
    ? channelSchematicPaths(available, nodeById, options.channelDirection, {
        packedRows: options.channelCompaction === "packed",
        compactTracks: !!options.channelCompaction,
        workBudget: options.workBudget,
        minimumEdgeDistance: distance,
        minimumNodeEdgeDistance: clearance,
      })
    : undefined;
  if (options.workBudget?.exhausted) {
    result.refinementAborted = true;
    return result;
  }
  const reservations = new SchematicTerminalReservations(
    available,
    channels
      ? (item, end) =>
          schematicSharingKey(item.edge, end, nodeById) +
          JSON.stringify([item[end].side, item[end].lead])
      : undefined,
    overlap,
  );
  const preRouted = channels?.paths ?? new Map<string, Point[]>();
  result.channelGroups = channels?.groups ?? 0;
  result.channelTracks = channels?.tracks ?? 0;
  // Small diagrams retain their existing native geometry. Large visibility grids
  // otherwise spend most of their time exploring equivalent paths through empty space.
  const useFirstPass =
    !channels && (options.allowNative === false || (nodes.length >= 64 && available.length > 1));
  const preparationSteps = useFirstPass ? available.length : 0,
    total = edges.length + preparationSteps;
  if (useFirstPass) {
    const planned: SchematicRoutedEdge[] = [...fixed],
      plannedIndex = new EdgeSpacingIndex(distance, nodeById, overlap);
    for (const route of planned) plannedIndex.add(route);
    const accept = (item: RouteWork, core: Point[] | undefined): boolean => {
      if (!core) return false;
      const points = simplifyOrthogonal([
        ...item.source.lead,
        ...core,
        ...[...item.target.lead].reverse(),
      ]);
      if (
        schematicPathProblem(points, item.source, item.target, obstacleIndex, clearance) ||
        plannedIndex.problem({ edge: item.edge, points })
      )
        return false;
      preRouted.set(item.edge.occurrence.id, core);
      const route = { edge: item.edge, points };
      planned.push(route);
      plannedIndex.add(route);
      return true;
    };
    options.onProgress?.({ stage: "routing", completed: 0, total });
    for (const [index, item] of available.entries()) {
      if (stopped()) return result;
      // Keep explicit parallel and self-loop track guides in the native fallback.
      if (
        options.allowNative === false ||
        (item.groupCount === 1 &&
          item.edge.occurrence.sourceOccurrenceId !== item.edge.occurrence.targetOccurrenceId)
      ) {
        const spacing = spacingOccupiedPaths(item.edge, planned, distance, nodeById, overlap);
        const occupied = [...spacing, ...reservations.pathsFor(item)];
        const core = quickSchematicPath(
          item.source.stub,
          item.target.stub,
          rectangles,
          obstacleIndex,
          occupied,
          options.shouldStop,
          options.crossingPenalty,
          distance,
          spacing,
        );
        if (!accept(item, core))
          accept(
            item,
            distinctSchematicPath(
              item.source.stub,
              item.target.stub,
              rectangles,
              obstacleIndex,
              occupied,
              core ?? [],
              options.shouldStop,
              options.crossingPenalty,
              distance,
              spacing,
            ),
          );
      }
      options.onProgress?.({ stage: "routing", completed: index + 1, total });
    }
  }
  result.fastPathCandidates = channels ? 0 : preRouted.size;
  if (stopped()) return result;
  const nativeWork =
    channels || options.allowNative === false
      ? []
      : available.filter((item) => !preRouted.has(item.edge.occurrence.id));
  result.nativeFallbackEdges = nativeWork.length;
  result.libavoidUsed = nativeWork.length > 0;
  const nativePaths = yield () =>
    nativeSchematicPaths(rectangles, nativeWork, nodeById, obstacleIndex, clearance);
  const accepted: SchematicRoutedEdge[] = [...fixed],
    acceptedIndex = new EdgeSpacingIndex(distance, nodeById, overlap);
  for (const route of accepted) acceptedIndex.add(route);
  const reservedSegments = available.reduce(
    (total, item) => total + item.source.lead.length + item.target.lead.length - 2,
    0,
  );
  let acceptedSegments = fixed.reduce(
    (total, route) => total + Math.max(0, route.points.length - 1),
    0,
  );
  let checked = failed.length + result.reusedRoutes;
  const checkedEdge = () =>
    options.onProgress?.({ stage: "routing", completed: preparationSteps + ++checked, total });
  options.onProgress?.({ stage: "routing", completed: preparationSteps + checked, total });
  for (const item of work) {
    if (stopped()) return result;
    if (blocked.has(item.edge.occurrence.id)) {
      failed.push(item.edge.occurrence.id);
      warnings.push(
        `Edge ${item.edge.occurrence.id}: no clear distinct endpoint fan; existing route kept.`,
      );
      checkedEdge();
      continue;
    }
    const core =
      preRouted.get(item.edge.occurrence.id) ?? nativePaths.get(item.edge.occurrence.id) ?? [];
    let points = simplifyOrthogonal([
      ...item.source.lead,
      ...core,
      ...[...item.target.lead].reverse(),
    ]);
    // Charge a conservative comparison envelope before each exact validation.
    // The budget affects only optional refinement, never the valid fallback.
    if (
      options.workBudget &&
      !options.workBudget.consume(
        (points.length - 1) * (rectangles.length + reservedSegments + acceptedSegments * 2 + 1),
      )
    ) {
      result.refinementAborted = true;
      return result;
    }
    let problem = core.length
      ? schematicPathProblem(points, item.source, item.target, obstacleIndex, clearance)
      : "no route";
    if (channels) {
      problem ??= reservations.overlaps(core, item) ? "a reserved endpoint corridor" : undefined;
      problem ??= acceptedIndex.problem({ edge: item.edge, points })
        ? `the minimum connection gap of ${distance} cannot fit`
        : undefined;
    } else if (
      problem ||
      reservations.overlaps(core, item) ||
      acceptedIndex.problem({ edge: item.edge, points })
    ) {
      result.repairAttempts++;
      const repaired = distinctSchematicPath(
        item.source.stub,
        item.target.stub,
        rectangles,
        obstacleIndex,
        [
          ...spacingOccupiedPaths(item.edge, accepted, distance, nodeById, overlap),
          ...reservations.pathsFor(item),
        ],
        points,
        options.shouldStop,
        options.crossingPenalty,
        distance,
        spacingOccupiedPaths(item.edge, accepted, distance, nodeById, overlap),
      );
      if (repaired)
        points = simplifyOrthogonal([
          ...item.source.lead,
          ...repaired,
          ...[...item.target.lead].reverse(),
        ]);
      problem = repaired
        ? (schematicPathProblem(points, item.source, item.target, obstacleIndex, clearance) ??
          (acceptedIndex.problem({ edge: item.edge, points })
            ? `the minimum connection gap of ${distance} cannot fit`
            : undefined))
        : `no clear route with the minimum connection gap of ${distance}`;
    }
    if (problem) {
      failed.push(item.edge.occurrence.id);
      warnings.push(`Edge ${item.edge.occurrence.id}: ${problem}; existing route kept.`);
      checkedEdge();
      continue;
    }
    if (
      points.length === 2 &&
      [item.source, item.target].some((endpoint) => {
        if (endpoint.portId !== undefined) return false;
        const node = nodeById.get(endpoint.nodeId)!.occurrence;
        return endpoint.side === "left" || endpoint.side === "right"
          ? Math.abs(endpoint.anchor.y - node.y - node.height / 2) > 0.001
          : Math.abs(endpoint.anchor.x - node.x - node.width / 2) > 0.001;
      })
    ) {
      // An offset straight body lane needs one collinear control to retain its
      // attachment after save. Without it the renderer would recenter every
      // parallel connection onto the same implicit center-to-center line.
      points = [
        points[0],
        { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 },
        points[1],
      ];
    }
    result.paths[item.edge.occurrence.id] = points;
    result.edges[item.edge.occurrence.id] = {
      ...(item.edge.occurrence.routing === undefined
        ? {}
        : { routing: item.edge.occurrence.routing }),
      routeMode: "auto",
      routingPoints: points.slice(1, -1),
      labelPlacement: null,
    };
    const route = { edge: item.edge, points };
    accepted.push(route);
    acceptedIndex.add(route);
    acceptedSegments += points.length - 1;
    if (channels) result.channelRoutedEdges++;
    checkedEdge();
  }
  const labelObstacles = new SchematicSpatialIndex<Bounds>(),
    labels = new SchematicSpatialIndex<Bounds>();
  options.onProgress?.({ stage: "finalizing" });
  for (const node of nodes) labelObstacles.add(inflate(node.envelope, 5));
  // Reserved bands create long tracks. Larger cells keep caption queries from
  // putting most of those tracks into the spatial index's overflow list.
  const lines = new SchematicSpatialIndex<Bounds & { edgeId: string }>(channels ? 1024 : 160);
  for (const [edgeId, path] of Object.entries(result.paths))
    for (let i = 1; i < path.length; i++)
      lines.add({ ...segmentBounds(path[i - 1], path[i], 1), edgeId });
  options.onProgress?.({ stage: "finalizing", completed: 0, total: edges.length });
  for (const [index, edge] of edges.entries()) {
    if (stopped()) return result;
    const route = result.edges[edge.occurrence.id],
      path = result.paths[edge.occurrence.id];
    if (options.workBudget && !options.workBudget.consume((path?.length ?? 0) * 48)) {
      result.refinementAborted = true;
      return result;
    }
    if (route && path && edge.caption.trim()) {
      const placement = placeCaption(
        path,
        edge.caption,
        labelObstacles,
        labels,
        lines,
        edge.occurrence.id,
        options.workBudget,
      );
      if (options.workBudget?.exhausted) {
        result.refinementAborted = true;
        return result;
      }
      if (placement) route.labelPlacement = placement;
      else
        warnings.push(
          `Edge ${edge.occurrence.id}: no clear segment fits its caption; use a shorter caption, more spacing, or move its label.`,
        );
    }
    options.onProgress?.({ stage: "finalizing", completed: index + 1, total: edges.length });
  }
  return result;
}

/**
 * Native routing is optional by mode/workload (grouped/balanced paths may
 * never load it), but once this async path is selected a native failure
 * fails closed rather than publishing unvalidated geometry (DIA-13).
 * Both paths use exactly the same final guards.
 */
export async function routeSchematicEdges(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  options: SchematicRoutingOptions = {},
): Promise<SchematicRoutingResult> {
  if (options.crossingPolicy === "balanced") return routeBalancedEdges(nodes, edges, options);
  if (nodes.some((node) => node.groupFrame)) {
    const grouped = schematicGroupRoutingSteps(nodes, edges, options);
    let step = grouped.next();
    while (!step.done)
      step = grouped.next(
        routeSchematicEdgesSync(step.value.nodes, step.value.edges, step.value.options),
      );
    return step.value;
  }
  const steps = schematicRoutingSteps(nodes, edges, options),
    first = steps.next();
  if (first.done) return first.value;
  const final = steps.next(await first.value());
  if (!final.done) throw new Error("Unexpected routing phase.");
  if (
    final.value.failed.length &&
    !final.value.refinementAborted &&
    !options.edgeOrder &&
    !options.channelDirection
  ) {
    // Greedy track reservations can trap a late connection. One deterministic
    // alternate order shares the original budget and never invokes native WASM.
    const alternate = routeSchematicEdgesSync(nodes, edges, {
      ...options,
      edgeOrder: "reverse",
      reuseRoutes: false,
    });
    if (!alternate.refinementAborted && alternate.failed.length < final.value.failed.length)
      return alternate;
  }
  return final.value;
}

/** Deterministic bounded search for atomic geometry edits; never initializes WASM. */
export function routeSchematicEdgesSync(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  options: SchematicRoutingOptions = {},
): SchematicRoutingResult {
  if (options.crossingPolicy === "balanced") return routeBalancedEdges(nodes, edges, options);
  if (nodes.some((node) => node.groupFrame)) {
    const grouped = schematicGroupRoutingSteps(nodes, edges, options);
    let step = grouped.next();
    while (!step.done)
      step = grouped.next(
        routeSchematicEdgesSync(step.value.nodes, step.value.edges, step.value.options),
      );
    return step.value;
  }
  const steps = schematicRoutingSteps(nodes, edges, { ...options, allowNative: false }),
    first = steps.next();
  if (first.done) return first.value;
  const final = steps.next(new Map());
  if (!final.done) throw new Error("Unexpected routing phase.");
  return final.value;
}

/** Shared endpoint construction; balanced routing retains the established port/shape contract. */
export { endpoint as schematicEndpoint, preferences as schematicEndpointPreferences };
