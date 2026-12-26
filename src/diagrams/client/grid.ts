import type { Bounds, Point } from "../contracts.js";

export interface GridSettings {
  enabled: boolean;
  size: number;
  visible: boolean;
}

export function snapCoordinate(value: number, grid?: GridSettings): number {
  if (!grid?.enabled) return value;
  return Math.round(value / grid.size) * grid.size || 0;
}

export function snapPoint(point: Point, grid?: GridSettings): Point {
  if (!grid?.enabled) return point;
  return { x: snapCoordinate(point.x, grid), y: snapCoordinate(point.y, grid) };
}

export function nodeCenter(bounds: Bounds): Point {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

/** Positions remain top-left coordinates; only the placement anchor is snapped. */
export function snapNodePosition(
  position: Point,
  size: Pick<Bounds, "width" | "height">,
  grid?: GridSettings,
): Point {
  if (!grid?.enabled) return position;
  const center = snapPoint(
    nodeCenter({ x: position.x, y: position.y, width: size.width, height: size.height }),
    grid,
  );
  return { x: center.x - size.width / 2, y: center.y - size.height / 2 };
}

export function moveOffset(anchor: Point, delta: Point, grid?: GridSettings): Point {
  if (!grid?.enabled) return { x: Math.round(delta.x), y: Math.round(delta.y) };
  const point = snapPoint({ x: anchor.x + delta.x, y: anchor.y + delta.y }, grid);
  return { x: point.x - anchor.x, y: point.y - anchor.y };
}

/** Keyboard movement must not pull the untouched axis onto the grid. */
export function nudgeOffset(bounds: Bounds, delta: Point, grid?: GridSettings): Point {
  const offset = moveOffset(nodeCenter(bounds), delta, grid);
  return { x: delta.x ? offset.x : 0, y: delta.y ? offset.y : 0 };
}

export function resizeBounds(
  original: Bounds,
  side: string,
  delta: Point,
  aspect: boolean,
  centered: boolean,
  grid?: GridSettings,
): Bounds {
  const horizontal = side.includes("left") ? -1 : side.includes("right") ? 1 : 0;
  const vertical = side.includes("top") ? -1 : side.includes("bottom") ? 1 : 0;
  const factor = centered ? 2 : 1;
  const minimumWidth = Math.min(24, original.width);
  const minimumHeight = Math.min(24, original.height);
  const edgeTravel = (
    position: number,
    size: number,
    minimum: number,
    direction: number,
    travel: number,
  ) => {
    if (!grid?.enabled || !direction) return travel;
    // Ordinary resizes keep the opposite edge fixed and snap the moving center.
    // Alt keeps the original center fixed, so its dragged edge remains the anchor.
    const anchor = centered ? position + (direction > 0 ? size : 0) : position + size / 2;
    const travelScale = centered ? 1 : 0.5;
    const limit = (anchor + ((direction * (minimum - size)) / factor) * travelScale) / grid.size;
    const snapped = snapCoordinate(anchor + travel * travelScale, grid);
    const legal =
      direction > 0
        ? Math.max(snapped, Math.ceil(limit) * grid.size)
        : Math.min(snapped, Math.floor(limit) * grid.size);
    return (legal - anchor) / travelScale;
  };
  const minimumScale = Math.max(minimumWidth / original.width, minimumHeight / original.height);
  const widthChange =
    factor *
    horizontal *
    edgeTravel(
      original.x,
      original.width,
      aspect ? original.width * minimumScale : minimumWidth,
      horizontal,
      delta.x,
    );
  const heightChange =
    factor *
    vertical *
    edgeTravel(
      original.y,
      original.height,
      aspect ? original.height * minimumScale : minimumHeight,
      vertical,
      delta.y,
    );
  let width = Math.max(minimumWidth, original.width + widthChange);
  let height = Math.max(minimumHeight, original.height + heightChange);
  if (aspect) {
    const dominant =
      Math.abs((horizontal * delta.x) / original.width) >=
      Math.abs((vertical * delta.y) / original.height)
        ? widthChange / original.width
        : heightChange / original.height;
    // With Shift, the dominant axis supplies the snap; the other keeps the ratio.
    const scale = Math.max(minimumScale, 1 + dominant);
    width = original.width * scale;
    height = original.height * scale;
  }
  return {
    x: original.x + (original.width - width) * (centered ? 0.5 : (1 - horizontal) / 2),
    y: original.y + (original.height - height) * (centered ? 0.5 : (1 - vertical) / 2),
    width,
    height,
  };
}
