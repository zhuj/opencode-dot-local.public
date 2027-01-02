import { type RouteSegment, routeSegments, routeTangent } from "./client/routing.js";
import type { Bounds, EdgeLabelPlacement, EdgeMarker, EdgeRouting, Point } from "./contracts.js";
import { edgeAppearance, MARKER_STROKE_WIDTH } from "./edge-appearance.js";
import { routeCaption, routeLabelPosition } from "./edge-labels.js";
import { octagonCut } from "./node-style.js";
import { portOutward, portTabs } from "./port-geometry.js";
import {
  inflate,
  measureSchematicCaption,
  overlaps,
  samePoint,
  schematicRound,
  segmentBounds,
} from "./schematic-geometry.js";
import {
  schematicFrameOpen,
  schematicGroupPathProblem,
  schematicNodeObstacles,
} from "./schematic-groups.js";
import {
  type SchematicRoutedEdge,
  schematicSegmentCrossesBounds,
  schematicSegmentOverlap,
} from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";

/** All penalties are equivalent lengths in diagram units, never lexicographic objectives. */
export const BALANCED_ROUTING_DEFAULTS = Object.freeze({
  bendPenalty: 24,
  crossingPenalty: 80,
  crossingClusterPenalty: 40,
  minimumCrossingAngle: 30,
  crossingClearance: 18,
  crossingClusterDistance: 36,
  captionClearance: 3,
  curveTolerance: 0.05,
  maximumCurveDepth: 14,
  maximumRoutePieces: 8_192,
  workLimit: 12_000_000,
});

const epsilon = 0.001;
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const delta = (a: Point, b: Point): Point => ({ x: b.x - a.x, y: b.y - a.y });
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const meets = (a: Bounds, b: Bounds) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
const pointKey = (point: Point) => `${schematicRound(point.x)},${schematicRound(point.y)}`;

export interface BalancedGeometryOptions {
  minimumNodeEdgeDistance?: number;
  minimumEdgeDistance?: number;
  unresolvedRoutes?: number;
}
export interface BalancedRoutingMetrics {
  totalLength: number;
  cleanCrossings: number;
  overlaps: number;
  nodeCollisions: number;
  captionCollisions: number;
  unresolvedRoutes: number;
  invalidRoutes: number;
  invalidCrossings: number;
  selfIntersections: number;
  spacingViolations: number;
  bends: number;
  cost: number;
}
export interface BalancedGeometryProblem {
  edgeId: string;
  reason: string;
  otherEdgeId?: string;
}
export interface BalancedPiece {
  start: Point;
  end: Point;
  length: number;
  offset: number;
  original: number;
  curved: boolean;
  bounds: Bounds;
}
export interface PreparedBalancedRoute {
  route: SchematicRoutedEdge;
  pieces: BalancedPiece[];
  length: number;
  bends: Point[];
  caption?: Bounds;
  /** Includes the relationship caption and any rendered multiplicity/influence annotations. */
  captions: Bounds[];
  valid: boolean;
  problem?: string;
  markers: {
    point: Point;
    reserve: number;
    bounds: Bounds[];
    nodeId: string;
    portId?: string;
    end: boolean;
  }[];
}
export interface BalancedPairResult {
  overlaps: number;
  invalidCrossings: number;
  cleanCrossings: number;
  spacingViolations: number;
  captionCollisions: number;
  crossingCost: number;
  crossings: Point[];
  problem?: string;
}

function pointLineDistance(point: Point, a: Point, b: Point): number {
  const direction = delta(a, b),
    size = dot(direction, direction);
  const t = size ? Math.max(0, Math.min(1, dot(delta(a, point), direction) / size)) : 0;
  return length(point, { x: a.x + t * direction.x, y: a.y + t * direction.y });
}

type FlattenedPiece = Pick<BalancedPiece, "start" | "end" | "curved"> & {
  original: number | undefined;
};

/** Fail closed when subdivision cannot establish the requested error within its finite caps. */
function flatten(
  segment: RouteSegment,
  emit: (piece: FlattenedPiece) => boolean,
  depth = 0,
): boolean {
  const { start: a, end: d, firstControl: b, secondControl: c, original } = segment;
  const outgoingOriginal = segment.outgoingOriginal;
  if (!b) return emit({ start: a, end: d, curved: false, original: original?.index });
  const firstDistance = pointLineDistance(b, a, d);
  const flatness = c ? Math.max(firstDistance, pointLineDistance(c, a, d)) : firstDistance;
  // Only a whole curve whose hull lies on its chord counts as straight. Chords
  // approximating a real arc must not acquire permission for clean crossings.
  const curved = depth > 0 || flatness > 1e-8;
  if (!outgoingOriginal && flatness <= BALANCED_ROUTING_DEFAULTS.curveTolerance)
    return emit({ start: a, end: d, curved, original: original?.index });
  if (depth >= BALANCED_ROUTING_DEFAULTS.maximumCurveDepth) return false;
  const incoming = original ? { original } : {};
  const mix = (x: Point, y: Point): Point => ({ x: (x.x + y.x) / 2, y: (x.y + y.y) / 2 });
  const ab = mix(a, b);
  if (!c) {
    const bd = mix(b, d),
      middle = mix(ab, bd);
    // Split at t = 0.5 even when flat so both chord halves retain their own run.
    if (!curved)
      return (
        emit({ start: a, end: middle, curved, original: original?.index }) &&
        emit({ start: middle, end: d, curved, original: outgoingOriginal?.index })
      );
    const outgoing = outgoingOriginal ? { original: outgoingOriginal } : incoming;
    return (
      flatten({ start: a, firstControl: ab, end: middle, ...incoming }, emit, depth + 1) &&
      flatten({ start: middle, firstControl: bd, end: d, ...outgoing }, emit, depth + 1)
    );
  }
  const bc = mix(b, c),
    cd = mix(c, d),
    abc = mix(ab, bc),
    bcd = mix(bc, cd),
    middle = mix(abc, bcd);
  const left = { start: a, firstControl: ab, secondControl: abc, end: middle, ...incoming };
  const right = { start: middle, firstControl: bcd, secondControl: cd, end: d, ...incoming };
  return flatten(left, emit, depth + 1) && flatten(right, emit, depth + 1);
}

/** Match both SVG and editor label placement, including the multiline baseline shift. */
export function balancedRouteCaption(
  route: SchematicRoutedEdge,
  placement: EdgeLabelPlacement | null | undefined = route.edge.occurrence.labelPlacement,
): Bounds | undefined {
  const text = route.edge.caption.replace(/\r\n?/g, "\n");
  if (!text.trim() || route.points.length < 2) return;
  const occurrence = route.edge.occurrence;
  return routeCaption(text, route.points, {
    routing: occurrence.routing ?? "orthogonal-rounded",
    placement,
    appearance: occurrence.labelAppearance,
  })?.bounds;
}

function supplementalCaptions(
  route: SchematicRoutedEdge,
  segments: readonly RouteSegment[],
): Bounds[] {
  const properties = route.edge.relationship.properties;
  return (
    [
      ["sourceMultiplicity", segments[0], 0.2],
      ["targetMultiplicity", segments.at(-1), 0.8],
      ["influenceStrength", segments[Math.floor(segments.length / 2)], 0.5],
    ] as const
  ).flatMap(([key, segment, ratio]) => {
    const value = properties[key];
    if (typeof value !== "string" && typeof value !== "number") return [];
    const label = routeLabelPosition(String(value), segment, ratio);
    if (!label) return [];
    // Supplemental SVG text has one line; whitespace in its text node collapses.
    const size = measureSchematicCaption(String(value).replace(/\s+/g, " "));
    return [{ x: label.x - size.width / 2, y: label.y - 14, ...size }];
  });
}

/** A conservative rotated footprint of each marker, including its painted stroke. */
function markerBounds(marker: EdgeMarker, tip: Point, direction: Point): Bounds | undefined {
  if (marker === "none") return;
  const span = Math.hypot(direction.x, direction.y);
  if (!(span > 0) || !Number.isFinite(span)) return;
  const ux = direction.x / span,
    uy = direction.y / span;
  const transform = (x: number, y: number): Point => ({
    x: tip.x + ux * x - uy * y,
    y: tip.y + uy * x + ux * y,
  });
  if (marker === "circle" || marker === "circle-filled") {
    const center = transform(-4, 0),
      radius = 3.6 + MARKER_STROKE_WIDTH / 2;
    return { x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2 };
  }
  const coordinates =
    marker === "diamond" || marker === "diamond-filled"
      ? [
          [0, 0],
          [-8, -5],
          [-16, 0],
          [-8, 5],
        ]
      : marker === "open-arrow"
        ? [
            [0, 0],
            [-9, -4.5],
            [-9, 4.5],
          ]
        : [
            [0, 0],
            [-11, -5],
            [-11, 5],
          ];
  const points = coordinates.map(([x, y]) => transform(x, y));
  const x = Math.min(...points.map((point) => point.x)),
    y = Math.min(...points.map((point) => point.y));
  return inflate(
    {
      x,
      y,
      width: Math.max(...points.map((point) => point.x)) - x,
      height: Math.max(...points.map((point) => point.y)) - y,
    },
    MARKER_STROKE_WIDTH / 2,
  );
}

export function prepareBalancedRoute(
  route: SchematicRoutedEdge,
  nodes: readonly SchematicNode[],
): PreparedBalancedRoute;
export function prepareBalancedRoute(route: SchematicRoutedEdge): PreparedBalancedRoute;
export function prepareBalancedRoute(
  route: SchematicRoutedEdge,
  nodes?: readonly SchematicNode[] | number,
): PreparedBalancedRoute {
  const valid =
    route.points.length >= 2 &&
    route.points.length <= 130 &&
    route.points.every(
      (p) =>
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        Math.abs(p.x) <= 1_000_000 &&
        Math.abs(p.y) <= 1_000_000,
    );
  const result: PreparedBalancedRoute = {
    route,
    pieces: [],
    length: 0,
    bends: [],
    valid,
    markers: [],
    captions: [],
  };
  if (!valid) {
    result.problem = "invalid rendered route coordinates or waypoint count";
    return result;
  }
  const routing: EdgeRouting = route.edge.occurrence.routing ?? "orthogonal-rounded";
  const segments = routeSegments(route.points, routing);
  for (const [index, segment] of segments.entries()) {
    const complete = flatten(segment, ({ start: a, end: b, curved, original }) => {
      const span = length(a, b);
      if (!Number.isFinite(span)) return false;
      if (span <= 1e-8) return true;
      if (result.pieces.length >= BALANCED_ROUTING_DEFAULTS.maximumRoutePieces) return false;
      result.pieces.push({
        start: a,
        end: b,
        length: span,
        offset: result.length,
        original: original ?? index,
        curved,
        bounds: segmentBounds(a, b, curved ? BALANCED_ROUTING_DEFAULTS.curveTolerance : epsilon),
      });
      result.length += span;
      return true;
    });
    if (!complete) {
      result.valid = false;
      result.problem = "rendered curve preparation budget exhausted";
      return result;
    }
  }
  if (!(result.length > epsilon)) {
    result.valid = false;
    result.problem = "the rendered route has no measurable length";
    return result;
  }
  for (let i = 1; i < route.points.length - 1; i++) {
    const before = delta(route.points[i - 1], route.points[i]),
      after = delta(route.points[i], route.points[i + 1]);
    if (Math.abs(cross(before, after)) > epsilon || dot(before, after) < 0)
      result.bends.push(route.points[i]);
  }
  const style = edgeAppearance(route.edge.type, route.edge.relationship.properties);
  for (const [marker, point, end] of [
    [style.sourceMarker, route.points[0], false],
    [style.targetMarker, route.points.at(-1)!, true],
  ] as const) {
    const nodeId = end
      ? route.edge.occurrence.targetOccurrenceId
      : route.edge.occurrence.sourceOccurrenceId;
    const portId = end
      ? route.edge.relationship.targetPortId
      : route.edge.relationship.sourcePortId;
    const tangent = routeTangent(end ? segments.at(-1)! : segments[0], end ? 1 : 0);
    const direction = end ? tangent : { x: -tangent.x, y: -tangent.y };
    const footprint = markerBounds(marker, point, direction),
      bounds = footprint ? [footprint] : [];
    if (portId !== undefined && Array.isArray(nodes)) {
      const owner = nodes.find((node) => node.occurrence.id === nodeId);
      const tab = owner && portTabs(owner.ports, owner.occurrence).find((tab) => tab.id === portId);
      if (tab) {
        // The live editor aligns named-port markers to the port normal, while
        // SVG export uses the path tangent. Reserve both rendered footprints.
        const outward = portOutward(tab.side);
        const normal = markerBounds(marker, point, { x: -outward.x, y: -outward.y });
        if (normal) bounds.push(normal);
      }
    }
    // The largest shipped marker is the 16-unit diamond, plus its stroke.
    result.markers.push({
      point,
      reserve: BALANCED_ROUTING_DEFAULTS.crossingClearance,
      bounds,
      nodeId,
      portId,
      end,
    });
  }
  result.caption = balancedRouteCaption(route);
  result.captions = [
    ...(result.caption ? [result.caption] : []),
    ...supplementalCaptions(route, segments),
  ];
  return result;
}

function intersection(
  a: BalancedPiece,
  b: BalancedPiece,
): { point: Point; ta: number; tb: number; angle: number } | undefined {
  if (!meets(a.bounds, b.bounds)) return;
  const av = delta(a.start, a.end),
    bv = delta(b.start, b.end),
    divisor = cross(av, bv);
  if (Math.abs(divisor) <= 1e-10 * Math.max(1, a.length * b.length)) return;
  const offset = delta(a.start, b.start),
    ta = cross(offset, bv) / divisor,
    tb = cross(offset, av) / divisor;
  if (ta < -1e-7 || ta > 1 + 1e-7 || tb < -1e-7 || tb > 1 + 1e-7) return;
  return {
    point: { x: a.start.x + ta * av.x, y: a.start.y + ta * av.y },
    ta,
    tb,
    angle: (Math.asin(Math.min(1, Math.abs(divisor) / a.length / b.length)) * 180) / Math.PI,
  };
}

/** Coincident hits belong to a multiway join, not several isolated crossings. */
export function coincidentCrossingPoints(points: readonly Point[]): Point[] {
  const cells = new Map<string, Point[]>(),
    repeated = new Set<Point>();
  for (const point of points) {
    const x = Math.floor(point.x / epsilon),
      y = Math.floor(point.y / epsilon),
      key = `${x},${y}`;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        for (const previous of cells.get(`${x + dx},${y + dy}`) ?? [])
          if (length(previous, point) <= epsilon) repeated.add(previous);
      }
    const cell = cells.get(key) ?? [];
    cell.push(point);
    cells.set(key, cell);
  }
  return [...repeated];
}

function segmentEntersConvexBody(a: Point, b: Point, polygon: readonly Point[]): boolean {
  let low = 0,
    high = 1;
  for (let index = 0; index < polygon.length; index++) {
    const from = polygon[index],
      to = polygon[(index + 1) % polygon.length],
      side = delta(from, to);
    const start = cross(side, delta(from, a)) - epsilon * length(from, to),
      change = cross(side, delta(a, b));
    if (Math.abs(change) < 1e-10) {
      if (start <= 0) return false;
      continue;
    }
    const t = -start / change;
    if (change > 0) low = Math.max(low, t);
    else high = Math.min(high, t);
    if (low > high) return false;
  }
  return high >= 0 && low <= 1;
}

/** Attachment clearance is waived only outside the endpoint's painted body. */
function entersOwnNode(
  piece: Pick<BalancedPiece, "start" | "end" | "curved">,
  node: SchematicNode,
  edge?: SchematicEdge,
): boolean {
  const padding = piece.curved ? BALANCED_ROUTING_DEFAULTS.curveTolerance : 0;
  if (edge && schematicFrameOpen(node, edge))
    return schematicNodeObstacles(node, edge).some((bounds) =>
      schematicSegmentCrossesBounds(piece.start, piece.end, inflate(bounds, padding)),
    );
  const body = inflate(node.occurrence, padding),
    { x, y, width, height } = body;
  const center = { x: x + width / 2, y: y + height / 2 },
    shape = node.type.shape;
  let bodyHit: boolean;
  if (shape === "ellipse" || shape === "junction") {
    const rx = shape === "junction" ? Math.min(width, height) / 2 : width / 2;
    const ry = shape === "junction" ? rx : height / 2;
    const a = { x: (piece.start.x - center.x) / rx, y: (piece.start.y - center.y) / ry };
    const b = { x: (piece.end.x - center.x) / rx, y: (piece.end.y - center.y) / ry };
    bodyHit =
      rx > 0 &&
      ry > 0 &&
      pointLineDistance({ x: 0, y: 0 }, a, b) < 1 - epsilon / Math.max(1, rx, ry);
  } else if (shape === "diamond") {
    bodyHit = segmentEntersConvexBody(piece.start, piece.end, [
      { x: center.x, y },
      { x: x + width, y: center.y },
      { x: center.x, y: y + height },
      { x, y: center.y },
    ]);
  } else if (shape === "octagon") {
    const cut = octagonCut(width, height);
    bodyHit = segmentEntersConvexBody(piece.start, piece.end, [
      { x: x + cut, y },
      { x: x + width - cut, y },
      { x: x + width, y: y + cut },
      { x: x + width, y: y + height - cut },
      { x: x + width - cut, y: y + height },
      { x: x + cut, y: y + height },
      { x, y: y + height - cut },
      { x, y: y + cut },
    ]);
  } else bodyHit = schematicSegmentCrossesBounds(piece.start, piece.end, body);
  if (bodyHit) return true;
  const tabs = portTabs(node.ports, node.occurrence).map((tab) => ({
    ...tab,
    x: tab.x + node.occurrence.x,
    y: tab.y + node.occurrence.y,
  }));
  return [...tabs, ...(node.exteriorObstacles ?? [])].some((bounds) =>
    schematicSegmentCrossesBounds(piece.start, piece.end, inflate(bounds, padding)),
  );
}

function commonPort(
  a: PreparedBalancedRoute,
  b: PreparedBalancedRoute,
  point?: Point,
): { aEnd: boolean; bEnd: boolean; point: Point } | undefined {
  const ends = (p: PreparedBalancedRoute) => [
    {
      id: p.route.edge.occurrence.sourceOccurrenceId,
      port: p.route.edge.relationship.sourcePortId,
      point: p.route.points[0],
      end: false,
    },
    {
      id: p.route.edge.occurrence.targetOccurrenceId,
      port: p.route.edge.relationship.targetPortId,
      point: p.route.points.at(-1)!,
      end: true,
    },
  ];
  for (const x of ends(a))
    for (const y of ends(b))
      if (
        x.port !== undefined &&
        x.id === y.id &&
        x.port === y.port &&
        samePoint(x.point, y.point) &&
        (!point || samePoint(point, x.point))
      )
        return { aEnd: x.end, bEnd: y.end, point: x.point };
}

function inCommonPortFan(
  a: PreparedBalancedRoute,
  b: PreparedBalancedRoute,
  x: BalancedPiece,
  y: BalancedPiece,
  gap: number,
): boolean {
  const common = commonPort(a, b);
  if (!common) return false;
  // Only short diverging fixed-port rays receive a spacing exemption. Never
  // exempt a positive-length overlap, or body attachments with free anchors.
  const fan = Math.max(24, gap * 2);
  const distanceA = common.aEnd ? a.length - x.offset : x.offset + x.length;
  const distanceB = common.bEnd ? b.length - y.offset : y.offset + y.length;
  return distanceA <= fan + epsilon && distanceB <= fan + epsilon;
}

function nearParallelGap(a: BalancedPiece, b: BalancedPiece): number | undefined {
  const av = delta(a.start, a.end),
    bv = delta(b.start, b.end);
  const sine = Math.abs(cross(av, bv)) / a.length / b.length;
  if (sine >= Math.sin((BALANCED_ROUTING_DEFAULTS.minimumCrossingAngle * Math.PI) / 180)) return;
  const ux = av.x / a.length,
    uy = av.y / a.length;
  const projection = (p: Point) => (p.x - a.start.x) * ux + (p.y - a.start.y) * uy;
  const low = Math.max(0, Math.min(projection(b.start), projection(b.end)));
  const high = Math.min(a.length, Math.max(projection(b.start), projection(b.end)));
  if (high - low <= epsilon) return;
  return Math.min(
    pointLineDistance(a.start, b.start, b.end),
    pointLineDistance(a.end, b.start, b.end),
    pointLineDistance(b.start, a.start, a.end),
    pointLineDistance(b.end, a.start, a.end),
  );
}

const segmentGap = (a: BalancedPiece, b: BalancedPiece): number =>
  Math.min(
    pointLineDistance(a.start, b.start, b.end),
    pointLineDistance(a.end, b.start, b.end),
    pointLineDistance(b.start, a.start, a.end),
    pointLineDistance(b.end, a.start, a.end),
  );

export function balancedCaptionMeetsRoute(caption: Bounds, route: PreparedBalancedRoute): boolean {
  return (
    route.pieces.some((piece) =>
      schematicSegmentCrossesBounds(
        piece.start,
        piece.end,
        inflate(
          caption,
          BALANCED_ROUTING_DEFAULTS.captionClearance +
            (piece.curved ? BALANCED_ROUTING_DEFAULTS.curveTolerance : 0),
        ),
      ),
    ) ||
    route.markers.some((marker) =>
      marker.bounds.some((bounds) =>
        overlaps(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance), bounds),
      ),
    )
  );
}

function markerMeetsOtherRoute(
  owner: PreparedBalancedRoute,
  other: PreparedBalancedRoute,
): boolean {
  const common = commonPort(owner, other);
  return owner.markers.some((marker) =>
    marker.bounds.some((bounds) =>
      other.pieces.some((piece) => {
        if (common && samePoint(common.point, marker.point)) {
          const local = common.bEnd ? other.length - piece.offset - piece.length : piece.offset;
          if (local < marker.reserve) return false;
        }
        return schematicSegmentCrossesBounds(
          piece.start,
          piece.end,
          inflate(bounds, piece.curved ? BALANCED_ROUTING_DEFAULTS.curveTolerance : 0),
        );
      }),
    ),
  );
}

export function measureBalancedPair(
  a: PreparedBalancedRoute,
  b: PreparedBalancedRoute,
  gap = 18,
): BalancedPairResult {
  const result: BalancedPairResult = {
    overlaps: 0,
    invalidCrossings: 0,
    cleanCrossings: 0,
    spacingViolations: 0,
    captionCollisions: 0,
    crossingCost: 0,
    crossings: [],
  };
  if (!a.valid || !b.valid || a.route.edge.occurrence.id === b.route.edge.occurrence.id)
    return result;
  const hits = new Map<string, { point: Point; clean: boolean; angle: number }>();
  let shared = false,
    close = false,
    curveContact = false;
  for (const x of a.pieces)
    for (const y of b.pieces) {
      if (!meets(inflate(x.bounds, gap), y.bounds)) continue;
      const overlap = schematicSegmentOverlap(x.start, x.end, y.start, y.end);
      if (overlap) {
        shared = true;
        continue;
      }
      const hit = intersection(x, y);
      if (hit && !commonPort(a, b, hit.point)) {
        const nearFeatures = (p: PreparedBalancedRoute) =>
          p.markers.some((marker) => length(marker.point, hit.point) < marker.reserve - epsilon) ||
          p.bends.some(
            (bend) =>
              length(bend, hit.point) < BALANCED_ROUTING_DEFAULTS.crossingClearance - epsilon,
          ) ||
          p.captions.some((caption) =>
            meets(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance), {
              x: hit.point.x,
              y: hit.point.y,
              width: 0,
              height: 0,
            }),
          );
        // Collinear subdivisions are not bends. Arc intersections, endpoint
        // touches and low-angle crossings are deliberately not clean crossings.
        const clean =
          !x.curved &&
          !y.curved &&
          hit.angle >= BALANCED_ROUTING_DEFAULTS.minimumCrossingAngle - epsilon &&
          !nearFeatures(a) &&
          !nearFeatures(b) &&
          x.offset + hit.ta * x.length > epsilon &&
          x.offset + hit.ta * x.length < a.length - epsilon &&
          y.offset + hit.tb * y.length > epsilon &&
          y.offset + hit.tb * y.length < b.length - epsilon;
        const key = pointKey(hit.point),
          old = hits.get(key);
        hits.set(key, {
          point: hit.point,
          clean: clean && (old?.clean ?? true),
          angle: Math.min(hit.angle, old?.angle ?? 90),
        });
      }
      if (!hit && (x.curved || y.curved)) {
        // The true arcs lie within their control-hull error of these chords.
        // Refuse ambiguous near-contact even when the approximating lines miss.
        const error =
          (Number(x.curved) + Number(y.curved)) * BALANCED_ROUTING_DEFAULTS.curveTolerance;
        const common = commonPort(a, b);
        const attached =
          common &&
          [x.start, x.end].some((point) => samePoint(point, common.point)) &&
          [y.start, y.end].some((point) => samePoint(point, common.point));
        if (!attached && segmentGap(x, y) <= error + epsilon) curveContact = true;
      }
      const separation = nearParallelGap(x, y);
      const approximation =
        (Number(x.curved) + Number(y.curved)) * BALANCED_ROUTING_DEFAULTS.curveTolerance;
      if (
        separation !== undefined &&
        separation < gap + approximation - epsilon &&
        !inCommonPortFan(a, b, x, y, gap)
      )
        close = true;
    }
  result.overlaps = Number(shared);
  result.spacingViolations = Number(close && !shared);
  for (const hit of hits.values()) {
    if (!hit.clean) result.invalidCrossings++;
    else {
      result.cleanCrossings++;
      result.crossings.push(hit.point);
      result.crossingCost +=
        BALANCED_ROUTING_DEFAULTS.crossingPenalty * (1 + (90 - hit.angle) / 60);
    }
  }
  const markerConflict =
    markerMeetsOtherRoute(a, b) ||
    markerMeetsOtherRoute(b, a) ||
    a.markers.some((x) =>
      b.markers.some(
        (y) =>
          !(commonPort(a, b, x.point) && samePoint(x.point, y.point)) &&
          x.bounds.some((first) => y.bounds.some((second) => overlaps(first, second))),
      ),
    );
  if ((markerConflict || curveContact) && !result.invalidCrossings) result.invalidCrossings++;
  result.captionCollisions =
    a.captions.filter((caption) => balancedCaptionMeetsRoute(caption, b)).length +
    b.captions.filter((caption) => balancedCaptionMeetsRoute(caption, a)).length +
    a.captions.reduce(
      (count, caption) =>
        count +
        b.captions.filter((other) =>
          overlaps(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance), other),
        ).length,
      0,
    );
  result.problem = shared
    ? "a shared rendered segment"
    : result.invalidCrossings
      ? "an ambiguous curve, marker, endpoint, bend, or low-angle intersection"
      : result.spacingViolations
        ? `parallel routes closer than ${gap} units`
        : result.captionCollisions
          ? "a route or caption obscures another caption"
          : undefined;
  return result;
}

export function balancedRouteProblems(
  route: PreparedBalancedRoute,
  nodes: readonly SchematicNode[],
  options: BalancedGeometryOptions = {},
  onNodeCollisions?: (nodeIds: ReadonlySet<string>) => void,
): {
  nodeCollisions: number;
  selfIntersections: number;
  captionCollisions: number;
  overlaps: number;
  invalidRoutes: number;
  problem?: string;
} {
  const result = {
    nodeCollisions: 0,
    selfIntersections: 0,
    captionCollisions: 0,
    overlaps: 0,
    invalidRoutes: 0,
    problem: undefined as string | undefined,
  };
  if (!route.valid) {
    result.problem = route.problem ?? "invalid rendered route coordinates";
    result.invalidRoutes = 1;
    return result;
  }
  const occurrence = route.route.edge.occurrence;
  // Smooth geometry omits zero-length authored runs, including at the anchors.
  const smooth = occurrence.routing === "smooth";
  const sourceRun = smooth ? route.pieces[0]?.original : 0;
  const targetRun = smooth ? route.pieces.at(-1)?.original : route.route.points.length - 2;
  const collided = new Set<string>(),
    intersections = new Set<string>();
  for (const piece of route.pieces)
    for (const node of nodes) {
      // The first/last normal attachment necessarily occupies its own clearance
      // envelope. All later pieces, including rounded corner pieces, are tested.
      if (
        (piece.original === sourceRun && node.occurrence.id === occurrence.sourceOccurrenceId) ||
        (piece.original === targetRun && node.occurrence.id === occurrence.targetOccurrenceId)
      ) {
        if (entersOwnNode(piece, node, route.route.edge)) collided.add(node.occurrence.id);
        continue;
      }
      for (const bounds of schematicNodeObstacles(node, route.route.edge)) {
        const rect = inflate(
          bounds,
          (options.minimumNodeEdgeDistance ?? 10) +
            (piece.curved ? BALANCED_ROUTING_DEFAULTS.curveTolerance : 0),
        );
        if (
          meets(piece.bounds, rect) &&
          schematicSegmentCrossesBounds(piece.start, piece.end, rect)
        )
          collided.add(node.occurrence.id);
      }
    }
  for (const marker of route.markers)
    for (const node of nodes) {
      const own = marker.nodeId === node.occurrence.id;
      const obstacles = own
        ? [
            ...(node.exteriorObstacles ?? []),
            ...portTabs(node.ports, node.occurrence).map((tab) => {
              const bounds = { ...tab, x: node.occurrence.x + tab.x, y: node.occurrence.y + tab.y };
              // The tip's painted stroke necessarily touches its own tab boundary.
              // An oblique exported marker may not lean farther into that tab.
              return tab.id === marker.portId
                ? inflate(bounds, -MARKER_STROKE_WIDTH / 2 - epsilon)
                : bounds;
            }),
          ]
        : schematicNodeObstacles(node, route.route.edge).map((bounds) =>
            inflate(bounds, options.minimumNodeEdgeDistance ?? 10),
          );
      if (marker.bounds.some((bounds) => obstacles.some((obstacle) => overlaps(bounds, obstacle))))
        collided.add(node.occurrence.id);
      if (
        own &&
        marker.bounds.some((bounds) => {
          // Free body attachments also need the marker footprint checked. An
          // outward path at a shallow angle to an ellipse can have a wide marker
          // that leans into the body even though its center line is clear.
          const rect = inflate(bounds, -MARKER_STROKE_WIDTH / 2 - epsilon);
          const corners = [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.width, y: rect.y },
            { x: rect.x + rect.width, y: rect.y + rect.height },
            { x: rect.x, y: rect.y + rect.height },
          ];
          return corners.some((start, index) =>
            entersOwnNode(
              { start, end: corners[(index + 1) % corners.length], curved: false },
              node,
              route.route.edge,
            ),
          );
        })
      )
        collided.add(node.occurrence.id);
    }
  result.nodeCollisions = collided.size;
  if (collided.size) onNodeCollisions?.(collided);
  for (let i = 0; i < route.pieces.length; i++)
    for (let j = i + 1; j < route.pieces.length; j++) {
      const a = route.pieces[i],
        b = route.pieces[j];
      if (!meets(a.bounds, b.bounds)) continue;
      if (schematicSegmentOverlap(a.start, a.end, b.start, b.end)) {
        result.overlaps++;
        continue;
      }
      if (j === i + 1) continue;
      const hit = intersection(a, b);
      const joinedEnds =
        occurrence.sourceOccurrenceId === occurrence.targetOccurrenceId &&
        samePoint(route.route.points[0], route.route.points.at(-1)!) &&
        i === 0 &&
        j === route.pieces.length - 1;
      if (hit && !(joinedEnds && samePoint(hit.point, route.route.points[0])))
        intersections.add(pointKey(hit.point));
      if (
        !hit &&
        !joinedEnds &&
        (a.curved || b.curved) &&
        segmentGap(a, b) <=
          (Number(a.curved) + Number(b.curved)) * BALANCED_ROUTING_DEFAULTS.curveTolerance + epsilon
      )
        intersections.add(`uncertain:${i}:${j}`);
    }
  result.selfIntersections = intersections.size;
  for (const [index, caption] of route.captions.entries()) {
    if (
      nodes.some((node) =>
        schematicNodeObstacles(node, route.route.edge).some((bounds) =>
          overlaps(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance), bounds),
        ),
      )
    )
      result.captionCollisions++;
    // The label may be offset from a later segment but touch another portion
    // of its own winding route. This is just as unreadable as another edge.
    if (balancedCaptionMeetsRoute(caption, route)) result.captionCollisions++;
    for (let other = 0; other < index; other++)
      if (
        overlaps(
          inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance),
          route.captions[other],
        )
      )
        result.captionCollisions++;
  }
  const groupProblem = schematicGroupPathProblem(
    route.pieces.flatMap((piece) => [piece.start, piece.end]),
    nodes,
    route.route.edge,
    [...route.captions, ...route.markers.flatMap((marker) => marker.bounds)],
  );
  if (groupProblem) result.invalidRoutes++;
  result.problem =
    groupProblem ??
    (result.nodeCollisions
      ? "the rendered path enters a node or port clearance envelope"
      : result.overlaps
        ? "the route backtracks over itself"
        : result.selfIntersections
          ? "the route intersects itself"
          : result.captionCollisions
            ? "the caption collides with a node or route"
            : undefined);
  return result;
}

/** Complete visible-view metrics; protected and unresolved retained routes remain in the count. */
export function measureBalancedRoutes(
  nodes: readonly SchematicNode[],
  routes: readonly SchematicRoutedEdge[],
  options: BalancedGeometryOptions = {},
): BalancedRoutingMetrics {
  const result: BalancedRoutingMetrics = {
    totalLength: 0,
    cleanCrossings: 0,
    overlaps: 0,
    nodeCollisions: 0,
    captionCollisions: 0,
    unresolvedRoutes: options.unresolvedRoutes ?? 0,
    invalidRoutes: 0,
    invalidCrossings: 0,
    selfIntersections: 0,
    spacingViolations: 0,
    bends: 0,
    cost: 0,
  };
  const prepared = routes.map((route) => prepareBalancedRoute(route, nodes)),
    crossings: Point[] = [];
  for (let i = 0; i < prepared.length; i++) {
    const route = prepared[i],
      own = balancedRouteProblems(route, nodes, options);
    result.totalLength += route.length;
    result.bends += route.bends.length;
    result.nodeCollisions += own.nodeCollisions;
    result.overlaps += own.overlaps;
    result.invalidRoutes += own.invalidRoutes;
    result.selfIntersections += own.selfIntersections;
    result.captionCollisions += own.captionCollisions;
    for (let j = 0; j < i; j++) {
      const pair = measureBalancedPair(route, prepared[j], options.minimumEdgeDistance);
      result.overlaps += pair.overlaps;
      result.invalidCrossings += pair.invalidCrossings;
      result.cleanCrossings += pair.cleanCrossings;
      result.spacingViolations += pair.spacingViolations;
      result.captionCollisions += pair.captionCollisions;
      result.cost += pair.crossingCost;
      crossings.push(...pair.crossings);
    }
  }
  const coincident = coincidentCrossingPoints(crossings);
  for (const point of crossings)
    if (coincident.some((other) => length(point, other) <= epsilon)) {
      result.cleanCrossings--;
      result.invalidCrossings++;
    }
  for (let i = 0; i < crossings.length; i++)
    for (let j = 0; j < i; j++)
      if (length(crossings[i], crossings[j]) < BALANCED_ROUTING_DEFAULTS.crossingClusterDistance)
        result.cost += BALANCED_ROUTING_DEFAULTS.crossingClusterPenalty;
  result.cost = schematicRound(
    result.cost + result.totalLength + result.bends * BALANCED_ROUTING_DEFAULTS.bendPenalty,
  );
  result.totalLength = schematicRound(result.totalLength);
  return result;
}

/** Rectangles for search hints; validation above always uses rendered geometry. */
export function balancedFeatureObstacles(route: PreparedBalancedRoute): Bounds[] {
  const result = [...route.bends, ...route.markers.map((marker) => marker.point)].map((point) => ({
    x: point.x - BALANCED_ROUTING_DEFAULTS.crossingClearance,
    y: point.y - BALANCED_ROUTING_DEFAULTS.crossingClearance,
    width: BALANCED_ROUTING_DEFAULTS.crossingClearance * 2,
    height: BALANCED_ROUTING_DEFAULTS.crossingClearance * 2,
  }));
  for (const caption of route.captions)
    result.push(inflate(caption, BALANCED_ROUTING_DEFAULTS.captionClearance));
  for (const marker of route.markers) result.push(...marker.bounds);
  return result;
}
