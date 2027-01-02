export interface MeasuredLayerItem {
  id: string;
  /** Extent along the direction in which semantic ranks advance. */
  primarySize: number;
  /** Extent across a semantic rank, including displayed ports. */
  crossSize: number;
}

export interface PackedLayer {
  items: { id: string; primary: number; cross: number; band: number }[];
  primarySpan: number;
  crossSpan: number;
  bands: number;
  /** Unavoidable excess when an individual measured envelope exceeds the cap. */
  overflow: number;
}

export interface PackLayerOptions {
  spacing: number;
  maxSpan: number;
  alignment?: "start" | "center" | "end";
  /** The caller's existing deadline; this helper never starts a new budget. */
  check?(): void;
}

/** Measured-area heuristic, bounded for readability; it is not an optimal aspect ratio. */
export function automaticLayerSpan(items: readonly MeasuredLayerItem[], spacing: number): number {
  const area = items.reduce(
    (sum, item) => sum + (item.primarySize + spacing) * (item.crossSize + spacing),
    0,
  );
  return Math.min(2400, Math.max(640, Math.sqrt(area) * 1.6));
}

/**
 * Wrap consecutive members of ONE semantic rank into consecutive sublayers.
 * Reading a band across, then advancing to the next band, preserves input order.
 * No graph direction, rank, edge or ownership fact is changed.
 */
export function packLayer(
  items: readonly MeasuredLayerItem[],
  options: PackLayerOptions,
): PackedLayer {
  const { spacing, maxSpan, check } = options;
  if (!Number.isFinite(spacing) || spacing < 0 || !(maxSpan > 0))
    throw new RangeError("Layer packing requires nonnegative spacing and a positive span.");
  const shelves: { items: MeasuredLayerItem[]; primary: number; cross: number }[] = [];
  let shelf: (typeof shelves)[number] | undefined;
  for (const item of items) {
    check?.();
    if (
      !Number.isFinite(item.primarySize) ||
      !Number.isFinite(item.crossSize) ||
      item.primarySize <= 0 ||
      item.crossSize <= 0
    ) {
      throw new RangeError("Layer packing requires positive finite measured envelopes.");
    }
    const next = (shelf?.cross ?? 0) + (shelf?.items.length ? spacing : 0) + item.crossSize;
    if (!shelf || (shelf.items.length && next > maxSpan + 0.001)) {
      shelf = { items: [], primary: 0, cross: 0 };
      shelves.push(shelf);
    }
    shelf.cross += (shelf.items.length ? spacing : 0) + item.crossSize;
    shelf.primary = Math.max(shelf.primary, item.primarySize);
    shelf.items.push(item);
  }
  const crossSpan = shelves.reduce((largest, value) => Math.max(largest, value.cross), 0);
  const result: PackedLayer["items"] = [];
  let primary = 0;
  shelves.forEach((value, band) => {
    check?.();
    let cross =
      options.alignment === "start"
        ? 0
        : options.alignment === "end"
          ? crossSpan - value.cross
          : (crossSpan - value.cross) / 2;
    for (const item of value.items) {
      result.push({
        id: item.id,
        primary: primary + (value.primary - item.primarySize) / 2,
        cross,
        band,
      });
      cross += item.crossSize + spacing;
    }
    primary += value.primary + spacing;
  });
  return {
    items: result,
    primarySpan: shelves.length ? primary - spacing : 0,
    crossSpan,
    bands: shelves.length,
    overflow: Math.max(0, crossSpan - maxSpan),
  };
}
