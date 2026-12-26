import type { EdgeLengthPriority } from "../contracts.js";

export interface RankItem {
  readonly index: number;
  readonly type: string;
  readonly primarySize: number;
  readonly crossSize: number;
  readonly primaryInset: number;
  readonly crossInset: number;
}

export interface RankPoint {
  readonly primary: number;
  readonly cross: number;
}

interface RankGridOptions {
  readonly spacing: number;
  readonly maxSpan: number;
  readonly primary: number;
  readonly priority?: EdgeLengthPriority;
  readonly parents: ReadonlyMap<number, readonly RankPoint[]>;
  readonly check: () => void;
}

const offsets = (sizes: readonly number[], spacing: number) => {
  let offset = 0;
  return sizes.map((size) => {
    const start = offset;
    offset += size + spacing;
    return start;
  });
};

function pack(items: readonly RankItem[], columns: number, options: RankGridOptions) {
  const widths = Array<number>(columns).fill(0),
    heights = Array<number>(Math.ceil(items.length / columns)).fill(0);
  items.forEach((item, index) => {
    options.check();
    const col = index % columns,
      row = Math.floor(index / columns);
    widths[col] = Math.max(widths[col], item.crossSize);
    heights[row] = Math.max(heights[row], item.primarySize);
  });
  const xs = offsets(widths, options.spacing),
    ys = offsets(heights, options.spacing);
  return {
    members: items.map((item, index) => {
      const col = index % columns,
        row = Math.floor(index / columns);
      return {
        item,
        primary: options.primary + ys[row] + (heights[row] - item.primarySize) / 2,
        cross: xs[col] + (widths[col] - item.crossSize) / 2,
      };
    }),
    primarySpan: ys[ys.length - 1] + heights[heights.length - 1],
    crossSpan: xs[columns - 1] + widths[columns - 1],
  };
}

function reorder(
  items: readonly RankItem[],
  columns: number,
  options: RankGridOptions,
): RankItem[] {
  const result = [...items];
  for (let start = 0; start < items.length; ) {
    let end = start + 1;
    while (end < items.length && items[end].type === items[start].type) end++;
    const ordered = items
      .slice(start, end)
      .map((item) => {
        const parents = options.parents.get(item.index) ?? [];
        const cross = parents.length
          ? parents.reduce((sum, parent) => sum + parent.cross, 0) / parents.length
          : 0;
        return { item, cross };
      })
      .sort((a, b) => a.cross - b.cross || a.item.index - b.item.index);
    // Fill each type's reserved cells by column, not by reading order, so
    // siblings can stay close to a parent across multiple rows.
    const slots = ordered
      .map((_, index) => start + index)
      .sort((a, b) => (a % columns) - (b % columns) || a - b);
    slots.forEach((slot, index) => {
      result[slot] = ordered[index].item;
    });
    start = end;
  }
  return result;
}

/** Each rank commits independently. Child or skip-rank edges cannot choose an earlier grid. */
export function arrangeRankGrid(items: readonly RankItem[], options: RankGridOptions) {
  const ordered = [...items].sort(
    (a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) || a.index - b.index,
  );
  const maxWidth = ordered.reduce((max, item) => Math.max(max, item.crossSize), 0);
  const averageWidth = ordered.reduce((sum, item) => sum + item.crossSize, 0) / ordered.length;
  const columnLimit = (width: number) =>
    Math.max(
      1,
      Math.min(
        items.length,
        Math.floor((options.maxSpan + options.spacing + 0.001) / (width + options.spacing)),
      ),
    );
  const conservative = columnLimit(maxWidth),
    optimistic = columnLimit(averageWidth);
  const columnCounts = new Set([
    optimistic,
    Math.ceil((optimistic + conservative) / 2),
    conservative,
  ]);
  let iterations = 0,
    improvements = 0;
  function candidate(grid: ReturnType<typeof pack>, shift: number) {
    let total = 0,
      longest = 0;
    for (const { item, primary, cross } of grid.members) {
      options.check();
      for (const parent of options.parents.get(item.index) ?? []) {
        const length = Math.hypot(
          primary + item.primaryInset - parent.primary,
          cross + item.crossInset + shift - parent.cross,
        );
        total += length;
        longest = Math.max(longest, length);
      }
    }
    const score = (options.priority === "total-first" ? [total, longest] : [longest, total]).map(
      (value) => Math.round(value * 1000),
    );
    return { grid, shift, score };
  }

  let best: ReturnType<typeof candidate> | undefined;
  let columns = conservative;
  for (const count of columnCounts) {
    const base = pack(ordered, count, options);
    if (count !== 1 && base.crossSpan > options.maxSpan + 0.001) continue;
    // Keep the widest fitting grid; extra rows increase the height of all following ranks.
    columns = count;
    best = candidate(base, -base.crossSpan / 2);
    iterations++;
    if (options.parents.size)
      for (const grid of [base, pack(reorder(ordered, count, options), count, options)]) {
        if (count !== 1 && grid.crossSpan > options.maxSpan + 0.001) continue;
        const offsets: number[] = [];
        for (const { item, cross } of grid.members)
          for (const parent of options.parents.get(item.index) ?? []) {
            offsets.push(parent.cross - cross - item.crossInset);
          }
        offsets.sort((a, b) => a - b);
        const low = offsets[0],
          high = offsets.at(-1);
        if (low === undefined || high === undefined) continue;
        const average = offsets.reduce((sum, value) => sum + value, 0) / offsets.length;
        for (const shift of new Set([
          -grid.crossSpan / 2,
          (low + high) / 2,
          offsets[Math.floor(offsets.length / 2)],
          average,
        ])) {
          const next = candidate(grid, shift);
          iterations++;
          const [primary, secondary] = next.score,
            [bestPrimary, bestSecondary] = best.score;
          if (primary > bestPrimary || (primary === bestPrimary && secondary >= bestSecondary))
            continue;
          best = next;
          improvements++;
        }
      }
    break;
  }
  if (!best) throw new Error("Could not pack a nonempty semantic rank.");
  const { grid, shift } = best;
  return {
    members: grid.members.map((member) => ({ ...member, cross: member.cross + shift })),
    primarySpan: grid.primarySpan,
    wrapped: items.length > columns,
    iterations,
    improvements,
  };
}
