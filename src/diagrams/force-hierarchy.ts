import type { ForceLayoutGraph, ForceLayoutOptions } from "./force-layout.js";

export interface ForceHierarchyDiagnostics {
  rankCount: number;
  cyclicNodes: number;
  componentCount: number;
}
export interface ForceHierarchyPair {
  source: number;
  target: number;
  distance: number;
}
export interface ForceHierarchyPlan {
  /** Body centers, in the same order as the input nodes. */
  x: Float64Array;
  y: Float64Array;
  offsetX: Float64Array;
  offsetY: Float64Array;
  ranks: Int32Array;
  rankPairs: ForceHierarchyPair[];
  orderPairs: ForceHierarchyPair[];
  horizontal: boolean;
  sign: 1 | -1;
  diagnostics: ForceHierarchyDiagnostics;
}

interface Vertex {
  id: string;
  node: number;
  rank: number;
  group: number;
  primary: number;
  cross: number;
  primarySize: number;
  crossSize: number;
  pinned: boolean;
  incoming: number[];
  outgoing: number[];
}
interface Group {
  members: number[];
  layers: number[][];
  primarySpan: number;
  crossSpan: number;
  primary: number;
  cross: number;
  pinned: boolean;
}
const finite = (value: number | undefined, fallback = 0) =>
  Number.isFinite(value) ? value! : fallback;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Stable directed targets for the live simulation. Directed cycles are condensed
 * before ranking; bounded virtual tracks and alternating sweeps reduce avoidable
 * crossings. This plans positions, not a guarantee about arbitrary drawn routes.
 */
export function forceHierarchyPlan(
  graph: ForceLayoutGraph,
  options: ForceLayoutOptions,
): ForceHierarchyPlan {
  const count = graph.nodes.length,
    indexes = new Map(graph.nodes.map((node, index) => [node.id, index]));
  const horizontal = options.direction === "left" || options.direction === "right";
  const sign = options.direction === "left" || options.direction === "up" ? -1 : 1;
  const outgoing = Array.from({ length: count }, () => new Set<number>()),
    incoming = Array.from({ length: count }, () => new Set<number>());
  const selfLoops = new Set<number>();
  for (const edge of graph.edges) {
    const reverse = options.relationDirection === "reverse";
    const source = indexes.get(reverse ? edge.targetId : edge.sourceId),
      target = indexes.get(reverse ? edge.sourceId : edge.targetId);
    if (source === undefined || target === undefined) continue;
    if (source === target) {
      selfLoops.add(source);
      continue;
    }
    outgoing[source].add(target);
    incoming[target].add(source);
  }
  const byId = (a: number, b: number) => compare(graph.nodes[a].id, graph.nodes[b].id);
  const ordered = Array.from({ length: count }, (_, index) => index).sort(byId);
  const children = outgoing.map((values) => [...values].sort(byId)),
    parents = incoming.map((values) => [...values].sort(byId));
  // Iterative Kosaraju traversal avoids a call-stack limit on long workflows.
  const visited = new Uint8Array(count),
    finished: number[] = [];
  for (const start of ordered) {
    if (visited[start]) continue;
    const stack = [start];
    while (stack.length) {
      const node = stack.pop()!;
      if (node < 0) {
        finished.push(~node);
        continue;
      }
      if (visited[node]) continue;
      visited[node] = 1;
      stack.push(~node);
      for (let index = children[node].length - 1; index >= 0; index--)
        if (!visited[children[node][index]]) stack.push(children[node][index]);
    }
  }
  const componentOf = new Int32Array(count).fill(-1),
    components: number[][] = [];
  for (let index = finished.length - 1; index >= 0; index--) {
    const start = finished[index];
    if (componentOf[start] !== -1) continue;
    const members: number[] = [],
      stack = [start];
    componentOf[start] = components.length;
    while (stack.length) {
      const node = stack.pop()!;
      members.push(node);
      for (const parent of parents[node])
        if (componentOf[parent] === -1) {
          componentOf[parent] = components.length;
          stack.push(parent);
        }
    }
    components.push(members.sort(byId));
  }
  const successors = components.map(() => new Set<number>()),
    indegree = new Int32Array(components.length),
    componentRanks = new Int32Array(components.length);
  for (let source = 0; source < count; source++)
    for (const target of children[source]) {
      const from = componentOf[source],
        to = componentOf[target];
      if (from !== to && !successors[from].has(to)) {
        successors[from].add(to);
        indegree[to]++;
      }
    }
  const queue = components.flatMap((_, index) => (indegree[index] ? [] : [index]));
  for (let cursor = 0; cursor < queue.length; cursor++)
    for (const target of successors[queue[cursor]]) {
      componentRanks[target] = Math.max(componentRanks[target], componentRanks[queue[cursor]] + 1);
      if (--indegree[target] === 0) queue.push(target);
    }
  const ranks = Int32Array.from(componentOf, (component) => componentRanks[component]);
  const groupOf = new Int32Array(count).fill(-1),
    groups: Group[] = [];
  for (const start of ordered) {
    if (groupOf[start] !== -1) continue;
    const members: number[] = [],
      stack = [start];
    groupOf[start] = groups.length;
    while (stack.length) {
      const node = stack.pop()!;
      members.push(node);
      for (const next of [...children[node], ...parents[node]])
        if (groupOf[next] === -1) {
          groupOf[next] = groups.length;
          stack.push(next);
        }
    }
    groups.push({
      members: members.sort(byId),
      layers: [],
      primarySpan: 0,
      crossSpan: 0,
      primary: 0,
      cross: 0,
      pinned: members.some((index) => !!graph.nodes[index].pinned),
    });
  }
  const offsetX = new Float64Array(count),
    offsetY = new Float64Array(count);
  const vertices: Vertex[] = graph.nodes.map((node, index) => {
    const width = Math.max(1, finite(node.width, 160)),
      height = Math.max(1, finite(node.height, 72));
    const left = Math.max(0, finite(node.padding?.left)),
      right = Math.max(0, finite(node.padding?.right));
    const top = Math.max(0, finite(node.padding?.top)),
      bottom = Math.max(0, finite(node.padding?.bottom));
    offsetX[index] = (right - left) / 2;
    offsetY[index] = (bottom - top) / 2;
    const x = finite(node.x) + width / 2 + offsetX[index],
      y = finite(node.y) + height / 2 + offsetY[index];
    return {
      id: node.id,
      node: index,
      rank: ranks[index],
      group: groupOf[index],
      primary: sign * (horizontal ? x : y),
      cross: horizontal ? y : x,
      primarySize: horizontal ? width + left + right : height + top + bottom,
      crossSize: horizontal ? height + top + bottom : width + left + right,
      pinned: !!node.pinned,
      incoming: [],
      outgoing: [],
    };
  });
  const gap = Math.max(options.minimumNodeDistance, options.collisionPadding * 2),
    componentGap = Math.max(gap * 2, options.linkDistance / 2);
  const connect = (source: number, target: number) => {
    vertices[source].outgoing.push(target);
    vertices[target].incoming.push(source);
  };
  // Do not let many skip-rank links turn a small model into millions of objects.
  let dummyBudget = Math.min(24_000, Math.max(4_000, count * 4 + graph.edges.length * 2));
  for (const source of ordered)
    for (const target of children[source]) {
      if (ranks[source] === ranks[target]) continue;
      const span = ranks[target] - ranks[source];
      let previous = source;
      if (span > 1 && span - 1 <= dummyBudget) {
        dummyBudget -= span - 1;
        for (let step = 1; step < span; step++) {
          const index = vertices.length;
          vertices.push({
            id: `\0${vertices[source].id}\0${vertices[target].id}\0${step}`,
            node: -1,
            rank: ranks[source] + step,
            group: groupOf[source],
            primary: 0,
            cross:
              vertices[source].cross +
              ((vertices[target].cross - vertices[source].cross) * step) / span,
            primarySize: 0,
            crossSize: Math.max(12, options.collisionPadding),
            pinned: false,
            incoming: [],
            outgoing: [],
          });
          connect(previous, index);
          previous = index;
        }
      }
      connect(previous, target);
    }
  vertices.forEach((vertex, index) => {
    (groups[vertex.group].layers[vertex.rank] ??= []).push(index);
  });
  const positions = new Float64Array(vertices.length),
    order = new Int32Array(vertices.length);
  const remember = (layer: number[]) =>
    layer.forEach((index, position) => {
      order[index] = position;
      positions[index] = (position + 0.5) / layer.length;
    });
  for (const group of groups)
    for (const layer of group.layers) {
      layer.sort(
        (a, b) => vertices[a].cross - vertices[b].cross || compare(vertices[a].id, vertices[b].id),
      );
      remember(layer);
    }
  const crossingCount = () => {
    let crossings = 0;
    for (const group of groups)
      for (let rank = 0; rank + 1 < group.layers.length; rank++) {
        const next = group.layers[rank + 1],
          tree = new Int32Array(next.length + 1);
        let previous = 0;
        for (const source of group.layers[rank]) {
          const targets = vertices[source].outgoing.filter(
            (target) => vertices[target].rank === rank + 1,
          );
          for (const target of targets) {
            let prefix = 0;
            for (let index = order[target] + 1; index > 0; index -= index & -index)
              prefix += tree[index];
            crossings += previous - prefix;
          }
          for (const target of targets) {
            for (let index = order[target] + 1; index < tree.length; index += index & -index)
              tree[index]++;
            previous++;
          }
        }
      }
    return crossings;
  };
  const snapshot = () => groups.map((group) => group.layers.map((layer) => [...layer]));
  let best = snapshot(),
    bestCrossings = crossingCount();
  let swapBudget = Math.min(200_000, count * 20 + graph.edges.length * 40);
  const transpose = (layer: number[]) => {
    for (let position = 0; position + 1 < layer.length && swapBudget > 0; position++) {
      const left = layer[position],
        right = layer[position + 1];
      if (vertices[left].pinned || vertices[right].pinned) continue;
      let difference = 0;
      for (const side of ["incoming", "outgoing"] as const)
        for (const a of vertices[left][side])
          for (const b of vertices[right][side]) {
            // Count every comparison, including different-rank neighbors on long
            // links after the virtual-track budget is exhausted. An incomplete
            // comparison cannot justify a swap, and must end all nested loops.
            if (swapBudget-- <= 0) return;
            if (vertices[a].rank !== vertices[b].rank || a === b) continue;
            difference += Math.sign(order[b] - order[a]);
          }
      if (difference < 0) {
        [layer[position], layer[position + 1]] = [right, left];
        remember(layer);
      }
    }
  };
  for (let pass = 0; pass < 8 && vertices.length; pass++) {
    const forward = pass % 2 === 0;
    for (const group of groups) {
      for (let step = 0; step < group.layers.length; step++) {
        const layer = group.layers[forward ? step : group.layers.length - 1 - step];
        const scores = new Map<number, number>();
        for (const index of layer) {
          const adjacent = vertices[index][forward ? "incoming" : "outgoing"];
          scores.set(
            index,
            adjacent.length
              ? adjacent.reduce((sum, neighbor) => sum + positions[neighbor], 0) / adjacent.length
              : positions[index],
          );
        }
        // Pinned vertices retain their relative slot; free runs can reorder around them.
        let start = 0;
        for (let end = 0; end <= layer.length; end++)
          if (end === layer.length || vertices[layer[end]].pinned) {
            const sorted = layer
              .slice(start, end)
              .sort(
                (a, b) =>
                  scores.get(a)! - scores.get(b)! ||
                  order[a] - order[b] ||
                  compare(vertices[a].id, vertices[b].id),
              );
            layer.splice(start, sorted.length, ...sorted);
            start = end + 1;
          }
        remember(layer);
        transpose(layer);
      }
    }
    const crossings = crossingCount();
    if (crossings < bestCrossings) {
      best = snapshot();
      bestCrossings = crossings;
    }
  }
  groups.forEach((group, index) => {
    group.layers = best[index];
    group.layers.forEach(remember);
  });
  const targetPrimary = new Float64Array(vertices.length),
    targetCross = new Float64Array(vertices.length);
  for (const group of groups) {
    let previousSize = 0,
      primary = 0;
    for (const [rank, layer] of group.layers.entries()) {
      const primarySize = layer.reduce(
        (max, index) => Math.max(max, vertices[index].primarySize),
        0,
      );
      if (rank) primary += Math.max(options.linkDistance, previousSize / 2 + primarySize / 2 + gap);
      else primary = primarySize / 2;
      const crossSpan = layer.reduce(
        (sum, index) => sum + vertices[index].crossSize,
        gap * Math.max(0, layer.length - 1),
      );
      group.crossSpan = Math.max(group.crossSpan, crossSpan);
      let cross = -crossSpan / 2;
      for (const index of layer) {
        targetPrimary[index] = primary;
        targetCross[index] = cross + vertices[index].crossSize / 2;
        cross += vertices[index].crossSize + gap;
      }
      previousSize = primarySize;
      group.primarySpan = primary + primarySize / 2;
    }
  }
  const primaryCenter = sign * (horizontal ? options.centerX : options.centerY),
    crossCenter = horizontal ? options.centerY : options.centerX;
  const pinnedGroups = groups.filter((group) => group.pinned);
  for (const group of pinnedGroups) {
    const fixed = group.members.filter((index) => vertices[index].pinned);
    group.primary =
      fixed.reduce((sum, index) => sum + vertices[index].primary - targetPrimary[index], 0) /
      fixed.length;
    group.cross =
      fixed.reduce((sum, index) => sum + vertices[index].cross - targetCross[index], 0) /
      fixed.length;
  }
  const freeGroups = groups.filter((group) => !group.pinned);
  if (!pinnedGroups.length) {
    const columns =
      freeGroups.length <= 4 ? freeGroups.length : Math.ceil(Math.sqrt(freeGroups.length));
    const columnSizes = Array<number>(columns).fill(0),
      rowSizes: number[] = [];
    freeGroups.forEach((group, index) => {
      columnSizes[index % columns] = Math.max(columnSizes[index % columns], group.crossSpan);
      rowSizes[Math.floor(index / columns)] = Math.max(
        rowSizes[Math.floor(index / columns)] ?? 0,
        group.primarySpan,
      );
    });
    const totalCross = columnSizes.reduce(
      (sum, size) => sum + size,
      componentGap * Math.max(0, columns - 1),
    );
    const totalPrimary = rowSizes.reduce(
      (sum, size) => sum + size,
      componentGap * Math.max(0, rowSizes.length - 1),
    );
    const offsets = (sizes: number[], start: number) => {
      let cursor = start;
      return sizes.map((size) => {
        const value = cursor;
        cursor += size + componentGap;
        return value;
      });
    };
    const crossOffsets = offsets(columnSizes, crossCenter - totalCross / 2),
      primaryOffsets = offsets(rowSizes, primaryCenter - totalPrimary / 2);
    freeGroups.forEach((group, index) => {
      group.cross = crossOffsets[index % columns] + columnSizes[index % columns] / 2;
      group.primary =
        primaryOffsets[Math.floor(index / columns)] +
        (rowSizes[Math.floor(index / columns)] - group.primarySpan) / 2;
    });
  } else {
    const reserved = pinnedGroups
      .map((group) => ({
        start: group.cross - group.crossSpan / 2 - componentGap,
        end: group.cross + group.crossSpan / 2 + componentGap,
      }))
      .sort((a, b) => a.start - b.start);
    const total = freeGroups.reduce((sum, group) => sum + group.crossSpan + componentGap, 0);
    let cursor = crossCenter - total / 2;
    for (const group of freeGroups) {
      for (const interval of reserved)
        if (cursor < interval.end && cursor + group.crossSpan > interval.start)
          cursor = interval.end;
      group.cross = cursor + group.crossSpan / 2;
      group.primary = primaryCenter - group.primarySpan / 2;
      cursor += group.crossSpan + componentGap;
    }
  }
  for (const group of groups)
    for (const layer of group.layers) {
      for (const index of layer) {
        targetPrimary[index] += group.primary;
        targetCross[index] += group.cross;
        if (vertices[index].pinned) {
          targetPrimary[index] = vertices[index].primary;
          targetCross[index] = vertices[index].cross;
        }
      }
      // Keep free footprints clear of fixed positions in this rank, in either direction.
      for (let pass = 0; pass < 2; pass++) {
        for (let position = 1; position < layer.length; position++) {
          const previous = layer[position - 1],
            index = layer[position];
          if (!vertices[index].pinned)
            targetCross[index] = Math.max(
              targetCross[index],
              targetCross[previous] +
                (vertices[previous].crossSize + vertices[index].crossSize) / 2 +
                gap,
            );
        }
        for (let position = layer.length - 2; position >= 0; position--) {
          const next = layer[position + 1],
            index = layer[position];
          if (!vertices[index].pinned)
            targetCross[index] = Math.min(
              targetCross[index],
              targetCross[next] - (vertices[next].crossSize + vertices[index].crossSize) / 2 - gap,
            );
        }
      }
    }
  const x = new Float64Array(count),
    y = new Float64Array(count),
    rankPairs: ForceHierarchyPair[] = [],
    orderPairs: ForceHierarchyPair[] = [];
  for (let index = 0; index < count; index++) {
    x[index] = (horizontal ? sign * targetPrimary[index] : targetCross[index]) - offsetX[index];
    y[index] = (horizontal ? targetCross[index] : sign * targetPrimary[index]) - offsetY[index];
    for (const target of children[index])
      if (ranks[target] > ranks[index])
        rankPairs.push({
          source: index,
          target,
          distance: Math.max(
            (vertices[index].primarySize + vertices[target].primarySize) / 2 +
              Math.max(options.minimumNodeDistance, options.collisionPadding),
            (targetPrimary[target] - targetPrimary[index]) * 0.9,
          ),
        });
  }
  for (const group of groups)
    for (const layer of group.layers) {
      const real = layer.filter((index) => vertices[index].node !== -1);
      for (let position = 1; position < real.length; position++) {
        const source = real[position - 1],
          target = real[position];
        orderPairs.push({
          source,
          target,
          distance: Math.max(
            (vertices[source].crossSize + vertices[target].crossSize) / 2 +
              Math.max(options.minimumNodeDistance, options.collisionPadding),
            (targetCross[target] - targetCross[source]) * 0.9,
          ),
        });
      }
    }
  return {
    x,
    y,
    offsetX,
    offsetY,
    ranks,
    rankPairs,
    orderPairs,
    horizontal,
    sign,
    diagnostics: {
      rankCount: count ? ranks.reduce((max, rank) => Math.max(max, rank), 0) + 1 : 0,
      cyclicNodes: components.reduce(
        (sum, members) =>
          sum + (members.length > 1 ? members.length : selfLoops.has(members[0]) ? 1 : 0),
        0,
      ),
      componentCount: groups.length,
    },
  };
}
