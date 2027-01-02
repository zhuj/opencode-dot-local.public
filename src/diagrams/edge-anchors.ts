import type { Bounds, NodeShape, Point } from "./contracts.js";
import { octagonCut } from "./node-style.js";

/** Intersect the virtual center-to-neighbor ray with the current body outline. */
export function centerBodyAnchor(
  bounds: Bounds,
  shape: NodeShape,
  toward: Point,
  correction = 0,
): Point {
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const radius = Math.min(bounds.width, bounds.height) / 2;
  const rx = (shape === "junction" ? radius : bounds.width / 2) + correction;
  const ry = (shape === "junction" ? radius : bounds.height / 2) + correction;
  const dx = toward.x - center.x,
    dy = toward.y - center.y;
  if (rx <= 0 || ry <= 0 || (!dx && !dy)) return center;
  const horizontal = Math.abs(dx) / rx,
    vertical = Math.abs(dy) / ry;
  const scale =
    shape === "ellipse" || shape === "junction"
      ? Math.hypot(horizontal, vertical)
      : shape === "diamond"
        ? horizontal + vertical
        : shape === "octagon"
          ? Math.max(
              horizontal,
              vertical,
              (Math.abs(dx) + Math.abs(dy)) / (rx + ry - octagonCut(bounds.width, bounds.height)),
            )
          : Math.max(horizontal, vertical);
  return { x: center.x + dx / scale, y: center.y + dy / scale };
}

/** An automatic orthogonal route meets the outline at its lane's coordinate. */
export function orthogonalBodyAnchor(bounds: Bounds, shape: NodeShape, toward: Point): Point {
  const rx = bounds.width / 2,
    ry = bounds.height / 2;
  const center = { x: bounds.x + rx, y: bounds.y + ry };
  if (rx <= 0 || ry <= 0) return center;
  const extent = (coordinate: number): number => {
    const normalized = Math.min(1, Math.abs(coordinate));
    if (shape === "ellipse" || shape === "junction")
      return Math.sqrt(Math.max(0, 1 - normalized * normalized));
    if (shape === "diamond") return 1 - normalized;
    return 1;
  };
  if (toward.y >= bounds.y && toward.y <= bounds.y + bounds.height) {
    const x =
      shape === "octagon"
        ? rx -
          Math.max(0, Math.abs(toward.y - center.y) - ry + octagonCut(bounds.width, bounds.height))
        : rx * extent((toward.y - center.y) / ry);
    if (toward.x >= bounds.x + bounds.width) return { x: center.x + x, y: toward.y };
    if (toward.x <= bounds.x) return { x: center.x - x, y: toward.y };
  }
  if (toward.x >= bounds.x && toward.x <= bounds.x + bounds.width) {
    const y =
      shape === "octagon"
        ? ry -
          Math.max(0, Math.abs(toward.x - center.x) - rx + octagonCut(bounds.width, bounds.height))
        : ry * extent((toward.x - center.x) / rx);
    if (toward.y >= bounds.y + bounds.height) return { x: toward.x, y: center.y + y };
    if (toward.y <= bounds.y) return { x: toward.x, y: center.y - y };
  }
  // A moved node can temporarily leave an old bend inside its body or beyond a
  // corner. Keep a finite attachment to the actual outline until the next plan.
  return centerBodyAnchor(bounds, shape, toward);
}
