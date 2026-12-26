import type { Bounds, Point } from "./contracts.js";

export const schematicRound = (value: number): number => Math.round(value * 1000) / 1000;
export const samePoint = (a: Point, b: Point): boolean =>
  Math.abs(a.x - b.x) < 0.001 && Math.abs(a.y - b.y) < 0.001;
export const inflate = (rect: Bounds, gap: number): Bounds => ({
  x: rect.x - gap,
  y: rect.y - gap,
  width: rect.width + gap * 2,
  height: rect.height + gap * 2,
});
export const overlaps = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.width - 0.001 &&
  b.x < a.x + a.width - 0.001 &&
  a.y < b.y + b.height - 0.001 &&
  b.y < a.y + a.height - 0.001;
export const pointInside = (point: Point, rect: Bounds): boolean =>
  point.x > rect.x + 0.001 &&
  point.x < rect.x + rect.width - 0.001 &&
  point.y > rect.y + 0.001 &&
  point.y < rect.y + rect.height - 0.001;
export const segmentBounds = (a: Point, b: Point, gap = 0): Bounds => ({
  x: Math.min(a.x, b.x) - gap,
  y: Math.min(a.y, b.y) - gap,
  width: Math.abs(a.x - b.x) + gap * 2,
  height: Math.abs(a.y - b.y) + gap * 2,
});

export function segmentCrossesRectangle(a: Point, b: Point, rect: Bounds): boolean {
  if (Math.abs(a.x - b.x) < 0.001)
    return (
      a.x > rect.x + 0.001 &&
      a.x < rect.x + rect.width - 0.001 &&
      Math.max(a.y, b.y) > rect.y + 0.001 &&
      Math.min(a.y, b.y) < rect.y + rect.height - 0.001
    );
  if (Math.abs(a.y - b.y) < 0.001)
    return (
      a.y > rect.y + 0.001 &&
      a.y < rect.y + rect.height - 0.001 &&
      Math.max(a.x, b.x) > rect.x + 0.001 &&
      Math.min(a.x, b.x) < rect.x + rect.width - 0.001
    );
  return true; // Schematic routes never accept a diagonal segment.
}

export function simplifyOrthogonal(points: readonly Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const next = { x: schematicRound(point.x), y: schematicRound(point.y) };
    if (result.length && samePoint(next, result.at(-1)!)) continue;
    while (result.length > 1) {
      const a = result.at(-2)!,
        b = result.at(-1)!;
      // Joined waypoint routes may visit a guide and immediately retrace the
      // same line. Removing that excursion adds no new covered segment.
      const horizontal = Math.abs(a.y - b.y) < 0.001 && Math.abs(b.y - next.y) < 0.001;
      const vertical = Math.abs(a.x - b.x) < 0.001 && Math.abs(b.x - next.x) < 0.001;
      if (!horizontal && !vertical) break;
      result.pop();
    }
    if (!result.length || !samePoint(next, result.at(-1)!)) result.push(next);
  }
  return result;
}

/** Small deterministic spatial grid; huge entries use a bounded overflow list. */
export class SchematicSpatialIndex<T extends Bounds> {
  private readonly cells = new Map<string, Set<T>>();
  private readonly large = new Set<T>();
  constructor(private readonly cellSize = 160) {}
  private keys(rect: Bounds): string[] | undefined {
    const x0 = Math.floor(rect.x / this.cellSize),
      x1 = Math.floor((rect.x + rect.width) / this.cellSize);
    const y0 = Math.floor(rect.y / this.cellSize),
      y1 = Math.floor((rect.y + rect.height) / this.cellSize);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 256) return;
    const keys: string[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(`${x}:${y}`);
    return keys;
  }
  add(rect: T): void {
    const keys = this.keys(rect);
    if (!keys) {
      this.large.add(rect);
      return;
    }
    for (const key of keys) {
      const cell = this.cells.get(key) ?? new Set<T>();
      cell.add(rect);
      this.cells.set(key, cell);
    }
  }
  query(rect: Bounds): T[] {
    const result = new Set<T>(this.large);
    const keys = this.keys(rect);
    if (keys)
      for (const key of keys) for (const item of this.cells.get(key) ?? []) result.add(item);
    else for (const cell of this.cells.values()) for (const item of cell) result.add(item);
    return [...result];
  }
}

/** Same font scale in workers and Bun; conservative widths avoid canvas dependency. */
export function measureSchematicCaption(text: string): { width: number; height: number } {
  const lines = text.split("\n");
  return {
    width:
      Math.ceil(
        Math.max(
          0,
          ...lines.map((line) =>
            [...line].reduce(
              (sum, char) =>
                sum +
                (/[^\u0000-\u02ff]/u.test(char)
                  ? 11.5
                  : /[ilI.,'` ]/.test(char)
                    ? 3.8
                    : /[MW@]/.test(char)
                      ? 10
                      : 6.5),
              0,
            ),
          ),
        ),
      ) + 12,
    height: Math.max(1, lines.length) * 14 + 6,
  };
}
