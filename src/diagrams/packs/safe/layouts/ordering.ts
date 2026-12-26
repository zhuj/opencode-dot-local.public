import type {
  TypedLayoutCell,
  TypedLayoutContext,
  TypedLayoutNode,
} from "../../../typed-layout/contracts.js";
import {
  compareLayoutIds,
  crossingOrder,
  type LayoutArc,
  layoutItem,
  layoutValue,
} from "../../../typed-layout/graph.js";

/** Weight expresses reading emphasis only; it never changes an authored relationship. */
export interface ReadingArc extends LayoutArc {
  weight?: number;
}

interface Neighbor {
  id: string;
  weight: number;
}
interface OrderedGroup {
  band: number;
  ids: string[];
}
type Quality = readonly [crossings: number, doglegs: number, distance: number, span: number];

const weightOf = (arc: ReadingArc): number => arc.weight ?? 1;
const better = (candidate: Quality, previous: Quality): boolean => {
  for (let index = 0; index < candidate.length; index++) {
    const next = layoutItem(candidate, index),
      before = layoutItem(previous, index);
    if (next !== before) return next < before;
  }
  return false;
};

/** Count inversions in O(E log E), without counting shared endpoints as crossings. */
function crossings(
  edges: readonly ReadingArc[],
  bands: ReadonlyMap<string, number>,
  positions: ReadonlyMap<string, number>,
): number {
  const pairs = new Map<string, { from: number; to: number; weight: number }[]>();
  for (const edge of edges) {
    const sourceBand = layoutValue(bands, edge.source),
      targetBand = layoutValue(bands, edge.target);
    if (sourceBand === targetBand) continue;
    const forward = sourceBand < targetBand,
      key = forward ? `${sourceBand}:${targetBand}` : `${targetBand}:${sourceBand}`;
    const pair = pairs.get(key) ?? [];
    pair.push({
      from: layoutValue(positions, forward ? edge.source : edge.target),
      to: layoutValue(positions, forward ? edge.target : edge.source),
      weight: weightOf(edge),
    });
    pairs.set(key, pair);
  }
  let count = 0;
  for (const pair of pairs.values()) {
    pair.sort((a, b) => a.from - b.from || a.to - b.to);
    const coordinates = [...new Set(pair.map((edge) => edge.to))].sort((a, b) => a - b);
    const indices = new Map(coordinates.map((coordinate, index) => [coordinate, index + 1]));
    const tree = new Array<number>(coordinates.length + 1).fill(0);
    let total = 0,
      start = 0;
    while (start < pair.length) {
      let end = start + 1;
      while (end < pair.length && layoutItem(pair, end).from === layoutItem(pair, start).from)
        end++;
      for (let index = start; index < end; index++) {
        const edge = layoutItem(pair, index),
          target = indices.get(edge.to) ?? 0;
        let prefix = 0;
        for (let cursor = target; cursor > 0; cursor -= cursor & -cursor)
          prefix += layoutItem(tree, cursor);
        count += edge.weight * (total - prefix);
      }
      for (let index = start; index < end; index++) {
        const edge = layoutItem(pair, index),
          target = indices.get(edge.to) ?? 0;
        for (let cursor = target; cursor < tree.length && cursor > 0; cursor += cursor & -cursor)
          tree[cursor] = layoutItem(tree, cursor) + edge.weight;
        total += edge.weight;
      }
      start = end;
    }
  }
  return count;
}

function quality(
  ids: readonly string[],
  arcs: readonly ReadingArc[],
  bands: ReadonlyMap<string, number>,
  positions: ReadonlyMap<string, number>,
): Quality {
  let doglegs = 0,
    distance = 0,
    minimum = Number.POSITIVE_INFINITY,
    maximum = Number.NEGATIVE_INFINITY;
  for (const id of ids) {
    const position = layoutValue(positions, id);
    minimum = Math.min(minimum, position);
    maximum = Math.max(maximum, position);
  }
  for (const arc of arcs) {
    const delta = Math.abs(layoutValue(positions, arc.source) - layoutValue(positions, arc.target));
    if (delta && layoutValue(bands, arc.source) !== layoutValue(bands, arc.target))
      doglegs += weightOf(arc);
    distance += delta * weightOf(arc);
  }
  return [crossings(arcs, bands, positions), doglegs, distance, maximum - minimum];
}

/** Least-squares monotone projection keeps ordered cards one integer track apart. */
function alignedPositions(targets: readonly { value: number; weight: number }[]): number[] {
  const blocks: { first: number; last: number; sum: number; weight: number }[] = [];
  targets.forEach((target, index) => {
    blocks.push({
      first: index,
      last: index,
      sum: (target.value - index) * target.weight,
      weight: target.weight,
    });
    while (blocks.length > 1) {
      const right = layoutItem(blocks, blocks.length - 1),
        left = layoutItem(blocks, blocks.length - 2);
      if (left.sum / left.weight <= right.sum / right.weight) break;
      blocks.pop();
      left.last = right.last;
      left.sum += right.sum;
      left.weight += right.weight;
    }
  });
  const positions = new Array<number>(targets.length);
  for (const block of blocks) {
    const offset = Math.round(block.sum / block.weight);
    for (let index = block.first; index <= block.last; index++) positions[index] = offset + index;
  }
  return positions;
}

function componentTracks(
  ids: readonly string[],
  bands: ReadonlyMap<string, number>,
  arcs: readonly ReadingArc[],
): Map<string, number> {
  const byBand = new Map<number, string[]>();
  const neighbors = new Map(ids.map((id) => [id, [] as Neighbor[]]));
  for (const id of ids) {
    const band = layoutValue(bands, id),
      group = byBand.get(band) ?? [];
    group.push(id);
    byBand.set(band, group);
  }
  for (const arc of arcs) {
    layoutValue(neighbors, arc.source).push({ id: arc.target, weight: weightOf(arc) });
    layoutValue(neighbors, arc.target).push({ id: arc.source, weight: weightOf(arc) });
  }
  const seed = crossingOrder(ids, bands, arcs);
  const groups: OrderedGroup[] = [...byBand]
    .sort(([a], [b]) => a - b)
    .map(([band, members]) => ({
      band,
      ids: members.sort(
        (a, b) => layoutValue(seed, a) - layoutValue(seed, b) || compareLayoutIds(a, b),
      ),
    }));
  const width = Math.max(...groups.map((group) => group.ids.length));
  const positions = new Map<string, number>();
  for (const group of groups)
    group.ids.forEach((id, index) => {
      positions.set(id, index + Math.floor((width - group.ids.length) / 2));
    });
  let best = new Map(positions),
    bestQuality = quality(ids, arcs, bands, positions);
  // Keep the best verified logical ordering, not simply the last oscillating sweep.
  // Eight linear/bounded-sort sweeps are independent of node count and model depth.
  for (let sweep = 0; sweep < 8; sweep++) {
    const forward = sweep % 2 === 0;
    for (const group of forward ? groups : [...groups].reverse()) {
      const targets = new Map(
        group.ids.map((id) => {
          const adjacent = layoutValue(neighbors, id).filter(({ id: other }) =>
            forward
              ? layoutValue(bands, other) <= group.band
              : layoutValue(bands, other) >= group.band,
          );
          const weight = adjacent.reduce((sum, neighbor) => sum + neighbor.weight, 0);
          return [
            id,
            {
              value: weight
                ? adjacent.reduce(
                    (sum, neighbor) => sum + layoutValue(positions, neighbor.id) * neighbor.weight,
                    0,
                  ) / weight
                : layoutValue(positions, id),
              weight: Math.max(1, weight),
            },
          ] as const;
        }),
      );
      group.ids.sort(
        (a, b) =>
          layoutValue(targets, a).value - layoutValue(targets, b).value ||
          layoutValue(positions, a) - layoutValue(positions, b) ||
          compareLayoutIds(a, b),
      );
      const aligned = alignedPositions(group.ids.map((id) => layoutValue(targets, id)));
      group.ids.forEach((id, index) => {
        positions.set(id, layoutItem(aligned, index));
      });
    }
    const candidate = quality(ids, arcs, bands, positions);
    if (better(candidate, bestQuality)) {
      best = new Map(positions);
      bestQuality = candidate;
    }
  }
  const minimum = Math.min(...best.values());
  return new Map(ids.map((id) => [id, layoutValue(best, id) - minimum]));
}

/**
 * Independent components retain disjoint tracks across every band. Within a component,
 * bounded sweeps minimize crossings first, then needless bends and perpendicular span.
 * Only visible occurrence links affect ordering; no ancestry, ownership or dates are inferred.
 */
export function alignedTracks(
  nodeIds: readonly string[],
  bands: ReadonlyMap<string, number>,
  readingArcs: readonly ReadingArc[],
): Map<string, number> {
  const ids = [...nodeIds].sort(compareLayoutIds),
    known = new Set(ids);
  const arcs = readingArcs
    .filter((arc) => arc.source !== arc.target && known.has(arc.source) && known.has(arc.target))
    .sort(
      (a, b) =>
        compareLayoutIds(a.source, b.source) ||
        compareLayoutIds(a.target, b.target) ||
        weightOf(a) - weightOf(b),
    );
  const adjacency = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const arc of arcs) {
    layoutValue(adjacency, arc.source).add(arc.target);
    layoutValue(adjacency, arc.target).add(arc.source);
  }
  const componentOf = new Map<string, number>(),
    components: string[][] = [];
  for (const id of ids) {
    if (componentOf.has(id)) continue;
    const index = components.length,
      members: string[] = [],
      pending = [id];
    componentOf.set(id, index);
    while (pending.length) {
      const current = layoutItem(pending, pending.length - 1);
      pending.pop();
      members.push(current);
      for (const other of layoutValue(adjacency, current))
        if (!componentOf.has(other)) {
          componentOf.set(other, index);
          pending.push(other);
        }
    }
    components.push(members.sort(compareLayoutIds));
  }
  const componentArcs = components.map(() => [] as ReadingArc[]);
  for (const arc of arcs) layoutItem(componentArcs, layoutValue(componentOf, arc.source)).push(arc);
  const tracks = new Map<string, number>();
  let offset = 0;
  components.forEach((members, index) => {
    const result =
      members.length === 1
        ? new Map([[layoutItem(members, 0), 0]])
        : componentTracks(members, bands, layoutItem(componentArcs, index));
    for (const id of members) tracks.set(id, offset + layoutValue(result, id));
    offset += 1 + Math.max(...result.values());
  });
  return tracks;
}

export function alignedBandCells(
  context: TypedLayoutContext,
  band: (node: TypedLayoutNode) => number,
  axis: "right" | "down" = "right",
  arcs: readonly ReadingArc[] = context.edges,
): TypedLayoutCell[] {
  const ids = context.nodes.map((node) => node.id).sort(compareLayoutIds),
    bands = new Map(context.nodes.map((node) => [node.id, band(node)]));
  const tracks = alignedTracks(ids, bands, arcs);
  return ids.map((id) => ({
    id,
    column: axis === "right" ? layoutValue(bands, id) : layoutValue(tracks, id),
    row: axis === "right" ? layoutValue(tracks, id) : layoutValue(bands, id),
  }));
}

/** Use with alignOrderSlots so missing cards do not collapse a neighboring column's tracks. */
export function alignedMatrixCells(
  context: TypedLayoutContext,
  column: (node: TypedLayoutNode) => number,
  row: (node: TypedLayoutNode) => number,
  arcs: readonly ReadingArc[] = context.edges,
): TypedLayoutCell[] {
  const columns = new Map(context.nodes.map((node) => [node.id, column(node)])),
    rows = new Map(context.nodes.map((node) => [node.id, row(node)]));
  const byRow = new Map<number, string[]>(),
    rowArcs = new Map<number, ReadingArc[]>();
  for (const node of context.nodes) {
    const lane = layoutValue(rows, node.id),
      ids = byRow.get(lane) ?? [];
    ids.push(node.id);
    byRow.set(lane, ids);
  }
  for (const arc of arcs) {
    const lane = rows.get(arc.source);
    if (lane === undefined || rows.get(arc.target) !== lane) continue;
    const values = rowArcs.get(lane) ?? [];
    values.push(arc);
    rowArcs.set(lane, values);
  }
  const order = new Map<string, number>();
  for (const [lane, ids] of byRow)
    for (const [id, track] of alignedTracks(ids, columns, rowArcs.get(lane) ?? []))
      order.set(id, track);
  return [...context.nodes]
    .sort((a, b) => compareLayoutIds(a.id, b.id))
    .map((node) => ({
      id: node.id,
      column: layoutValue(columns, node.id),
      row: layoutValue(rows, node.id),
      order: layoutValue(order, node.id),
    }));
}
