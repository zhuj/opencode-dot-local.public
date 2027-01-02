import { resolveConnectionPreferences } from "./connection-preferences.js";
import {
  type Bounds,
  type ConnectionLayoutPreferences,
  type DiagramDisplayOptions,
  EDGE_LENGTH_PRIORITIES,
  LAYOUT_DIRECTIONS,
  type LayerLayoutPreferences,
  type LayoutDirection,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
  type ModelDocument,
  type NodeOccurrence,
  type Operation,
  type Point,
  type Profile,
  type ViewProjection,
} from "./contracts.js";
import {
  edgeLabelLayoutInput,
  edgeLabelLayoutOptions,
  finishEdgeLabelLayout,
} from "./edge-label-layout.js";
import {
  compactGeometryOperations,
  MAX_GEOMETRY_EDGES,
  MAX_GEOMETRY_NODES,
} from "./geometry-operations.js";
import {
  isFlexibleHierarchyEdge,
  orientFlexibleHierarchyEdges,
} from "./hierarchy-flexible-edges.js";
import { automaticLayerSpan, type MeasuredLayerItem } from "./layered-layout/compaction.js";
import {
  LayeredLayoutBudget,
  LayeredLayoutDeadline,
  type LayeredLayoutRuntime,
  layeredLayoutAtDeadline,
} from "./layered-layout/execution.js";
import { type EdgeLengthSummary, summarizeEdgeLengths } from "./layered-layout/metrics.js";
import { arrangeRankGrid, type RankItem, type RankPoint } from "./layered-layout/rank-grid.js";
import { horizontalLayout, layoutPrimary, orientLayoutPosition } from "./layout-direction.js";
import { nodeDistanceWarning } from "./layout-distances.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "./model-limits.js";
import { nodePortLayoutBounds } from "./port-geometry.js";
import { portsForView } from "./port-placement.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";
import { inflate } from "./schematic-geometry.js";

interface PositionLayoutOptions extends ConnectionLayoutPreferences {
  direction: LayoutDirection;
  /** Occurrence IDs used as presentation roots; semantic relationships never change. */
  rootIds?: string[];
  spacing: number;
  nodeIds?: string[];
  /** Preserve saved pins only when explicitly requested. */
  respectPins?: boolean;
  /** Preserve authored bends and their endpoints only when explicitly requested. */
  preserveManualRoutes?: boolean;
  /** Clear bends and shape overrides on scoped incident edges, restoring automatic View default geometry. */
  resetRoutes?: boolean;
  /** Global editor presentation used only for this calculation; never saved in the view. */
  display?: DiagramDisplayOptions;
}

export interface BasicLayoutOptions extends PositionLayoutOptions {
  algorithm: "layered" | "radial" | "grid" | "circle";
}

export interface EnhancedLayeredLayoutOptions
  extends PositionLayoutOptions,
    LayerLayoutPreferences {
  algorithm: "layered-enhanced";
}

export type LayoutOptions = BasicLayoutOptions | EnhancedLayeredLayoutOptions;

export interface LayoutPlan {
  operations: Operation[];
  nodeCount: number;
  edgeCount: number;
  warnings: string[];
  layeredRefinement?: {
    iterations: number;
    improvements: number;
    stopReason: "converged" | "budget";
    maxLayerSpan: number;
    wrappedLayers: number;
    edgeLengthBasis: "adjacent-layer-center-estimate";
    edgeLengths: EdgeLengthSummary;
  };
}

const coordinateLimit = 1_000_000;
export const MIN_LAYOUT_SPACING = 1;
export const MAX_LAYOUT_SPACING = 400;

const compareId = (a: { id: string }, b: { id: string }): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

const layoutResetEdges = (view: ViewProjection, scope?: ReadonlySet<string>) =>
  Object.values(view.edges)
    .filter(
      (edge) =>
        (!scope || scope.has(edge.sourceOccurrenceId) || scope.has(edge.targetOccurrenceId)) &&
        (edge.routing !== undefined ||
          !!edge.routingPoints?.length ||
          edge.routeMode !== "auto" ||
          !!edge.labelPlacement),
    )
    .sort(compareId);

function grid(nodes: readonly NodeOccurrence[], spacing: number): Point[] {
  const columns = Math.ceil(Math.sqrt(nodes.length));
  const columnWidths = Array<number>(columns).fill(0);
  const rowHeights = Array<number>(Math.ceil(nodes.length / columns)).fill(0);
  nodes.forEach((node, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    columnWidths[column] = Math.max(columnWidths[column], node.width);
    rowHeights[row] = Math.max(rowHeights[row], node.height);
  });
  const offsets = (sizes: number[]) => {
    let position = 0;
    return sizes.map((size) => {
      const start = position;
      position += size + spacing;
      return start;
    });
  };
  const x = offsets(columnWidths);
  const y = offsets(rowHeights);
  return nodes.map((_, index) => ({ x: x[index % columns], y: y[Math.floor(index / columns)] }));
}

function circle(nodes: readonly NodeOccurrence[], spacing: number): Point[] {
  const diameter = nodes.reduce(
    (largest, node) => Math.max(largest, Math.hypot(node.width, node.height)),
    0,
  );
  // Adjacent centers must clear even the largest pair of circumscribed boxes.
  const radius = (diameter + spacing) / (2 * Math.sin(Math.PI / nodes.length));
  return nodes.map((node, index) => {
    const angle = (2 * Math.PI * index) / nodes.length - Math.PI / 2;
    return {
      x: radius * Math.cos(angle) - node.width / 2,
      y: radius * Math.sin(angle) - node.height / 2,
    };
  });
}

interface Graph {
  outgoing: Set<number>[];
  incoming: Set<number>[];
  neighbors: Set<number>[];
}
interface HierarchyGraph extends Graph {
  flexible: [number, number][];
  reverse: boolean;
}

function graph(
  root: ModelDocument,
  profile: Profile,
  view: ViewProjection,
  nodes: readonly NodeOccurrence[],
  reverse: boolean,
): HierarchyGraph {
  const indexes = new Map(nodes.map((node, index) => [node.id, index]));
  const types = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const outgoing = nodes.map(() => new Set<number>());
  const incoming = nodes.map(() => new Set<number>());
  const neighbors = nodes.map(() => new Set<number>());
  const flexible: [number, number][] = [];
  const flexibleEndpoints = new Set<number>();
  for (const edge of Object.values(view.edges)) {
    const from = indexes.get(edge.sourceOccurrenceId);
    const to = indexes.get(edge.targetOccurrenceId);
    if (from === undefined || to === undefined || from === to) continue;
    neighbors[from].add(to);
    neighbors[to].add(from);
    const relationship = root.relationships[edge.relationshipId];
    if (!relationship) continue;
    const type = types.get(relationship.type);
    if (type?.universalKind === "is-the-same") continue;
    if (type && isFlexibleHierarchyEdge(type, relationship.properties)) {
      flexible.push([from, to]);
      flexibleEndpoints.add(from);
      flexibleEndpoints.add(to);
      continue;
    }
    const source = reverse ? to : from;
    const target = reverse ? from : to;
    outgoing[source].add(target);
    incoming[target].add(source);
  }
  // Keep the classic sweep independent of the insertion order of flexible occurrences.
  for (const index of flexibleEndpoints)
    neighbors[index] = new Set([...neighbors[index]].sort((a, b) => a - b));
  return { outgoing, incoming, neighbors, flexible, reverse };
}

interface Components extends Graph {
  componentOf: number[];
  members: number[][];
  ranks: number[];
}

/** Iterative SCC condensation handles long chains and whole-component cycles. */
function components({ outgoing, incoming, neighbors }: Graph): Components {
  const visited = new Set<number>();
  const finished: number[] = [];
  for (let start = 0; start < outgoing.length; start++) {
    if (visited.has(start)) continue;
    const stack = [start];
    while (stack.length) {
      const node = stack.pop()!;
      // Negative entries mark the point when every reachable child has finished.
      if (node < 0) {
        finished.push(~node);
        continue;
      }
      if (visited.has(node)) continue;
      visited.add(node);
      stack.push(~node);
      for (const child of outgoing[node]) if (!visited.has(child)) stack.push(child);
    }
  }
  const assigned = outgoing.map(() => -1);
  const discovered: number[][] = [];
  for (let index = finished.length - 1; index >= 0; index--) {
    const start = finished[index];
    if (assigned[start] !== -1) continue;
    const stack = [start];
    const members: number[] = [];
    assigned[start] = discovered.length;
    while (stack.length) {
      const current = stack.pop()!;
      members.push(current);
      for (const parent of incoming[current]) {
        if (assigned[parent] !== -1) continue;
        assigned[parent] = discovered.length;
        stack.push(parent);
      }
    }
    discovered.push(members.sort((a, b) => a - b));
  }
  // Stable component IDs make layout independent of edge-file insertion order.
  const members = discovered.sort((a, b) => a[0] - b[0]);
  const componentOf = outgoing.map(() => -1);
  members.forEach((group, id) =>
    group.forEach((index) => {
      componentOf[index] = id;
    }),
  );
  const componentEdges = members.map(() => new Set<number>());
  const componentIncoming = members.map(() => new Set<number>());
  const componentNeighbors = members.map(() => new Set<number>());
  outgoing.forEach((targets, from) => {
    const source = componentOf[from];
    for (const to of targets) {
      const target = componentOf[to];
      if (source === target || componentEdges[source].has(target)) continue;
      componentEdges[source].add(target);
      componentIncoming[target].add(source);
    }
  });
  neighbors.forEach((targets, from) => {
    const source = componentOf[from];
    for (const to of targets) {
      const target = componentOf[to];
      if (source !== target) componentNeighbors[source].add(target);
    }
  });
  return {
    componentOf,
    members,
    outgoing: componentEdges,
    incoming: componentIncoming,
    neighbors: componentNeighbors,
    ranks: dagRanks(componentEdges, componentIncoming),
  };
}

function dagRanks(outgoing: Set<number>[], incoming: Set<number>[]): number[] {
  const indegree = incoming.map((sources) => sources.size);
  const rank = indegree.map(() => 0);
  const queue = indegree.flatMap((count, index) => (count ? [] : [index]));
  for (let index = 0; index < queue.length; index++) {
    const source = queue[index];
    for (const target of outgoing[source]) {
      rank[target] = Math.max(rank[target], rank[source] + 1);
      if (--indegree[target] === 0) queue.push(target);
    }
  }
  return rank;
}

function connectedGroups(neighbors: Set<number>[]): number[][] {
  const groups: number[][] = [];
  const visited = new Set<number>();
  for (let start = 0; start < neighbors.length; start++) {
    if (visited.has(start)) continue;
    const stack = [start];
    const group: number[] = [];
    visited.add(start);
    while (stack.length) {
      const index = stack.pop()!;
      group.push(index);
      for (const next of neighbors[index]) {
        if (visited.has(next)) continue;
        visited.add(next);
        stack.push(next);
      }
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}

interface Hierarchy {
  graph: Graph;
  components: Components;
  ranks: number[];
  roots: Set<number>;
  terminals: Set<number>;
  rooted: Set<number>;
}

function hierarchy(
  connection: HierarchyGraph,
  nodes: readonly NodeOccurrence[],
  rootIds: readonly string[] | undefined,
  radial: boolean,
): Hierarchy {
  const condensed = components(connection);
  const selected = new Set(rootIds);
  const explicit = new Set(
    nodes.flatMap((node, index) => (selected.has(node.id) ? [condensed.componentOf[index]] : [])),
  );
  if (connection.flexible.length) {
    // Orient only after directed SCCs and precedence are known. Flexible arcs
    // can shape ranks but cannot merge true directed components.
    const ids = condensed.members.map((group) => nodes[group[0]].id);
    const indexes = new Map(ids.map((id, index) => [id, index]));
    const edges = connection.flexible.flatMap(([from, to]) => {
      const source = condensed.componentOf[from],
        target = condensed.componentOf[to];
      return source === target ? [] : [{ source: ids[source], target: ids[target] }];
    });
    const arcs = orientFlexibleHierarchyEdges({
      components: ids.map((id, index) => ({ id, hardRank: condensed.ranks[index] })),
      edges,
      preferredRoots: [...explicit].map((index) => ids[index]),
      reverse: connection.reverse,
    });
    for (const arc of arcs) {
      const source = indexes.get(arc.source),
        target = indexes.get(arc.target);
      if (source === undefined || target === undefined) continue;
      condensed.outgoing[source].add(target);
      condensed.incoming[target].add(source);
    }
    if (arcs.length) condensed.ranks = dagRanks(condensed.outgoing, condensed.incoming);
  }
  const ranks = [...condensed.ranks];
  const rooted = new Set<number>();
  for (const group of connectedGroups(condensed.neighbors)) {
    const chosen = group.filter((id) => explicit.has(id));
    // A group with only neutral links still gets a useful radial center.
    if (
      !chosen.length &&
      radial &&
      group.length > 1 &&
      group.every((id) => !condensed.outgoing[id].size)
    )
      chosen.push(group[0]);
    if (!chosen.length) continue;
    const distances = new Map(chosen.map((id) => [id, 0]));
    const queue = [...chosen];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const source = queue[cursor];
      for (const target of condensed.neighbors[source]) {
        if (distances.has(target)) continue;
        distances.set(target, distances.get(source)! + 1);
        queue.push(target);
      }
    }
    for (const id of group) {
      ranks[id] = distances.get(id)!;
      rooted.add(id);
    }
  }
  const roots = new Set(ranks.flatMap((rank, id) => (rank === 0 ? [id] : [])));
  const terminals = new Set(
    ranks.flatMap((rank, id) => {
      const targets = rooted.has(id) ? condensed.neighbors[id] : condensed.outgoing[id];
      return !roots.has(id) && ![...targets].some((target) => ranks[target] > rank) ? [id] : [];
    }),
  );
  return { graph: connection, components: condensed, ranks, roots, terminals, rooted };
}

/** Two linear edge sweeps reduce avoidable crossings without pairwise node work. */
function orderLayers(layers: number[][], neighbors: Set<number>[], ranks: number[]): void {
  const positions = new Map<number, number>();
  const remember = (layer: number[]) =>
    layer.forEach((index, place) => {
      positions.set(index, (place + 0.5) / layer.length);
    });
  layers.forEach(remember);
  const sweep = (forward: boolean) => {
    for (let cursor = 0; cursor < layers.length; cursor++) {
      const layer = layers[forward ? cursor : layers.length - 1 - cursor];
      const barycenters = new Map<number, number>();
      for (const index of layer) {
        let sum = 0;
        let count = 0;
        for (const adjacent of neighbors[index]) {
          if (forward ? ranks[adjacent] < ranks[index] : ranks[adjacent] > ranks[index]) {
            sum += positions.get(adjacent)!;
            count++;
          }
        }
        barycenters.set(index, count ? sum / count : positions.get(index)!);
      }
      layer.sort((a, b) => barycenters.get(a)! - barycenters.get(b)! || a - b);
      remember(layer);
    }
  };
  sweep(true);
  sweep(false);
}

function layered(
  nodes: readonly NodeOccurrence[],
  spacing: number,
  direction: LayoutDirection,
  structure: Hierarchy,
): Point[] {
  const { neighbors } = structure.graph;
  const ranks = structure.components.componentOf.map((id) => structure.ranks[id]);
  const groups = connectedGroups(neighbors);
  const result: Point[] = [];
  const horizontal = horizontalLayout(direction);
  const position = (primary: number, secondary: number) =>
    horizontal ? { x: primary, y: secondary } : { x: secondary, y: primary };
  const primarySize = (index: number) => (horizontal ? nodes[index].width : nodes[index].height);
  const secondarySize = (index: number) => (horizontal ? nodes[index].height : nodes[index].width);
  let groupOffset = 0;

  for (const group of groups) {
    if (group.length === 1) continue;
    const layers = new Map<number, number[]>();
    for (const index of group) {
      const rank = ranks[index];
      const layer = layers.get(rank);
      if (layer) layer.push(index);
      else layers.set(rank, [index]);
    }
    const ordered = [...layers.entries()].sort(([a], [b]) => a - b).map(([, layer]) => layer);
    orderLayers(ordered, neighbors, ranks);
    const tracks = ordered.map((layer) => ({
      layer,
      primary: layer.reduce((max, index) => Math.max(max, primarySize(index)), 0),
      secondary: layer.reduce(
        (total, index) => total + secondarySize(index),
        spacing * (layer.length - 1),
      ),
    }));
    const groupSize = tracks.reduce((max, track) => Math.max(max, track.secondary), 0);
    let primary = 0;
    for (const track of tracks) {
      let secondary = groupOffset + (groupSize - track.secondary) / 2;
      for (const index of track.layer) {
        result[index] = position(primary + (track.primary - primarySize(index)) / 2, secondary);
        secondary += secondarySize(index) + spacing;
      }
      primary += track.primary + spacing;
    }
    groupOffset += groupSize + spacing * 2;
  }

  const isolated = groups.filter((group) => group.length === 1).map(([index]) => index);
  if (isolated.length) {
    grid(
      isolated.map((index) => nodes[index]),
      spacing,
    ).forEach((point, index) => {
      result[isolated[index]] = horizontal
        ? { x: point.x, y: point.y + groupOffset }
        : { x: point.x + groupOffset, y: point.y };
    });
  }
  return result.map((point, index) => orientLayoutPosition(point, nodes[index], direction));
}

function radial(nodes: readonly NodeOccurrence[], spacing: number, structure: Hierarchy): Point[] {
  const { components: condensed, ranks, roots, terminals, rooted } = structure;
  const children = condensed.members.map(() => [] as number[]);
  condensed.members.forEach((_, id) => {
    if (roots.has(id)) return;
    const candidates = rooted.has(id) ? condensed.neighbors[id] : condensed.incoming[id];
    let parent = -1;
    for (const candidate of candidates) {
      if (ranks[candidate] >= ranks[id]) continue;
      if (
        parent < 0 ||
        ranks[candidate] > ranks[parent] ||
        (ranks[candidate] === ranks[parent] && candidate < parent)
      )
        parent = candidate;
    }
    if (parent >= 0) children[parent].push(id);
  });
  // Allocate angular sectors by subtree weight. All traversals are iterative;
  // a 5,000-node chain consumes no JavaScript call stack.
  const byDepth = condensed.members.map((_, id) => id).sort((a, b) => ranks[b] - ranks[a] || a - b);
  const weights = condensed.members.map((group) => group.length);
  for (const id of byDepth)
    weights[id] = Math.max(
      weights[id],
      children[id].reduce((total, child) => total + weights[child], 0),
    );
  const sectors = new Map<number, { start: number; extent: number }>();
  const assign = (siblings: number[], start: number, extent: number) => {
    const total = siblings.reduce((sum, id) => sum + weights[id], 0);
    let cursor = start;
    for (const id of siblings) {
      const width = (extent * weights[id]) / total;
      sectors.set(id, { start: cursor, extent: width });
      cursor += width;
    }
  };
  assign(
    [...roots].sort((a, b) => a - b),
    -Math.PI / 2,
    Math.PI * 2,
  );
  for (let cursor = byDepth.length - 1; cursor >= 0; cursor--) {
    const id = byDepth[cursor];
    const sector = sectors.get(id)!;
    if (children[id].length) assign(children[id], sector.start, sector.extent);
  }
  const outer = ranks.reduce((max, rank) => Math.max(max, rank), 0);
  const rings = new Map<number, { index: number; angle: number }[]>();
  condensed.members.forEach((group, id) => {
    const level = terminals.has(id) ? outer : ranks[id];
    const ring = rings.get(level) ?? [];
    const sector = sectors.get(id)!;
    group.forEach((index, offset) =>
      ring.push({ index, angle: sector.start + (sector.extent * (offset + 0.5)) / group.length }),
    );
    rings.set(level, ring);
  });
  const result: Point[] = [];
  let previousRadius = 0;
  let previousDiameter = 0;
  for (const [level, ring] of [...rings].sort(([a], [b]) => a - b)) {
    ring.sort((a, b) => a.angle - b.angle || a.index - b.index);
    const diameter = ring.reduce(
      (max, { index }) => Math.max(max, Math.hypot(nodes[index].width, nodes[index].height)),
      0,
    );
    let radius = 0;
    if (ring.length > 1) {
      let separation = Math.PI * 2;
      ring.forEach((item, index) => {
        const next = ring[(index + 1) % ring.length];
        separation = Math.min(
          separation,
          next.angle - item.angle + (index === ring.length - 1 ? Math.PI * 2 : 0),
        );
      });
      radius = (diameter + spacing) / (2 * Math.sin(separation / 2));
    }
    if (level > 0)
      radius = Math.max(radius, previousRadius + (previousDiameter + diameter) / 2 + spacing);
    for (const { index, angle } of ring)
      result[index] = {
        x: radius * Math.cos(angle) - nodes[index].width / 2,
        y: radius * Math.sin(angle) - nodes[index].height / 2,
      };
    previousRadius = radius;
    previousDiameter = diameter;
  }
  return result;
}

function positionWithinCanvas(
  points: readonly Point[],
  nodes: readonly NodeOccurrence[],
): Point[] | undefined {
  const translation = (axis: keyof Point): number | undefined => {
    let low = Infinity;
    let high = -Infinity;
    let origin = Infinity;
    points.forEach((point, index) => {
      low = Math.min(low, point[axis]);
      high = Math.max(high, point[axis]);
      origin = Math.min(origin, nodes[index][axis]);
    });
    const min = -coordinateLimit - low;
    const max = coordinateLimit - high;
    if (min > max) return undefined;
    return Math.max(min, Math.min(max, origin - low));
  };
  const x = translation("x");
  const y = translation("y");
  if (x === undefined || y === undefined) return undefined;
  const round = (value: number) => Number(value.toFixed(3));
  return points.map((point) => ({ x: round(point.x + x), y: round(point.y + y) }));
}

/** Cross-set rectangle intersection in O(n log n), including large selections. */
function intersectsAny(moving: Bounds[], fixed: Bounds[]): boolean {
  if (!moving.length || !fixed.length) return false;
  const rectangles = [...moving, ...fixed];
  const coordinates = [
    ...new Set(rectangles.flatMap((bounds) => [bounds.y, bounds.y + bounds.height])),
  ].sort((a, b) => a - b);
  const index = new Map(coordinates.map((value, ordinal) => [value, ordinal]));
  const size = coordinates.length - 1;
  const intervals = () => {
    const maximum = new Int32Array(size * 4 + 4);
    const lazy = new Int32Array(size * 4 + 4);
    const change = (
      from: number,
      to: number,
      delta: number,
      at = 1,
      low = 0,
      high = size - 1,
    ): void => {
      if (from <= low && high <= to) {
        maximum[at] += delta;
        lazy[at] += delta;
        return;
      }
      const middle = (low + high) >>> 1;
      if (from <= middle) change(from, to, delta, at * 2, low, middle);
      if (to > middle) change(from, to, delta, at * 2 + 1, middle + 1, high);
      maximum[at] = lazy[at] + Math.max(maximum[at * 2], maximum[at * 2 + 1]);
    };
    const overlaps = (
      from: number,
      to: number,
      at = 1,
      low = 0,
      high = size - 1,
      inherited = 0,
    ): boolean => {
      if (from <= low && high <= to) return inherited + maximum[at] > 0;
      const middle = (low + high) >>> 1;
      const active = inherited + lazy[at];
      return (
        (from <= middle && overlaps(from, to, at * 2, low, middle, active)) ||
        (to > middle && overlaps(from, to, at * 2 + 1, middle + 1, high, active))
      );
    };
    return { change, overlaps };
  };
  const active = [intervals(), intervals()];
  const events = rectangles
    .flatMap((bounds, ordinal) => {
      const group = ordinal < moving.length ? 0 : 1;
      const range = {
        from: index.get(bounds.y)!,
        to: index.get(bounds.y + bounds.height)! - 1,
        group,
      };
      return [
        { ...range, x: bounds.x, delta: 1 },
        { ...range, x: bounds.x + bounds.width, delta: -1 },
      ];
    })
    .sort((a, b) => a.x - b.x || a.delta - b.delta || a.group - b.group);
  for (const event of events) {
    if (event.delta > 0 && active[1 - event.group].overlaps(event.from, event.to)) return true;
    active[event.group].change(event.from, event.to, event.delta);
  }
  return false;
}

interface RankPlacementInput {
  readonly structure: Hierarchy;
  readonly ranks: readonly number[];
  readonly items: readonly RankItem[];
  readonly parents: readonly number[][];
  readonly envelopes: readonly NodeOccurrence[];
}

function placeEnhancedRanks(
  input: RankPlacementInput,
  options: EnhancedLayeredLayoutOptions,
  maxSpan: number,
  check: () => void,
) {
  const { structure, ranks, items, parents, envelopes } = input;
  const { direction, spacing, edgeLengthPriority } = options,
    horizontal = horizontalLayout(direction);
  const groups = connectedGroups(structure.graph.neighbors);
  const result: RankPoint[] = [];
  const layers: number[][][] = [];
  let groupOffset = 0,
    wrappedLayers = 0,
    iterations = 0,
    improvements = 0;
  for (const group of groups) {
    check();
    if (group.length === 1) continue;
    const byRank = new Map<number, number[]>();
    for (const index of group) {
      const layer = byRank.get(ranks[index]);
      if (layer) layer.push(index);
      else byRank.set(ranks[index], [index]);
    }
    const ordered = [...byRank.entries()].sort(([a], [b]) => a - b).map(([, layer]) => layer);
    layers.push(ordered);
    const centers = new Map<number, RankPoint>();
    let primary = 0,
      left = Infinity,
      right = -Infinity;
    for (const layer of ordered) {
      const preceding = new Map<number, RankPoint[]>();
      for (const index of layer)
        for (const parent of parents[index]) {
          const center = centers.get(parent);
          if (!center) continue;
          const adjacent = preceding.get(index);
          if (adjacent) adjacent.push(center);
          else preceding.set(index, [center]);
        }
      const grid = arrangeRankGrid(
        layer.map((index) => items[index]),
        { primary, spacing, maxSpan, priority: edgeLengthPriority, parents: preceding, check },
      );
      iterations += grid.iterations;
      improvements += grid.improvements;
      wrappedLayers += Number(grid.wrapped);
      for (const { item, cross, primary } of grid.members) {
        centers.set(item.index, {
          cross: cross + item.crossInset,
          primary: primary + item.primaryInset,
        });
        result[item.index] = { primary, cross };
        left = Math.min(left, cross);
        right = Math.max(right, cross + item.crossSize);
      }
      primary += grid.primarySpan + spacing;
    }
    for (const index of group)
      result[index] = { ...result[index], cross: result[index].cross + groupOffset - left };
    groupOffset += right - left + spacing * 2;
  }
  const isolated = groups.filter((group) => group.length === 1).map((group) => group[0]);
  if (isolated.length)
    grid(
      isolated.map((index) => envelopes[index]),
      spacing,
    ).forEach(({ x, y }, index) => {
      result[isolated[index]] = horizontal
        ? { primary: x, cross: y + groupOffset }
        : { primary: y, cross: x + groupOffset };
    });
  const points = result.map(({ primary, cross }, index) =>
    orientLayoutPosition(
      horizontal ? { x: primary, y: cross } : { x: cross, y: primary },
      envelopes[index],
      direction,
    ),
  );
  return { points, layers, wrappedLayers, iterations, improvements };
}

function planLayeredViewLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: EnhancedLayeredLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime: LayeredLayoutRuntime = {},
): LayoutPlan {
  const budget = new LayeredLayoutBudget(runtime);
  const empty = (warning: string): LayoutPlan => ({
    operations: [],
    nodeCount: 0,
    edgeCount: 0,
    warnings: [warning],
  });
  const { direction, nodeIds, rootIds, resetRoutes = false } = options;
  const distances = resolveConnectionPreferences(
    (viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId])?.layout,
    options,
  );
  const spacing = Math.max(options.spacing, distances.minimumNodeDistance);
  if (!LAYOUT_DIRECTIONS.includes(direction)) return empty("Choose a supported layout direction.");
  if (
    !Number.isFinite(options.spacing) ||
    options.spacing < MIN_LAYOUT_SPACING ||
    options.spacing > MAX_LAYOUT_SPACING
  )
    return empty(
      `Enter spacing from ${MIN_LAYOUT_SPACING} to ${MAX_LAYOUT_SPACING} diagram units.`,
    );
  if (
    options.maxLayerSpan !== undefined &&
    (!Number.isFinite(options.maxLayerSpan) ||
      options.maxLayerSpan < MIN_LAYER_SPAN ||
      options.maxLayerSpan > MAX_LAYER_SPAN)
  )
    return empty(
      `Enter a maximum layer span from ${MIN_LAYER_SPAN} to ${MAX_LAYER_SPAN} diagram units, or leave it automatic.`,
    );
  if (
    options.edgeLengthPriority !== undefined &&
    !EDGE_LENGTH_PRIORITIES.includes(options.edgeLengthPriority)
  )
    return empty("Choose longest-first or total-first for edge length.");
  if (
    [options.layerWrapping, options.respectPins, options.preserveManualRoutes].some(
      (value) => value !== undefined && typeof value !== "boolean",
    )
  )
    return empty("Layer wrapping, pin protection and route protection must be boolean options.");

  let best: LayoutPlan | undefined;
  try {
    budget.check();
    onProgress?.({ stage: "preparing" });
    const view = projectView(document, profile, viewId),
      saved = viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId];
    const scope = nodeIds && new Set(nodeIds);
    if (scope && [...scope].some((id) => !Object.hasOwn(view.nodes, id)))
      return empty("The layout selection contains a node outside this visible view.");
    const nodes = Object.values(view.nodes)
      .filter((node) => !scope || scope.has(node.id))
      .sort(compareId);
    if (nodes.length < 2) return empty("Auto layout needs at least two visible nodes.");
    const scopedEdgeCount = Object.values(view.edges).filter(
      (edge) =>
        !scope || (scope.has(edge.sourceOccurrenceId) && scope.has(edge.targetOccurrenceId)),
    ).length;
    if (nodes.length > MAX_GEOMETRY_NODES || scopedEdgeCount > MAX_GEOMETRY_EDGES)
      return empty(
        `This layout exceeds the model limit of ${MAX_GEOMETRY_NODES} nodes and ${MAX_GEOMETRY_EDGES} relationships per view. Choose a smaller scope.`,
      );
    budget.check();
    const ports = portsForView(document, profile, view, options.display);
    const envelopeById = new Map(
      Object.values(view.nodes).map((node) => [
        node.id,
        nodePortLayoutBounds(node, ports.get(node.id)),
      ]),
    );
    const envelopes = nodes.map((node) => ({ ...node, ...envelopeById.get(node.id)! }));
    const fixed = new Set(
      Object.values(view.nodes)
        .filter(
          (node) =>
            (scope && !scope.has(node.id)) ||
            (options.respectPins === true && saved?.nodeHints?.[node.id]?.pinned),
        )
        .map((node) => node.id),
    );
    const protectedEdges =
      !resetRoutes && options.preserveManualRoutes === true
        ? Object.values(view.edges).filter(
            (edge) =>
              edge.routeMode === "manual" ||
              (edge.routeMode !== "auto" && !!edge.routingPoints?.length),
          )
        : [];
    const resetEdges = resetRoutes ? layoutResetEdges(view, scope) : [];
    for (const edge of protectedEdges) {
      fixed.add(edge.sourceOccurrenceId);
      fixed.add(edge.targetOccurrenceId);
    }
    let anchor = nodes.findIndex((node) => fixed.has(node.id));
    const movableIds = new Set(nodes.filter((node) => !fixed.has(node.id)).map((node) => node.id));
    const fixedEnvelopes = [...fixed].flatMap((id) =>
      envelopeById.has(id) ? [envelopeById.get(id)!] : [],
    );
    const routeCorridors: Bounds[] = [];
    for (const edge of protectedEdges) {
      const source = view.nodes[edge.sourceOccurrenceId],
        target = view.nodes[edge.targetOccurrenceId];
      if (!source || !target) continue;
      const points = [
        { x: source.x + source.width / 2, y: source.y + source.height / 2 },
        ...(edge.routingPoints ?? []),
        { x: target.x + target.width / 2, y: target.y + target.height / 2 },
      ];
      for (let index = 1; index < points.length; index++) {
        const a = points[index - 1],
          b = points[index],
          padding = distances.minimumNodeEdgeDistance;
        routeCorridors.push({
          x: Math.min(a.x, b.x) - padding,
          y: Math.min(a.y, b.y) - padding,
          width: Math.abs(a.x - b.x) + 2 * padding,
          height: Math.abs(a.y - b.y) + 2 * padding,
        });
      }
    }
    const obstacles = [
      ...fixedEnvelopes.map((bounds) => inflate(bounds, distances.minimumNodeDistance)),
      ...routeCorridors,
    ];
    budget.check();
    onProgress?.({ stage: "arranging" });
    const structure = hierarchy(
      graph(document, profile, view, nodes, options.relationDirection === "reverse"),
      nodes,
      rootIds,
      false,
    );
    if (anchor >= 0) {
      // A disconnected fixed component supplies obstacles, not an origin for
      // unrelated movable components. Otherwise a remote pin can prevent every
      // safe translation even though it has no relationship to the arrangement.
      const relevant = new Set(
        connectedGroups(structure.graph.neighbors).flatMap((group) =>
          group.some((index) => movableIds.has(nodes[index].id))
            ? group.filter((index) => fixed.has(nodes[index].id))
            : [],
        ),
      );
      anchor = nodes.findIndex((_node, index) => relevant.has(index));
    }
    const horizontal = horizontalLayout(direction);
    const measured: MeasuredLayerItem[] = envelopes.map((node) => ({
      id: node.id,
      primarySize: horizontal ? node.width : node.height,
      crossSize: horizontal ? node.height : node.width,
    }));
    const ranks = structure.components.componentOf.map((id) => structure.ranks[id]);
    const indexes = new Map(nodes.map((node, index) => [node.id, index]));
    const parents: number[][] = nodes.map(() => []);
    const adjacentEdges = Object.values(view.edges)
      .sort(compareId)
      .filter((edge) => {
        budget.check();
        const from = indexes.get(edge.sourceOccurrenceId),
          to = indexes.get(edge.targetOccurrenceId);
        if (from === undefined || to === undefined || Math.abs(ranks[from] - ranks[to]) !== 1)
          return false;
        const [parent, child] = ranks[from] < ranks[to] ? [from, to] : [to, from];
        parents[child].push(parent);
        return true;
      });
    const items = measured.map(({ primarySize, crossSize }, index): RankItem => {
      const node = nodes[index],
        envelope = envelopes[index];
      const x = node.x - envelope.x + node.width / 2,
        y = node.y - envelope.y + node.height / 2;
      return {
        index,
        primarySize,
        crossSize,
        type: document.entities[node.entityId]?.type ?? "",
        primaryInset: horizontal ? x : y,
        crossInset: horizontal ? y : x,
      };
    });
    const placement = { structure, ranks, items, parents, envelopes };
    const span = options.maxLayerSpan ?? automaticLayerSpan(measured, spacing);
    const wrapping = options.layerWrapping !== false;
    const spans = wrapping
      ? [
          ...new Set([
            span,
            Math.max(MIN_LAYER_SPAN, span * 0.8),
            Math.max(MIN_LAYER_SPAN, span * 0.6),
          ]),
        ]
      : [Infinity];
    const settings = {
      ...saved?.layout,
      ...resolveConnectionPreferences(saved?.layout, options),
      direction,
      spacing: options.spacing,
      preset: "layered-enhanced" as const,
    };
    delete settings.typedLayout;
    for (const field of ["layerWrapping", "maxLayerSpan", "edgeLengthPriority"] as const) {
      if (options[field] === undefined) delete settings[field];
      else Object.assign(settings, { [field]: options[field] });
    }
    const settingsChanged = JSON.stringify(settings) !== JSON.stringify(saved?.layout ?? {});
    const warnings: string[] = [];
    if (rootIds?.length && !nodes.some((node) => rootIds.includes(node.id)))
      warnings.push(
        "None of the selected roots is in this layout scope. Automatic roots were used.",
      );
    if (protectedEdges.length)
      warnings.push(
        `${protectedEdges.length} manual ${protectedEdges.length === 1 ? "route keeps its" : "routes keep their"} saved bends and fixed endpoints.`,
      );

    onProgress?.({ stage: "improving" });
    for (const maxSpan of spans) {
      budget.check();
      const arrangement = placeEnhancedRanks(
        placement,
        { ...options, spacing },
        maxSpan,
        budget.check,
      );
      const natural = arrangement.points.map((point, index) => ({
        x: point.x + nodes[index].x - envelopes[index].x,
        y: point.y + nodes[index].y - envelopes[index].y,
      }));
      const placed =
        anchor < 0
          ? positionWithinCanvas(natural, nodes)
          : natural.map((point) => ({
              x: point.x + nodes[anchor].x - natural[anchor].x,
              y: point.y + nodes[anchor].y - natural[anchor].y,
            }));
      if (!placed) continue;
      const shifts: Point[] = [{ x: 0, y: 0 }];
      if (anchor < 0 && movableIds.size && obstacles.length) {
        const moving = nodes.flatMap((node, index) =>
          movableIds.has(node.id)
            ? [
                {
                  ...envelopes[index],
                  x: placed[index].x + envelopes[index].x - node.x,
                  y: placed[index].y + envelopes[index].y - node.y,
                },
              ]
            : [],
        );
        const extent = (bounds: Bounds[]) =>
          bounds.reduce(
            (box, value) => ({
              left: Math.min(box.left, value.x),
              top: Math.min(box.top, value.y),
              right: Math.max(box.right, value.x + value.width),
              bottom: Math.max(box.bottom, value.y + value.height),
            }),
            { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
          );
        if (intersectsAny(moving, obstacles)) {
          const a = extent(moving),
            b = extent(obstacles);
          shifts.push(
            { x: b.right + spacing - a.left, y: 0 },
            { x: 0, y: b.bottom + spacing - a.top },
            { x: b.left - spacing - a.right, y: 0 },
            { x: 0, y: b.top - spacing - a.bottom },
          );
        }
      }
      for (const shift of shifts) {
        budget.check();
        onProgress?.({ stage: "verifying" });
        const bounds = new Map(
          nodes.map((node, index): [string, Bounds] => [
            node.id,
            fixed.has(node.id)
              ? node
              : {
                  x: Number((placed[index].x + shift.x).toFixed(3)),
                  y: Number((placed[index].y + shift.y).toFixed(3)),
                  width: node.width,
                  height: node.height,
                },
          ]),
        );
        const candidateEnvelopes = nodes.map((node) =>
          nodePortLayoutBounds(bounds.get(node.id)!, ports.get(node.id)),
        );
        if (
          candidateEnvelopes.some((value) =>
            [value.x, value.y, value.x + value.width, value.y + value.height].some(
              (number) => !Number.isFinite(number) || Math.abs(number) > coordinateLimit,
            ),
          )
        )
          continue;
        const moving = nodes.flatMap((node, index) =>
          movableIds.has(node.id) ? [candidateEnvelopes[index]] : [],
        );
        if (intersectsAny(moving, obstacles)) continue;
        let maximumOverflow = 0,
          valid = true;
        for (const group of arrangement.layers) {
          let previousEnd = -Infinity;
          const active = group.some((layer) =>
            layer.some((index) => movableIds.has(nodes[index].id)),
          );
          for (const layer of group) {
            budget.check();
            const values = layer.map((index) => candidateEnvelopes[index]);
            const start = Math.min(...values.map((value) => layoutPrimary(value, direction)));
            const end = Math.max(
              ...values.map(
                (value) =>
                  layoutPrimary(value, direction) + (horizontal ? value.width : value.height),
              ),
            );
            if (active && start < previousEnd + distances.minimumNodeDistance - 0.001)
              valid = false;
            previousEnd = end;
            if (wrapping) {
              const cross =
                Math.max(
                  ...values.map((value) =>
                    horizontal ? value.y + value.height : value.x + value.width,
                  ),
                ) - Math.min(...values.map((value) => (horizontal ? value.y : value.x)));
              const excess = Math.max(0, cross - span);
              maximumOverflow = Math.max(maximumOverflow, excess);
            }
          }
        }
        if (!valid) continue;
        const moved = new Map(
          [...bounds].filter(
            ([id, value]) => value.x !== view.nodes[id].x || value.y !== view.nodes[id].y,
          ),
        );
        const changedRoutes = Object.values(view.edges)
          .filter(
            (edge) =>
              edge.routingPoints?.length &&
              (moved.has(edge.sourceOccurrenceId) || moved.has(edge.targetOccurrenceId)),
          )
          .sort(compareId);
        const edgeLengths = summarizeEdgeLengths(
          adjacentEdges.map((edge) => {
            budget.check();
            const a = bounds.get(edge.sourceOccurrenceId),
              b = bounds.get(edge.targetOccurrenceId);
            if (!a || !b) throw new Error("An adjacent-layer edge is outside the arrangement.");
            return {
              id: edge.id,
              sourceId: edge.sourceOccurrenceId,
              targetId: edge.targetOccurrenceId,
              length: Math.hypot(
                a.x + a.width / 2 - b.x - b.width / 2,
                a.y + a.height / 2 - b.y - b.height / 2,
              ),
            };
          }),
          nodes.map((node) => node.id),
        );
        budget.check();
        const operations: Operation[] = [...moved].map(([occurrenceId, value]) => ({
          kind: "updateNodeOccurrence",
          viewId,
          occurrenceId,
          bounds: value,
        }));
        operations.push(
          ...resetEdges.map(
            (edge): Operation => ({
              kind: "updateEdgeOccurrence",
              viewId,
              occurrenceId: edge.id,
              routing: null,
              routingPoints: [],
              routeMode: "auto",
              labelPlacement: null,
            }),
          ),
        );
        if (!resetRoutes && options.preserveManualRoutes !== true)
          operations.push(
            ...changedRoutes.map(
              (edge): Operation => ({
                kind: "updateEdgeOccurrence",
                viewId,
                occurrenceId: edge.id,
                routingPoints: [],
                routeMode: "auto",
                labelPlacement: null,
              }),
            ),
          );
        if (settingsChanged) operations.push({ kind: "updateViewLayout", viewId, settings });
        const messages = [...warnings];
        const nodeGapWarning = nodeDistanceWarning(
          Object.values(view.nodes).map((node) => {
            const value = bounds.get(node.id) ?? node;
            return { ...nodePortLayoutBounds(value, ports.get(node.id)), id: node.id };
          }),
          distances.minimumNodeDistance,
        );
        if (nodeGapWarning) messages.push(nodeGapWarning);
        if (maximumOverflow > 0.001)
          messages.push(
            "A node/port envelope or protected placement exceeds the maximum layer span. Its size and protected geometry were preserved.",
          );
        if (!resetRoutes && options.preserveManualRoutes !== true && changedRoutes.length)
          messages.push(
            `${changedRoutes.length} incident routes return to automatic routing as their endpoints move.`,
          );
        if (!operations.length) messages.push("The selected settings leave this layout as it is.");
        if (shift.x || shift.y)
          messages.push("The movable group was translated to clear fixed geometry.");
        best = {
          operations: compactGeometryOperations(operations),
          nodeCount: moved.size,
          edgeCount:
            resetEdges.length +
            (!resetRoutes && options.preserveManualRoutes !== true ? changedRoutes.length : 0),
          warnings: messages,
          layeredRefinement: {
            iterations: arrangement.iterations,
            improvements: arrangement.improvements,
            stopReason: "converged",
            maxLayerSpan: span,
            wrappedLayers: arrangement.wrappedLayers,
            edgeLengthBasis: "adjacent-layer-center-estimate",
            edgeLengths,
          },
        };
        runtime.checkpoint?.(best);
        budget.check();
        onProgress?.({ stage: "finalizing" });
        return best;
      }
    }
    onProgress?.({ stage: "finalizing" });
    return empty(
      "No layered arrangement could preserve the fixed nodes, saved routes, rank order and canvas bounds together. Release a pin or route, or choose a different scope.",
    );
  } catch (error) {
    if (error instanceof LayeredLayoutDeadline)
      return layeredLayoutAtDeadline(best, budget.duration);
    throw error;
  }
}

/** Plan one view-local change. Empty operations indicate a no-op or a warning that blocks application. */
export function planViewLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: LayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime?: LayeredLayoutRuntime,
): LayoutPlan {
  const anchored = edgeLabelLayoutInput(document, profile, viewId);
  if (anchored) {
    const finish = (plan: LayoutPlan) =>
      finishEdgeLabelLayout(document, profile, anchored, plan, options);
    return finish(
      planViewLayout(
        anchored.document,
        profile,
        viewId,
        edgeLabelLayoutOptions(anchored, options),
        onProgress,
        runtime?.checkpoint
          ? { ...runtime, checkpoint: (plan) => runtime.checkpoint!(finish(plan)) }
          : runtime,
      ),
    );
  }
  const savedSettings = (viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId])
    ?.layout;
  const preferences = resolveConnectionPreferences(savedSettings, options);
  options = { ...options, ...preferences };
  if (options.algorithm === "layered-enhanced")
    return planLayeredViewLayout(document, profile, viewId, options, onProgress, runtime);
  onProgress?.({ stage: "preparing" });
  const { algorithm, direction, spacing, nodeIds, rootIds, resetRoutes = false } = options;
  const { relationDirection } = preferences;
  const empty = (warning: string, nodeCount = 0, edgeCount = 0): LayoutPlan => ({
    operations: [],
    nodeCount,
    edgeCount,
    warnings: [warning],
  });
  if (!LAYOUT_DIRECTIONS.includes(direction)) return empty("Choose a supported layout direction.");
  if (!Number.isFinite(spacing) || spacing < MIN_LAYOUT_SPACING || spacing > MAX_LAYOUT_SPACING) {
    return empty(
      `Enter spacing from ${MIN_LAYOUT_SPACING} to ${MAX_LAYOUT_SPACING} diagram units.`,
    );
  }
  const view = projectView(document, profile, viewId);
  const classic = algorithm === "layered";
  const settingsChanged =
    savedSettings?.preset === "typed" ||
    savedSettings?.preset === "layered-enhanced" ||
    (classic &&
      (savedSettings?.preset === "schematic" ||
        savedSettings?.direction !== direction ||
        savedSettings?.spacing !== spacing)) ||
    Object.entries(preferences).some(
      ([key, value]) => savedSettings?.[key as keyof ConnectionLayoutPreferences] !== value,
    );
  const scope = nodeIds && new Set(nodeIds);
  const nodes = Object.values(view.nodes)
    .filter((node) => !scope || scope.has(node.id))
    .sort(compareId);
  if (nodes.length < 2) return empty("Auto layout needs at least two visible nodes.");
  // Reject oversized scoped input before graph construction or placement; the
  // moved-count check below remains the authority for position-only algorithms.
  if (classic || algorithm === "radial") {
    const scopedEdgeCount = Object.values(view.edges).filter(
      (edge) =>
        !scope || (scope.has(edge.sourceOccurrenceId) && scope.has(edge.targetOccurrenceId)),
    ).length;
    if (nodes.length > MAX_GEOMETRY_NODES || scopedEdgeCount > MAX_GEOMETRY_EDGES)
      return empty(
        `This layout exceeds the model limit of ${MAX_GEOMETRY_NODES} nodes and ${MAX_GEOMETRY_EDGES} relationships per view. Choose a smaller scope.`,
        nodes.length,
        scopedEdgeCount,
      );
  }

  // Ports are part of the visible silhouette but do not alter saved node sizes.
  const displayedPorts = portsForView(document, profile, view, options.display);
  const envelopes = nodes.map((node) => ({
    ...node,
    ...nodePortLayoutBounds(node, displayedPorts.get(node.id)),
  }));
  onProgress?.({ stage: "arranging" });
  const connection =
    classic || algorithm === "radial"
      ? hierarchy(
          graph(document, profile, view, nodes, relationDirection === "reverse"),
          nodes,
          rootIds,
          algorithm === "radial",
        )
      : undefined;
  const gap = Math.max(spacing, preferences.minimumNodeDistance);
  const placements =
    algorithm === "circle"
      ? circle(envelopes, gap)
      : algorithm === "grid"
        ? grid(envelopes, gap)
        : connection &&
          (classic
            ? layered(envelopes, gap, direction, connection)
            : radial(envelopes, gap, connection));
  if (!placements) return empty("Choose a supported layout algorithm.");
  const positions = placements.map((point, index) => ({
    x: point.x + nodes[index].x - envelopes[index].x,
    y: point.y + nodes[index].y - envelopes[index].y,
  }));
  const coordinates = positionWithinCanvas(positions, nodes);
  if (!coordinates)
    return empty(
      "This layout exceeds the canvas limits. Try another algorithm, smaller spacing, or a smaller selection.",
    );

  const saved = viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId];
  const fixedIds = new Set(
    Object.values(view.nodes)
      .filter(
        (node) =>
          (scope && !scope.has(node.id)) ||
          (options.respectPins === true && saved?.nodeHints?.[node.id]?.pinned),
      )
      .map((node) => node.id),
  );
  const protectedEdges =
    !resetRoutes && options.preserveManualRoutes === true
      ? Object.values(view.edges).filter(
          (edge) =>
            edge.routeMode === "manual" ||
            (edge.routeMode !== "auto" && !!edge.routingPoints?.length),
        )
      : [];
  for (const edge of protectedEdges) {
    fixedIds.add(edge.sourceOccurrenceId);
    fixedIds.add(edge.targetOccurrenceId);
  }
  const obstacles = [...fixedIds].flatMap((id) =>
    view.nodes[id]
      ? [
          inflate(
            nodePortLayoutBounds(view.nodes[id], displayedPorts.get(id)),
            preferences.minimumNodeDistance,
          ),
        ]
      : [],
  );
  for (const edge of protectedEdges) {
    const source = view.nodes[edge.sourceOccurrenceId],
      target = view.nodes[edge.targetOccurrenceId];
    if (!source || !target) continue;
    const points = [
      { x: source.x + source.width / 2, y: source.y + source.height / 2 },
      ...(edge.routingPoints ?? []),
      { x: target.x + target.width / 2, y: target.y + target.height / 2 },
    ];
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1],
        b = points[index],
        padding = preferences.minimumNodeEdgeDistance;
      obstacles.push({
        x: Math.min(a.x, b.x) - padding,
        y: Math.min(a.y, b.y) - padding,
        width: Math.abs(a.x - b.x) + padding * 2,
        height: Math.abs(a.y - b.y) + padding * 2,
      });
    }
  }
  const moving = nodes.flatMap((node, index) =>
    fixedIds.has(node.id)
      ? []
      : [
          {
            ...envelopes[index],
            x: coordinates[index].x + envelopes[index].x - node.x,
            y: coordinates[index].y + envelopes[index].y - node.y,
          },
        ],
  );
  if (intersectsAny(moving, obstacles)) {
    const shift =
      Math.max(...obstacles.map((bounds) => bounds.x + bounds.width)) +
      0.001 -
      Math.min(...moving.map((bounds) => bounds.x));
    for (const [index, node] of nodes.entries())
      if (!fixedIds.has(node.id)) coordinates[index].x += shift;
  }
  if (
    coordinates.some(
      (point, index) =>
        !fixedIds.has(nodes[index].id) &&
        (Math.abs(point.x) + nodes[index].width > coordinateLimit ||
          Math.abs(point.y) + nodes[index].height > coordinateLimit),
    )
  )
    return empty(
      "The requested node spacing cannot fit around protected geometry within the canvas limits. Reduce spacing or release protected nodes/routes.",
    );
  const moved = new Map<string, Bounds>();
  nodes.forEach((node, index) => {
    if (fixedIds.has(node.id)) return;
    const { x, y } = coordinates[index];
    if (x === node.x && y === node.y) return;
    moved.set(node.id, { x, y, width: node.width, height: node.height });
  });

  const manualEdges = Object.values(view.edges)
    .filter(
      (edge) =>
        edge.routingPoints?.length &&
        (moved.has(edge.sourceOccurrenceId) || moved.has(edge.targetOccurrenceId)),
    )
    .sort(compareId);
  const resetEdges = resetRoutes ? layoutResetEdges(view, scope) : [];
  const nodeCount = moved.size;
  const automaticEdges = !resetRoutes && options.preserveManualRoutes !== true ? manualEdges : [];
  const edgeCount = resetEdges.length + automaticEdges.length;
  const count = nodeCount + edgeCount;
  // Position-only algorithms (grid/circle) place nodes without graph routing
  // work and scale near-linearly, so they use the domain caps. Layered and
  // radial keep the operational layout caps.
  const positionOnly = algorithm === "grid" || algorithm === "circle";
  const nodeCap = positionOnly ? MAX_MODEL_ENTITIES : MAX_GEOMETRY_NODES;
  const edgeCap = positionOnly ? MAX_MODEL_RELATIONSHIPS : MAX_GEOMETRY_EDGES;
  if (nodeCount > nodeCap || edgeCount > edgeCap) {
    return empty(
      `This layout exceeds the model limit of ${nodeCap} nodes and ${edgeCap} relationships per view. Choose a smaller scope.`,
      nodeCount,
      edgeCount,
    );
  }
  if (!count && !settingsChanged) return empty("The selected settings leave this layout as it is.");

  const warnings: string[] = [];
  if (protectedEdges.length)
    warnings.push(
      `${protectedEdges.length} manual routes keep their saved bends and fixed endpoints.`,
    );
  const nodeGapWarning = nodeDistanceWarning(
    Object.values(view.nodes).map((node) => ({
      ...nodePortLayoutBounds(moved.get(node.id) ?? node, displayedPorts.get(node.id)),
      id: node.id,
    })),
    preferences.minimumNodeDistance,
  );
  if (nodeGapWarning) warnings.push(nodeGapWarning);
  onProgress?.({ stage: "finalizing" });
  const selectedRoots = new Set(rootIds);
  if (connection && selectedRoots.size && !nodes.some((node) => selectedRoots.has(node.id))) {
    warnings.push("None of the selected roots is in this layout scope. Automatic roots were used.");
  }
  if (scope) {
    const fixed = Object.values(view.nodes)
      .filter((node) => !scope.has(node.id))
      .map((node) => nodePortLayoutBounds(node, displayedPorts.get(node.id)));
    const moving = [...moved].map(([id, bounds]) => {
      return nodePortLayoutBounds(bounds, displayedPorts.get(id));
    });
    if (intersectsAny(moving, fixed)) {
      warnings.push(
        "The arranged nodes overlap nodes outside the selection. Try a different spacing or scope.",
      );
    }
  }
  if (!resetRoutes && options.preserveManualRoutes === true && manualEdges.length) {
    const noun = manualEdges.length === 1 ? "route keeps its" : "routes keep their";
    warnings.push(`${manualEdges.length} manual ${noun} saved bends as endpoints move.`);
  }

  const operations: Operation[] = [...moved.entries()].map(([occurrenceId, bounds]) => ({
    kind: "updateNodeOccurrence",
    viewId,
    occurrenceId,
    bounds,
  }));
  operations.push(
    ...automaticEdges.map(
      (edge): Operation => ({
        kind: "updateEdgeOccurrence",
        viewId,
        occurrenceId: edge.id,
        routingPoints: [],
        routeMode: "auto",
        labelPlacement: null,
      }),
    ),
  );
  if (resetRoutes) {
    operations.push(
      ...resetEdges.map(
        (edge): Operation => ({
          kind: "updateEdgeOccurrence",
          viewId,
          occurrenceId: edge.id,
          routing: null,
          routingPoints: [],
          routeMode: "auto",
          labelPlacement: null,
        }),
      ),
    );
  }
  if (settingsChanged) {
    const settings = { ...savedSettings, ...preferences };
    delete settings.preset;
    delete settings.typedLayout;
    if (classic) Object.assign(settings, { direction, spacing });
    operations.push({ kind: "updateViewLayout", viewId, settings });
  }
  return { operations: compactGeometryOperations(operations), nodeCount, edgeCount, warnings };
}
