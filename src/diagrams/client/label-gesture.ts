import type { EdgeLabelPlacement, EdgeRouting, Point } from "../contracts.js";
import { curveCaptionAnchor, nearestCurveCaptionAnchor } from "../edge-caption-curve.js";
import { type CaptionRouteOptions, captionAnchorNearRun } from "../edge-labels.js";
import { routeSegments } from "./routing.js";

export function captionDragMode(
  { altKey, ctrlKey, metaKey }: Pick<MouseEvent, "altKey" | "ctrlKey" | "metaKey">,
  isMac: boolean,
): "connect" | "slide" | "free" {
  return altKey ? "connect" : (isMac ? metaKey : ctrlKey) ? "slide" : "free";
}

type RunPosition = Pick<EdgeLabelPlacement, "segment" | "ratio">;
export interface CaptionSlide {
  readonly points: readonly Point[];
  readonly routing: EdgeRouting;
  readonly anchor: Point;
  readonly offset: number;
  previous: RunPosition;
}

function normalOffset(target: Point, point: Point, tangent: Point): number {
  const offset =
    ((target.y - point.y) * tangent.x - (target.x - point.x) * tangent.y) /
    (Math.hypot(tangent.x, tangent.y) || 1);
  return Math.max(-1_000_000, Math.min(1_000_000, offset));
}

/** The pointer may start on any letter or padding; project the translated caption anchor instead. */
export function beginCaptionSlide(
  points: readonly Point[],
  { routing, placement }: CaptionRouteOptions,
  origin: Point,
): CaptionSlide | undefined {
  const existing = placement?.basis === "curve" && curveCaptionAnchor(points, routing, placement);
  if (existing && placement)
    return {
      points,
      routing,
      anchor: existing.point,
      offset: placement.offset,
      previous: placement,
    };

  const visible = routeSegments(points, routing);
  const originals = routing === "orthogonal-rounded" ? routeSegments(points, false) : visible;
  const middleIndex = Math.floor(originals.length / 2);
  const middle = originals[middleIndex];
  const previous = placement ?? { segment: middle?.original?.index ?? middleIndex, ratio: 0.5 };
  const local =
    routing === "smooth" ? undefined : captionAnchorNearRun(visible, previous.segment, origin);
  const initial = nearestCurveCaptionAnchor(points, routing, local?.point ?? origin, { previous });
  if (!initial) return;
  const { point, tangent } = initial;
  return {
    points,
    routing,
    anchor: point,
    offset: normalOffset(origin, point, tangent),
    previous: initial,
  };
}

export function slideCaption(
  slide: CaptionSlide,
  delta: Point,
  tieDistance = 3,
): EdgeLabelPlacement | undefined {
  const hit = nearestCurveCaptionAnchor(
    slide.points,
    slide.routing,
    {
      x: slide.anchor.x + delta.x,
      y: slide.anchor.y + delta.y,
    },
    { previous: slide.previous, tieDistance },
  );
  if (!hit) return;
  const previous = { segment: hit.segment, ratio: hit.ratio };
  slide.previous = previous;
  return { ...previous, offset: slide.offset, basis: "curve" };
}

/** Smooth captions store a visual center in curve coordinates; other routes keep their chord placement. */
export function draggedLabelPlacement(
  points: readonly Point[],
  target: Point,
  routing?: EdgeRouting,
): EdgeLabelPlacement | undefined {
  if (routing === "smooth") {
    const hit = nearestCurveCaptionAnchor(points, routing, target);
    if (!hit) return;
    return {
      segment: hit.segment,
      ratio: hit.ratio,
      offset: normalOffset(target, hit.point, hit.tangent),
      basis: "curve",
    };
  }
  let best: { distance: number; placement: EdgeLabelPlacement } | undefined;
  for (let segment = 0; segment + 1 < points.length; segment++) {
    const start = points[segment],
      end = points[segment + 1];
    const dx = end.x - start.x,
      dy = end.y - start.y;
    const squared = dx * dx + dy * dy;
    if (!squared) continue;
    const ratio = Math.min(
      1,
      Math.max(0, ((target.x - start.x) * dx + (target.y - start.y) * dy) / squared),
    );
    const x = start.x + ratio * dx,
      y = start.y + ratio * dy;
    const distance = Math.hypot(target.x - x, target.y - y);
    if (!best || distance < best.distance)
      best = {
        distance,
        placement: {
          segment,
          ratio,
          offset: Math.max(
            -10000,
            Math.min(10000, ((target.y - y) * dx - (target.x - x) * dy) / Math.sqrt(squared)),
          ),
        },
      };
  }
  return best?.placement;
}
