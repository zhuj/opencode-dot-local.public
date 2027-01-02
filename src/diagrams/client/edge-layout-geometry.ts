import { type Args, type GEdge, GGraph, GPort, type Point } from "@eclipse-glsp/client";
import type { EdgeMarker } from "../contracts.js";
import { markerShape } from "../edge-appearance.js";
import { edgeLabelAttachment } from "../edge-label-geometry.js";
import {
  captionAppearanceFromArgs,
  captionPositionFromArgs,
  type EdgeCaption,
  type EdgeLabelAttachment,
  type EdgeLabelPosition,
  routeCaption,
  routeLabelPosition,
} from "../edge-labels.js";
import { type PortSide, portOutward } from "../port-geometry.js";
import { edgeRouting } from "./edge-router.js";
import { sameGeometryInputs } from "./geometry-cache.js";
import {
  type RouteSegment,
  routePath,
  routePoint,
  routeSegments,
  routeTangent,
} from "./routing.js";

export interface EdgeMarkerPosition {
  transform: string;
}
export { type EdgeLabelPosition, placedRouteLabel, routeLabelPosition } from "../edge-labels.js";
export type EdgeLabelSide = "source" | "target" | "influence" | "caption";
export type EdgeHandleKey = "source" | "target" | `bend:${number}`;
export interface EdgeHandlePosition {
  key: EdgeHandleKey;
  attrs: Record<string, number>;
}
export interface EdgePositionGeometry {
  path: string;
  sourceMarker?: EdgeMarkerPosition;
  targetMarker?: EdgeMarkerPosition;
  labels: Partial<Record<EdgeLabelSide, EdgeLabelPosition>>;
  caption?: EdgeCaption;
  labelAttachment: EdgeLabelAttachment;
  handles: EdgeHandlePosition[];
  labelJoin: { cx: number; cy: number; r: number };
}

const geometryCache = new WeakMap<GEdge, { inputs: unknown[]; geometry: EdgePositionGeometry }>();

function geometryInputs(edge: GEdge, points: readonly Point[], showHandles: boolean): unknown[] {
  const args = edge.args ?? {};
  const source = edge.source,
    target = edge.target;
  const inputs: unknown[] = [
    edgeRouting(edge),
    args.sourceMarker,
    args.targetMarker,
    args.sourceMultiplicity,
    args.targetMultiplicity,
    args.influenceStrength,
    args.relationshipLabel,
    args.labelSegment,
    args.labelRatio,
    args.labelOffset,
    args.labelBasis,
    args.labelPosition,
    args.labelAlignment,
    args.labelBackground,
    source instanceof GPort,
    source instanceof GPort ? (source as GPort & { args?: Args }).args?.side : undefined,
    target instanceof GPort,
    target instanceof GPort ? (target as GPort & { args?: Args }).args?.side : undefined,
    showHandles,
    (showHandles || args.edgeLabelEndpoint) && edge.root instanceof GGraph
      ? edge.root.zoom
      : undefined,
    points.length,
  ];
  for (const point of points) inputs.push(point.x, point.y);
  return inputs;
}

function markerPosition(
  marker: EdgeMarker,
  tip: Point,
  direction: Point,
): EdgeMarkerPosition | undefined {
  const shape = markerShape(marker, "", tip, direction);
  return shape ? { transform: shape.transform } : undefined;
}

function handlePositions(
  edge: GEdge,
  segments: readonly RouteSegment[],
  points: readonly Point[],
): EdgeHandlePosition[] {
  const first = segments[0],
    last = segments.at(-1);
  if (!first || !last) return [];
  const zoom = edge.root instanceof GGraph ? edge.root.zoom || 1 : 1;
  const endpoint = (
    key: "source" | "target",
    segment: RouteSegment,
    at: 0 | 1,
    direction: number,
  ): EdgeHandlePosition => {
    const point = routePoint(segment, at);
    const tangent = routeTangent(segment, at);
    const length = Math.hypot(tangent.x, tangent.y) || 1;
    const distance = Math.min(
      8 / zoom,
      Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y) / 3,
    );
    const x = point.x + ((direction * tangent.x) / length) * distance;
    const y = point.y + ((direction * tangent.y) / length) * distance;
    return {
      key,
      attrs: {
        x: x - 4.75 / zoom,
        y: y - 4.75 / zoom,
        width: 9.5 / zoom,
        height: 9.5 / zoom,
        rx: 2 / zoom,
      },
    };
  };
  return [
    endpoint("source", first, 0, 1),
    endpoint("target", last, 1, -1),
    ...points.slice(1, -1).map(
      (point, index): EdgeHandlePosition => ({
        key: `bend:${index}`,
        attrs: { cx: point.x, cy: point.y, r: 5 / zoom },
      }),
    ),
  ];
}

/** Shared by complete SVG rendering, geometry updates and hit testing. Treat the result as read-only. */
export function edgePositionGeometry(
  edge: GEdge,
  points: readonly Point[],
  handles: "selection" | "bend" = "selection",
): EdgePositionGeometry {
  const showHandles = handles === "bend" || edge.selected;
  const inputs = geometryInputs(edge, points, showHandles),
    previous = geometryCache.get(edge);
  if (previous && sameGeometryInputs(previous.inputs, inputs)) return previous.geometry;
  const geometry = computeEdgePositionGeometry(edge, points, showHandles);
  geometryCache.set(edge, { inputs, geometry });
  return geometry;
}

function computeEdgePositionGeometry(
  edge: GEdge,
  points: readonly Point[],
  showHandles: boolean,
): EdgePositionGeometry {
  const args = edge.args ?? {};
  const segments = routeSegments(points, edgeRouting(edge));
  const first = segments[0],
    last = segments.at(-1),
    middle = segments[Math.floor(segments.length / 2)];
  const options = {
    routing: edgeRouting(edge),
    placement: captionPositionFromArgs(args),
    appearance: captionAppearanceFromArgs(args),
  };
  const caption = routeCaption(args.relationshipLabel, points, options, segments);
  const labelAttachment = caption ?? edgeLabelAttachment(args.relationshipLabel, points, options);
  const labelBounds = labelAttachment.bounds;
  const zoom = args.edgeLabelEndpoint && edge.root instanceof GGraph ? edge.root.zoom || 1 : 1;
  const geometry: EdgePositionGeometry = {
    path: routePath(segments),
    labels: {},
    caption,
    labelAttachment,
    handles: showHandles ? handlePositions(edge, segments, points) : [],
    labelJoin: {
      cx: args.relationshipLabel
        ? labelBounds.x + labelBounds.width + 5 / zoom
        : labelBounds.x + labelBounds.width / 2,
      cy: labelBounds.y + labelBounds.height / 2,
      r: 4 / zoom,
    },
  };
  if (first) {
    const source = edge.source;
    const outward =
      source instanceof GPort
        ? portOutward((source as GPort & { args?: Args }).args?.side as PortSide)
        : routeTangent(first, 0);
    geometry.sourceMarker = markerPosition(
      String(args.sourceMarker ?? "none") as EdgeMarker,
      first.start,
      { x: -outward.x, y: -outward.y },
    );
  }
  if (last) {
    const target = edge.target;
    const outward =
      target instanceof GPort
        ? portOutward((target as GPort & { args?: Args }).args?.side as PortSide)
        : undefined;
    geometry.targetMarker = markerPosition(
      String(args.targetMarker ?? "open-arrow") as EdgeMarker,
      last.end,
      outward ? { x: -outward.x, y: -outward.y } : routeTangent(last, 1),
    );
  }
  const labels: [EdgeLabelSide, EdgeLabelPosition | undefined][] = [
    ["source", routeLabelPosition(args.sourceMultiplicity, first, 0.2)],
    ["target", routeLabelPosition(args.targetMultiplicity, last, 0.8)],
    ["influence", routeLabelPosition(args.influenceStrength, middle, 0.5)],
    ["caption", caption && { x: caption.x, y: caption.y, lines: caption.lines }],
  ];
  for (const [key, value] of labels) if (value) geometry.labels[key] = value;
  return geometry;
}
