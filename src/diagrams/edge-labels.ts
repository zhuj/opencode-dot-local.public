import {
  nearestRoutePoint,
  type RouteSegment,
  routePoint,
  routeSegments,
  routeTangent,
} from "./client/routing.js";
import type {
  Bounds,
  EdgeLabelAppearance,
  EdgeLabelPlacement,
  EdgeRouting,
  Point,
  ViewLayoutSettings,
} from "./contracts.js";
import { curveCaptionAnchor } from "./edge-caption-curve.js";
import { inflate, measureSchematicCaption } from "./schematic-geometry.js";

export interface EdgeLabelPosition {
  x: number;
  y: number;
  lines: string[];
}

export function routeLabelPosition(
  label: unknown,
  segment: RouteSegment | undefined,
  t: number,
  caption = false,
): EdgeLabelPosition | undefined {
  if (!label || !segment) return;
  const point = routePoint(segment, t);
  const direction = routeTangent(segment, t);
  const length = Math.hypot(direction.x, direction.y) || 1;
  // Keep horizontal annotations on the same side when an edge reverses.
  const side = direction.x < 0 ? -1 : 1;
  const offset = caption ? 22 : 9;
  const lines = caption ? String(label).split(/\r\n?|\n/) : [String(label)];
  return {
    x: point.x + ((side * direction.y) / length) * offset,
    y: point.y - ((side * direction.x) / length) * offset - (lines.length - 1) * 14,
    lines,
  };
}

/** Placement refers to persisted segments, independent of rounded subdivisions. */
export function placedRouteLabel(
  label: unknown,
  points: readonly Point[],
  placement: EdgeLabelPlacement,
): EdgeLabelPosition | undefined {
  const start = points[placement.segment],
    end = points[placement.segment + 1];
  if (!label || !start || !end) return;
  const ratio = Math.max(0, Math.min(1, placement.ratio));
  const direction = { x: end.x - start.x, y: end.y - start.y };
  const length = Math.hypot(direction.x, direction.y) || 1;
  const lines = String(label).split(/\r\n?|\n/);
  return {
    x: start.x + direction.x * ratio - (direction.y / length) * placement.offset,
    y:
      start.y +
      direction.y * ratio +
      (direction.x / length) * placement.offset -
      (lines.length - 1) * 14,
    lines,
  };
}
export interface CaptionRouteOptions {
  routing: EdgeRouting;
  placement?: EdgeLabelPlacement | null | undefined;
  appearance?: EdgeLabelAppearance | undefined;
}

export interface EdgeLabelAttachment {
  /** World-space envelope for layout, viewport bounds and hit targets. */
  readonly bounds: Bounds;
  readonly orientation?: {
    /** Painted rectangle in coordinates centered on the SVG rotation pivot. */
    readonly localRect: Bounds;
    readonly pivot: Point;
    readonly angle: number;
  };
}

export interface EdgeCaption extends EdgeLabelPosition, EdgeLabelAttachment {
  center: Point;
  angle: number;
  transform?: string;
  box?: Bounds;
}

export function captionPositionFromArgs(args: {
  [key: string]: unknown;
}): EdgeLabelPlacement | undefined {
  const { labelSegment, labelRatio, labelOffset, labelBasis } = args;
  if (
    typeof labelSegment !== "number" ||
    typeof labelRatio !== "number" ||
    typeof labelOffset !== "number"
  )
    return;
  return {
    segment: labelSegment,
    ratio: labelRatio,
    offset: labelOffset,
    ...(labelBasis === "curve" ? { basis: labelBasis } : {}),
  };
}

export const captionPositionNames = {
  auto: "Auto",
  "auto-horizontal": "Auto horizontal",
  "auto-follow": "Auto follow",
  "auto-follow-background": "Auto follow with background",
} satisfies Record<NonNullable<EdgeLabelAppearance["position"]>, string>;

export function captionPreset(value: string | undefined) {
  switch (value) {
    case "auto-horizontal":
      return { alignment: "horizontal", background: "none" } as const;
    case "auto-follow":
      return { alignment: "tangent", background: "none" } as const;
    case "auto-follow-background":
      return { alignment: "tangent", background: "box" } as const;
  }
}

export function isCaptionPosition(value: unknown): value is keyof typeof captionPositionNames {
  return typeof value === "string" && Object.hasOwn(captionPositionNames, value);
}

/** Resolve for drawing only. An occurrence must never store its inherited values. */
export function effectiveLabelAppearance(
  appearance?: EdgeLabelAppearance,
  layout?: ViewLayoutSettings,
): EdgeLabelAppearance {
  const local = captionPreset(appearance?.position);
  const defaults = captionPreset(layout?.labelPosition);
  return {
    mode: appearance?.mode,
    position: appearance?.position ?? layout?.labelPosition,
    alignment:
      appearance?.alignment ?? local?.alignment ?? layout?.labelAlignment ?? defaults?.alignment,
    background:
      appearance?.background ??
      local?.background ??
      layout?.labelBackground ??
      defaults?.background,
  };
}

export function captionAppearanceFromArgs(args: { [key: string]: unknown }): EdgeLabelAppearance {
  return {
    ...(args.labelMode === "hidden" || args.labelMode === "label" || args.labelMode === "type"
      ? { mode: args.labelMode }
      : {}),
    ...(isCaptionPosition(args.labelPosition) ? { position: args.labelPosition } : {}),
    alignment: args.labelAlignment === "tangent" ? "tangent" : "horizontal",
    background: args.labelBackground === "box" ? "box" : "none",
  };
}

const CAPTION_BOX_STROKE = 1;
const CAPTION_TOP_TO_BASELINE = 14;

export function captionBoxAttributes(box: Bounds, color: string) {
  return {
    ...box,
    fill: "#fff",
    stroke: color,
    "stroke-width": CAPTION_BOX_STROKE,
    "data-edge-caption-box": "",
  };
}

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Only the authored run may provide the visible tangent at a legacy chord anchor. */
export function captionAnchorNearRun(
  segments: readonly RouteSegment[],
  index: number,
  anchor: Point,
): { point: Point; tangent: Point } | undefined {
  const pieces: RouteSegment[] = [];
  for (const [i, segment] of segments.entries()) {
    const { start, end, firstControl, secondControl, original, outgoingOriginal } = segment;
    if (outgoingOriginal && firstControl) {
      if (index !== original?.index && index !== outgoingOriginal.index) continue;
      const a = midpoint(start, firstControl),
        b = midpoint(firstControl, end);
      const middle = midpoint(a, b);
      pieces.push(
        index === original?.index
          ? { start, firstControl: a, end: middle }
          : { start: middle, firstControl: b, end },
      );
    } else if (index === (original?.index ?? i)) {
      // Omit authored metadata so nearestRoutePoint returns a visible parameter.
      pieces.push({
        start,
        end,
        ...(firstControl ? { firstControl } : {}),
        ...(secondControl ? { secondControl } : {}),
      });
    }
  }
  const hit = nearestRoutePoint(pieces, anchor);
  const piece = hit && pieces[hit.segmentIndex];
  if (hit && piece) return { point: hit.point, tangent: routeTangent(piece, hit.t) };
}

function readableAngle(tangent?: Point): number {
  if (!tangent || (!tangent.x && !tangent.y)) return 0;
  const flip = tangent.x < 0 || (tangent.x === 0 && tangent.y < 0) ? -1 : 1;
  return (Math.atan2(tangent.y * flip, tangent.x * flip) * 180) / Math.PI;
}

export function presentEdgeCaption(
  position: EdgeLabelPosition,
  appearance?: EdgeLabelAppearance,
  tangent?: Point,
): EdgeCaption {
  const size = measureSchematicCaption(position.lines.join("\n"));
  const textBounds = {
    x: position.x - size.width / 2,
    y: position.y - CAPTION_TOP_TO_BASELINE,
    ...size,
  };
  const box = appearance?.background === "box" ? inflate(textBounds, 2) : undefined;
  const unrotated = box ? inflate(box, CAPTION_BOX_STROKE / 2) : textBounds;
  const angle = appearance?.alignment === "tangent" ? readableAngle(tangent) : 0;
  const center = { x: position.x, y: textBounds.y + size.height / 2 };
  const background = box ? { box } : {};
  if (!angle) return { ...position, center, angle: 0, ...background, bounds: unrotated };
  const radians = (angle * Math.PI) / 180;
  const sin = Math.abs(Math.sin(radians)),
    cos = Math.abs(Math.cos(radians));
  const width = unrotated.width * cos + unrotated.height * sin;
  const height = unrotated.width * sin + unrotated.height * cos;
  return {
    ...position,
    center,
    angle,
    transform: `rotate(${angle} ${center.x} ${center.y})`,
    ...background,
    bounds: { x: center.x - width / 2, y: center.y - height / 2, width, height },
    orientation: {
      localRect: { ...unrotated, x: -unrotated.width / 2, y: -unrotated.height / 2 },
      pivot: center,
      angle,
    },
  };
}

export function pointAtCaptionOffset(
  { point, tangent }: { point: Point; tangent: Point },
  offset: number,
): Point {
  const length = Math.hypot(tangent.x, tangent.y) || 1;
  return {
    x: point.x - (tangent.y / length) * offset,
    y: point.y + (tangent.x / length) * offset,
  };
}

/** An explicit Smooth curve placement is centered on its normal; legacy placement keeps its baseline. */
export function routeCaption(
  label: unknown,
  points: readonly Point[],
  { routing, placement, appearance }: CaptionRouteOptions,
  segments = routeSegments(points, routing),
): EdgeCaption | undefined {
  const originals = routing === "orthogonal-rounded" ? routeSegments(points, false) : segments;
  const index = Math.floor(originals.length / 2);
  const middle = originals[index];
  if (!placement && label && appearance?.position === "auto-follow-background") {
    // Recompute the zero-offset center on the painted path, even after a reroute.
    const segment = segments[Math.floor(segments.length / 2)];
    if (!segment) return;
    const point = routePoint(segment, 0.5);
    const lines = String(label).split(/\r\n?|\n/);
    const y =
      point.y + CAPTION_TOP_TO_BASELINE - measureSchematicCaption(lines.join("\n")).height / 2;
    return presentEdgeCaption({ x: point.x, y, lines }, appearance, routeTangent(segment, 0.5));
  }
  const curve =
    placement?.basis === "curve" ? curveCaptionAnchor(points, routing, placement) : undefined;
  if (label && curve && placement) {
    const { tangent } = curve;
    const origin = pointAtCaptionOffset(curve, placement.offset);
    const lines = String(label).split(/\r\n?|\n/);
    const baselineOffset =
      routing === "smooth"
        ? CAPTION_TOP_TO_BASELINE - measureSchematicCaption(lines.join("\n")).height / 2
        : -(lines.length - 1) * 14;
    return presentEdgeCaption(
      {
        x: origin.x,
        y: origin.y + baselineOffset,
        lines,
      },
      appearance,
      tangent,
    );
  }
  const placed = placement && placedRouteLabel(label, points, placement);
  const position = placed || routeLabelPosition(label, middle, 0.5, true);
  if (!position) return;
  let tangent: Point | undefined;
  if (appearance?.alignment === "tangent") {
    if (placed && placement) {
      const authored = routeSegments(points, false)[placement.segment];
      if (authored)
        tangent = captionAnchorNearRun(
          segments,
          placement.segment,
          routePoint(authored, Math.max(0, Math.min(1, placement.ratio))),
        )?.tangent;
    } else if (middle) {
      tangent =
        routing === "orthogonal-rounded"
          ? captionAnchorNearRun(segments, index, routePoint(middle, 0.5))?.tangent
          : routeTangent(middle, 0.5);
    }
  }
  return presentEdgeCaption(position, appearance, tangent);
}
