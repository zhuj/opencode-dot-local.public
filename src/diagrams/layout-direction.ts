import type { Bounds, LayoutDirection, Point } from "./contracts.js";

export const horizontalLayout = (direction: LayoutDirection): boolean =>
  direction === "right" || direction === "left";

/** Canonical forward rank of a physical envelope, including its reverse-facing extent. */
export const layoutPrimary = (bounds: Bounds, direction: LayoutDirection): number =>
  direction === "right"
    ? bounds.x
    : direction === "left"
      ? -bounds.x - bounds.width
      : direction === "down"
        ? bounds.y
        : -bounds.y - bounds.height;

/** Reflect complete envelopes, not just their origins; bodies and physical ports keep their orientation. */
export const orientLayoutPosition = (
  point: Point,
  size: Pick<Bounds, "width" | "height">,
  direction: LayoutDirection,
): Point =>
  direction === "left"
    ? { x: -point.x - size.width, y: point.y }
    : direction === "up"
      ? { x: point.x, y: -point.y - size.height }
      : point;
