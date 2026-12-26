import type { Bounds } from "../contracts.js";
import {
  automaticLayerSpan,
  type MeasuredLayerItem,
  packLayer,
} from "../layered-layout/compaction.js";
import type {
  TypedLayoutArrangement,
  TypedLayoutCell,
  TypedLayoutContext,
  TypedLayoutNode,
} from "./contracts.js";

export interface LayoutArc {
  source: string;
  target: string;
}
export const compareLayoutIds = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

/** Invariant check for a value indexed from the same visible-node set. */
export function layoutValue<T>(map: ReadonlyMap<string, T>, id: string): T {
  const value = map.get(id);
  if (value === undefined)
    throw new Error(`Typed layout has no indexed value for occurrence ${id}.`);
  return value;
}

/** Read an index whose existence follows from the graph algorithm's bounds. */
export function layoutItem<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Typed layout has no indexed item at position ${index}.`);
  return item;
}

/** Stable SCC condensation ranks. Cycles remain visible together instead of losing a root. */
export function graphRanks(
  nodeIds: readonly string[],
  arcs: readonly LayoutArc[],
): { ranks: Map<string, number>; cycles: string[][] } {
  const ids = [...new Set(nodeIds)].sort(compareLayoutIds),
    known = new Set(ids);
  const outgoing = new Map(ids.map((id) => [id, new Set<string>()]));
  const incoming = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const { source, target } of arcs)
    if (known.has(source) && known.has(target)) {
      outgoing.get(source)!.add(target);
      incoming.get(target)!.add(source);
    }
  const adjacency = new Map(ids.map((id) => [id, [...outgoing.get(id)!].sort(compareLayoutIds)]));
  const visited = new Set<string>(),
    finished: string[] = [];
  for (const id of ids) {
    if (visited.has(id)) continue;
    visited.add(id);
    const stack: { id: string; next: number }[] = [{ id, next: 0 }];
    while (stack.length) {
      const top = layoutItem(stack, stack.length - 1),
        neighbors = adjacency.get(top.id)!;
      if (top.next === neighbors.length) {
        finished.push(top.id);
        stack.pop();
        continue;
      }
      const next = layoutItem(neighbors, top.next++);
      if (!visited.has(next)) {
        visited.add(next);
        stack.push({ id: next, next: 0 });
      }
    }
  }
  const componentOf = new Map<string, number>(),
    components: string[][] = [];
  for (const id of finished.reverse()) {
    if (componentOf.has(id)) continue;
    const index = components.length,
      members: string[] = [],
      pending = [id];
    componentOf.set(id, index);
    while (pending.length) {
      const current = pending.pop()!;
      members.push(current);
      for (const predecessor of [...incoming.get(current)!].sort(compareLayoutIds))
        if (!componentOf.has(predecessor)) {
          componentOf.set(predecessor, index);
          pending.push(predecessor);
        }
    }
    components.push(members.sort(compareLayoutIds));
  }
  const children = components.map(() => new Set<number>()),
    indegree = components.map(() => 0),
    ranks = components.map(() => 0);
  for (const { source, target } of arcs) {
    const from = componentOf.get(source),
      to = componentOf.get(target);
    if (from === undefined || to === undefined || from === to || layoutItem(children, from).has(to))
      continue;
    layoutItem(children, from).add(to);
    indegree[to] = layoutItem(indegree, to) + 1;
  }
  const componentName = (index: number): string => layoutItem(layoutItem(components, index), 0);
  const queue = components
    .map((_, index) => index)
    .filter((index) => layoutItem(indegree, index) === 0)
    .sort((a, b) => compareLayoutIds(componentName(a), componentName(b)));
  for (const current of queue) {
    for (const child of [...layoutItem(children, current)].sort((a, b) =>
      compareLayoutIds(componentName(a), componentName(b)),
    )) {
      ranks[child] = Math.max(layoutItem(ranks, child), layoutItem(ranks, current) + 1);
      indegree[child] = layoutItem(indegree, child) - 1;
      if (indegree[child] === 0) queue.push(child);
    }
  }
  return {
    ranks: new Map(ids.map((id) => [id, layoutItem(ranks, componentOf.get(id)!)])),
    cycles: components
      .filter(
        (members) =>
          members.length > 1 || outgoing.get(layoutItem(members, 0))!.has(layoutItem(members, 0)),
      )
      .sort((a, b) => compareLayoutIds(layoutItem(a, 0), layoutItem(b, 0))),
  };
}

/** Four bounded barycentric sweeps reorder within fixed bands without changing semantic ranks. */
export function crossingOrder(
  ids: readonly string[],
  bands: ReadonlyMap<string, number>,
  arcs: readonly LayoutArc[],
): Map<string, number> {
  const groups = new Map<number, string[]>(),
    neighbors = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const id of [...ids].sort(compareLayoutIds)) {
    const band = bands.get(id) ?? 0,
      group = groups.get(band) ?? [];
    group.push(id);
    groups.set(band, group);
  }
  for (const { source, target } of arcs)
    if (neighbors.has(source) && neighbors.has(target) && source !== target) {
      neighbors.get(source)!.add(target);
      neighbors.get(target)!.add(source);
    }
  const keys = [...groups.keys()].sort((a, b) => a - b),
    positions = new Map<string, number>();
  const update = () => {
    for (const group of groups.values())
      group.forEach((id, index) => positions.set(id, index / Math.max(1, group.length - 1)));
  };
  update();
  for (let sweep = 0; sweep < 4; sweep++) {
    const forward = sweep % 2 === 0;
    for (const band of forward ? keys : [...keys].reverse()) {
      const score = new Map(
        groups.get(band)!.map((id) => {
          const adjacent = [...neighbors.get(id)!].filter((other) =>
            forward ? (bands.get(other) ?? 0) < band : (bands.get(other) ?? 0) > band,
          );
          return [
            id,
            adjacent.length
              ? adjacent.reduce((sum, other) => sum + positions.get(other)!, 0) / adjacent.length
              : positions.get(id)!,
          ];
        }),
      );
      const group = groups.get(band)!;
      group.sort((a, b) => score.get(a)! - score.get(b)! || compareLayoutIds(a, b));
      group.forEach((id, index) => positions.set(id, index / Math.max(1, group.length - 1)));
    }
  }
  return new Map(
    [...groups.values()].flatMap((group) => group.map((id, index) => [id, index] as const)),
  );
}

export function hierarchyCells(
  context: TypedLayoutContext,
  arcs: readonly LayoutArc[],
  axis: "right" | "down" = "down",
): TypedLayoutArrangement {
  const ids = context.nodes.map((node) => node.id).sort(compareLayoutIds),
    { ranks, cycles } = graphRanks(ids, arcs);
  const order = crossingOrder(ids, ranks, arcs);
  return {
    cells: ids.map((id) => ({
      id,
      column: axis === "right" ? ranks.get(id)! : order.get(id)!,
      row: axis === "right" ? order.get(id)! : ranks.get(id)!,
    })),
    ...(cycles.length
      ? {
          warnings: [
            `${cycles.length} cyclic relationship group(s) share a rank; the stored relationships are unchanged.`,
          ],
        }
      : {}),
  };
}

/** Categorical bands are presentation only; they never manufacture a dependency or sequence. */
export function bandCells(
  context: TypedLayoutContext,
  band: (node: TypedLayoutNode) => number,
  axis: "right" | "down" = "right",
  arcs: readonly LayoutArc[] = context.edges,
): TypedLayoutCell[] {
  const ids = context.nodes.map((node) => node.id).sort(compareLayoutIds),
    bands = new Map(context.nodes.map((node) => [node.id, band(node)]));
  const order = crossingOrder(ids, bands, arcs);
  return ids.map((id) => ({
    id,
    column: axis === "right" ? bands.get(id)! : order.get(id)!,
    row: axis === "right" ? order.get(id)! : bands.get(id)!,
  }));
}

/** Equal row/column cells are intentional: the common packer stacks occurrences by order. */
export function matrixCells(
  context: TypedLayoutContext,
  column: (node: TypedLayoutNode) => number,
  row: (node: TypedLayoutNode) => number,
  arcs: readonly LayoutArc[] = context.edges,
): TypedLayoutCell[] {
  const columns = new Map(context.nodes.map((node) => [node.id, column(node)]));
  const order = crossingOrder(
    context.nodes.map((node) => node.id),
    columns,
    arcs,
  );
  return [...context.nodes]
    .sort((a, b) => compareLayoutIds(a.id, b.id))
    .map((node) => ({
      id: node.id,
      column: columns.get(node.id)!,
      row: row(node),
      order: order.get(node.id)!,
    }));
}

export function uniqueNeighbors(
  context: TypedLayoutContext,
  id: string,
  allowed: (node: TypedLayoutNode) => boolean,
  accepts: (edge: TypedLayoutContext["edges"][number]) => boolean,
): TypedLayoutNode[] {
  const nodes = new Map(context.nodes.map((node) => [node.id, node])),
    found = new Map<string, TypedLayoutNode>();
  for (const edge of context.edges) {
    if (!accepts(edge)) continue;
    const other =
      edge.source === id
        ? nodes.get(edge.target)
        : edge.target === id
          ? nodes.get(edge.source)
          : undefined;
    if (other && allowed(other)) found.set(other.id, other);
  }
  return [...found.values()].sort((a, b) => compareLayoutIds(a.id, b.id));
}

/** Only a descriptor-declared rank/band axis may be folded. Matrix coordinates never enter here. */
export function typedLayerGroups(
  cells: readonly TypedLayoutCell[],
  axis: "row" | "column",
): TypedLayoutCell[][] {
  const groups = new Map<number, TypedLayoutCell[]>(),
    cross = axis === "row" ? "column" : "row";
  for (const cell of cells) {
    const group = groups.get(cell[axis]) ?? [];
    group.push(cell);
    groups.set(cell[axis], group);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([, group]) =>
      group.sort(
        (a, b) =>
          a[cross] - b[cross] || (a.order ?? 0) - (b.order ?? 0) || compareLayoutIds(a.id, b.id),
      ),
    );
}

const measuredLayer = (
  cells: readonly TypedLayoutCell[],
  envelopes: ReadonlyMap<string, Bounds>,
  axis: "row" | "column",
): MeasuredLayerItem[] =>
  cells.map((cell) => {
    const bounds = layoutValue(envelopes, cell.id);
    return {
      id: cell.id,
      primarySize: axis === "row" ? bounds.height : bounds.width,
      crossSize: axis === "row" ? bounds.width : bounds.height,
    };
  });

/** The automatic target depends on measured members of the largest layer, not inferred relationships. */
export function typedLayerTarget(
  cells: readonly TypedLayoutCell[],
  envelopes: ReadonlyMap<string, Bounds>,
  axis: "row" | "column",
  spacing: number,
): number {
  return Math.max(
    640,
    ...typedLayerGroups(cells, axis).map((group) =>
      automaticLayerSpan(measuredLayer(group, envelopes, axis), spacing * 2),
    ),
  );
}

/** Stable contiguous shelves expand one rank at a time; later ranks never interleave with it. */
export function packTypedLayers(
  cells: readonly TypedLayoutCell[],
  envelopes: ReadonlyMap<string, Bounds>,
  axis: "row" | "column",
  spacing: number,
  target: number,
  check: () => void = () => {},
): { positions: Map<string, Bounds>; wrappedLayers: number } {
  const layers = typedLayerGroups(cells, axis).map((group) => {
    check();
    return packLayer(measuredLayer(group, envelopes, axis), {
      spacing: spacing * 2,
      maxSpan: target,
      check,
    });
  });
  const width = Math.max(0, ...layers.map((layer) => layer.crossSpan)),
    positions = new Map<string, Bounds>();
  let primary = 0;
  for (const layer of layers) {
    check();
    const cross = (width - layer.crossSpan) / 2;
    for (const item of layer.items) {
      check();
      const original = layoutValue(envelopes, item.id);
      positions.set(item.id, {
        x: axis === "row" ? cross + item.cross : primary + item.primary,
        y: axis === "row" ? primary + item.primary : cross + item.cross,
        width: original.width,
        height: original.height,
      });
    }
    primary += layer.primarySpan + spacing * 2;
  }
  return { positions, wrappedLayers: layers.filter((layer) => layer.bands > 1).length };
}

/** Re-measure the actual final placement, including protected/pinned occurrences. */
export function measureTypedLayerSpan(
  cells: readonly TypedLayoutCell[],
  envelopes: ReadonlyMap<string, Bounds>,
  axis: "row" | "column",
  target: number,
): {
  target: number;
  maximum: number;
  overflow: number;
} {
  let maximum = 0;
  for (const group of typedLayerGroups(cells, axis)) {
    const intervals = group.map((cell) => {
      const bounds = layoutValue(envelopes, cell.id);
      return axis === "row"
        ? ([bounds.x, bounds.x + bounds.width] as const)
        : ([bounds.y, bounds.y + bounds.height] as const);
    });
    maximum = Math.max(
      maximum,
      Math.max(...intervals.map((value) => value[1])) -
        Math.min(...intervals.map((value) => value[0])),
    );
  }
  return { target, maximum, overflow: Math.max(0, maximum - target) };
}
