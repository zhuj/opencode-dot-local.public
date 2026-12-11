import type { DocumentationLink } from "../../../contracts.js";
import {
  isFlexibleHierarchyEdge,
  orientFlexibleHierarchyEdges,
} from "../../../hierarchy-flexible-edges.js";
import type {
  TypedLayoutCell,
  TypedLayoutContext,
  TypedLayoutEdge,
  TypedLayoutNode,
} from "../../../typed-layout/contracts.js";
import {
  compareLayoutIds,
  graphRanks,
  type LayoutArc,
  layoutValue,
} from "../../../typed-layout/graph.js";

export const archimateLayoutSources: readonly DocumentationLink[] = [
  { label: "ArchiMate 4", url: "https://publications.opengroup.org/c260" },
  {
    label: "Viewpoint design and readability",
    url: "https://archimate-community.pages.opengroup.org/workgroups/archimate-101/",
  },
];
export const archimateKind = (node: TypedLayoutNode | undefined): string | undefined =>
  node?.systemId === "archimate4" ? node.typeId : undefined;
export const archimateEdge = (edge: TypedLayoutEdge, ...types: string[]): boolean =>
  edge.systemId === "archimate4" && types.includes(edge.typeId);
export const behaviorKinds = new Set(["process", "function", "event", "andJunction", "orJunction"]);
export const informationKinds = new Set([
  "businessObject",
  "dataObject",
  "artifact",
  "material",
  "deliverable",
]);
export const activeKinds = new Set([
  "businessActor",
  "applicationComponent",
  "node",
  "device",
  "systemSoftware",
  "equipment",
  "facility",
  "collaboration",
]);

/** Checked access for indices established by the visible occurrence graph. */
function indexedValue<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("ArchiMate layout index is incomplete.");
  return value;
}

export function median(values: readonly number[], fallback: number): number {
  if (!values.length) return fallback;
  const sorted = [...values].sort((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  return Math.floor(
    (indexedValue(sorted[middle]) + indexedValue(sorted[(sorted.length - 1) >> 1])) / 2,
  );
}

interface TrackPreferences {
  seed?: ReadonlyMap<string, number>;
  flexible?: readonly LayoutArc[];
}

export const flexibleLinks = (edges: readonly TypedLayoutEdge[]): readonly LayoutArc[] =>
  edges.filter((edge) => isFlexibleHierarchyEdge(edge.type, edge.relationship.properties));

/** Four bounded sweeps preserve meaningful ranks while aligning continuations across unequal bands.
 * Weak components cannot collide in a shared rank; disjoint categorical bands reuse free tracks.
 * Only occurrence IDs participate: repeated references remain independent placements.
 */
export function alignedTracks(
  nodeIds: readonly string[],
  bands: ReadonlyMap<string, number>,
  arcs: readonly LayoutArc[],
  { seed, flexible = [] }: TrackPreferences = {},
): Map<string, number> {
  const ids = [...new Set(nodeIds)].sort(compareLayoutIds),
    known = new Set(ids);
  const peers = flexible.filter(
    (arc) =>
      known.has(arc.source) &&
      known.has(arc.target) &&
      arc.source !== arc.target &&
      bands.get(arc.source) === bands.get(arc.target),
  );
  const peerIds = [...new Set(peers.flatMap(({ source, target }) => [source, target]))];
  const peerOrder = graphRanks(
    peerIds,
    orientFlexibleHierarchyEdges({
      components: peerIds.map((id) => ({ id, hardRank: 0 })),
      edges: peers,
    }),
  ).ranks;
  const neighbors = new Map(ids.map((id) => [id, new Set<string>()]));
  const unique = new Map<string, LayoutArc & { peer: boolean }>();
  for (const arc of [...arcs, ...peers])
    if (known.has(arc.source) && known.has(arc.target) && arc.source !== arc.target) {
      indexedValue(neighbors.get(arc.source)).add(arc.target);
      indexedValue(neighbors.get(arc.target)).add(arc.source);
      const [source, target] = [arc.source, arc.target].sort(compareLayoutIds);
      unique.set(JSON.stringify([source, target]), {
        source: indexedValue(source),
        target: indexedValue(target),
        peer: false,
      });
    }
  for (const arc of peers) {
    const key = JSON.stringify([arc.source, arc.target].sort(compareLayoutIds));
    indexedValue(unique.get(key)).peer = true;
  }
  const componentOf = new Map<string, number>(),
    components: string[][] = [];
  for (const root of ids)
    if (!componentOf.has(root)) {
      const members: string[] = [],
        pending = [root],
        index = components.length;
      componentOf.set(root, index);
      for (const id of pending) {
        members.push(id);
        for (const next of indexedValue(neighbors.get(id)))
          if (!componentOf.has(next)) {
            componentOf.set(next, index);
            pending.push(next);
          }
      }
      components.push(members.sort(compareLayoutIds));
    }
  const componentArcs = components.map(() => [] as (LayoutArc & { peer: boolean })[]);
  for (const arc of unique.values())
    indexedValue(componentArcs[indexedValue(componentOf.get(arc.source))]).push(arc);
  const order = components
    .map((members, index) => ({
      members,
      index,
      first: seed ? Math.min(...members.map((id) => seed.get(id) ?? 0)) : 0,
    }))
    .sort(
      (a, b) =>
        a.first - b.first ||
        compareLayoutIds(indexedValue(a.members[0]), indexedValue(b.members[0])),
    );
  const result = new Map<string, number>(),
    occupied = new Map<number, Set<number>>(),
    nextFree = new Map<number, number>();
  for (const { members, index } of order) {
    const groups = new Map<number, string[]>();
    for (const id of members) {
      const band = bands.get(id) ?? 0,
        group = groups.get(band) ?? [];
      group.push(id);
      groups.set(band, group);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b),
      width = Math.max(1, ...[...groups.values()].map((group) => group.length));
    const positions = new Map<string, number>();
    for (const group of groups.values()) {
      group.sort(
        (a, b) =>
          (seed?.get(a) ?? 0) - (seed?.get(b) ?? 0) ||
          (peerOrder.get(a) ?? 0) - (peerOrder.get(b) ?? 0) ||
          compareLayoutIds(a, b),
      );
      group.forEach((id, slot) => {
        positions.set(id, slot);
      });
    }
    const relevant = indexedValue(componentArcs[index]);
    const quality = (): readonly number[] => {
      let bends = 0,
        length = 0,
        crossings = 0;
      const pairs = new Map<string, { source: number; target: number }[]>();
      for (const arc of relevant) {
        let source = arc.source,
          target = arc.target;
        if ((bands.get(source) ?? 0) === (bands.get(target) ?? 0)) {
          if (arc.peer)
            length += Math.abs(
              indexedValue(positions.get(source)) - indexedValue(positions.get(target)),
            );
          continue;
        }
        if ((bands.get(source) ?? 0) > (bands.get(target) ?? 0))
          [source, target] = [target, source];
        const a = indexedValue(positions.get(source)),
          b = indexedValue(positions.get(target));
        bends += Number(a !== b);
        length += Math.abs(a - b);
        const key = `${bands.get(source) ?? 0}:${bands.get(target) ?? 0}`,
          pair = pairs.get(key) ?? [];
        pair.push({ source: a, target: b });
        pairs.set(key, pair);
      }
      for (const pair of pairs.values()) {
        pair.sort((a, b) => a.source - b.source || a.target - b.target);
        const targets = [...new Set(pair.map((edge) => edge.target))].sort((a, b) => a - b);
        const indices = new Map(targets.map((target, at) => [target, at + 1])),
          tree = new Float64Array(targets.length + 1);
        let inserted = 0;
        for (let at = 0; at < pair.length; ) {
          let end = at + 1;
          while (
            end < pair.length &&
            indexedValue(pair[end]).source === indexedValue(pair[at]).source
          )
            end++;
          for (let next = at; next < end; next++) {
            let prefix = 0;
            for (
              let slot = indexedValue(indices.get(indexedValue(pair[next]).target));
              slot > 0;
              slot -= slot & -slot
            )
              prefix += indexedValue(tree[slot]);
            crossings += inserted - prefix;
          }
          for (; at < end; at++) {
            for (
              let slot = indexedValue(indices.get(indexedValue(pair[at]).target));
              slot < tree.length;
              slot += slot & -slot
            )
              tree[slot] = indexedValue(tree[slot]) + 1;
            inserted++;
          }
        }
      }
      return [crossings, bends, length];
    };
    const better = (a: readonly number[], b: readonly number[]) =>
      a.some(
        (value, at) =>
          value !== b[at] &&
          a.slice(0, at).every((entry, earlier) => entry === b[earlier]) &&
          value < indexedValue(b[at]),
      );
    let best = new Map(positions),
      bestQuality = quality();
    for (let sweep = 0; sweep < 4; sweep++) {
      const forward = sweep % 2 === 0;
      for (const band of forward ? keys : [...keys].reverse()) {
        const group = indexedValue(groups.get(band));
        const score = new Map(
          group.map((id) => {
            const adjacent = [...indexedValue(neighbors.get(id))].filter((other) =>
              forward ? (bands.get(other) ?? 0) < band : (bands.get(other) ?? 0) > band,
            );
            return [
              id,
              median(
                adjacent.map((other) => indexedValue(positions.get(other))),
                indexedValue(positions.get(id)),
              ),
            ];
          }),
        );
        group.sort(
          (a, b) =>
            indexedValue(score.get(a)) - indexedValue(score.get(b)) ||
            indexedValue(positions.get(a)) - indexedValue(positions.get(b)) ||
            compareLayoutIds(a, b),
        );
        let previous = -1;
        group.forEach((id, at) => {
          const slot = Math.max(
            previous + 1,
            Math.min(width - group.length + at, Math.max(at, indexedValue(score.get(id)))),
          );
          positions.set(id, slot);
          previous = slot;
        });
      }
      const next = quality();
      if (better(next, bestQuality)) {
        best = new Map(positions);
        bestQuality = next;
      }
    }
    const firstSlots = new Map<number, number>();
    for (const id of members) {
      const band = bands.get(id) ?? 0;
      firstSlots.set(band, Math.min(firstSlots.get(band) ?? Infinity, indexedValue(best.get(id))));
    }
    let offset = Math.max(
      0,
      ...[...firstSlots].map(([band, first]) => (nextFree.get(band) ?? 0) - first),
    );
    while (
      members.some((id) =>
        occupied.get(bands.get(id) ?? 0)?.has(offset + indexedValue(best.get(id))),
      )
    )
      offset++;
    for (const id of members) {
      const band = bands.get(id) ?? 0,
        slot = offset + indexedValue(best.get(id)),
        used = occupied.get(band) ?? new Set<number>();
      result.set(id, slot);
      used.add(slot);
      occupied.set(band, used);
    }
    for (const band of firstSlots.keys()) {
      let slot = nextFree.get(band) ?? 0;
      while (indexedValue(occupied.get(band)).has(slot)) slot++;
      nextFree.set(band, slot);
    }
  }
  return result;
}

/** Categorical bands remain fixed; topology only chooses peer order and shared alignment slots. */
export function alignedBandCells(
  context: TypedLayoutContext,
  band: (node: TypedLayoutNode) => number,
  axis: "right" | "down" = "right",
  arcs: readonly LayoutArc[] = context.edges,
): TypedLayoutCell[] {
  const bands = new Map(context.nodes.map((node) => [node.id, band(node)]));
  const tracks = alignedTracks(
    context.nodes.map((node) => node.id),
    bands,
    arcs,
    { flexible: flexibleLinks(context.edges) },
  );
  return [...context.nodes]
    .sort((a, b) => compareLayoutIds(a.id, b.id))
    .map((node) => ({
      id: node.id,
      column:
        axis === "right" ? indexedValue(bands.get(node.id)) : indexedValue(tracks.get(node.id)),
      row: axis === "right" ? indexedValue(tracks.get(node.id)) : indexedValue(bands.get(node.id)),
    }));
}

export function alignedMatrixCells(
  context: TypedLayoutContext,
  column: (node: TypedLayoutNode) => number,
  row: (node: TypedLayoutNode) => number,
  arcs: readonly LayoutArc[] = context.edges,
): TypedLayoutCell[] {
  const columns = new Map(context.nodes.map((node) => [node.id, column(node)])),
    rows = new Map(context.nodes.map((node) => [node.id, row(node)]));
  const flexible = flexibleLinks(context.edges).filter(
    ({ source, target }) => rows.get(source) === rows.get(target),
  );
  const seed = alignedTracks(
    context.nodes.map((node) => node.id),
    columns,
    arcs,
    { flexible },
  );
  const groups = new Map<number, string[]>(),
    groupedArcs = new Map<number, LayoutArc[]>(),
    groupedFlexible = new Map<number, LayoutArc[]>();
  for (const node of context.nodes) {
    const key = indexedValue(rows.get(node.id)),
      group = groups.get(key) ?? [];
    group.push(node.id);
    groups.set(key, group);
  }
  for (const arc of arcs)
    if (rows.has(arc.source) && rows.get(arc.source) === rows.get(arc.target)) {
      const key = indexedValue(rows.get(arc.source)),
        list = groupedArcs.get(key) ?? [];
      list.push(arc);
      groupedArcs.set(key, list);
    }
  for (const arc of flexible) {
    const row = rows.get(arc.source);
    if (row === undefined) continue;
    const list = groupedFlexible.get(row) ?? [];
    list.push(arc);
    groupedFlexible.set(row, list);
  }
  const order = new Map<string, number>();
  for (const [key, ids] of groups)
    for (const [id, slot] of alignedTracks(ids, columns, groupedArcs.get(key) ?? [], {
      seed,
      flexible: groupedFlexible.get(key) ?? [],
    }))
      order.set(id, slot);
  return [...context.nodes]
    .sort((a, b) => compareLayoutIds(a.id, b.id))
    .map((node) => ({
      id: node.id,
      column: indexedValue(columns.get(node.id)),
      row: indexedValue(rows.get(node.id)),
      order: indexedValue(order.get(node.id)),
    }));
}

/** Attach context through actual visible relationships in linear graph passes, never by title or proximity. */
export function attachedColumns(
  context: TypedLayoutContext,
  anchors: ReadonlyMap<string, number>,
  accepts: (edge: TypedLayoutEdge) => boolean,
  fallback: number,
): Map<string, number> {
  const neighbors = new Map(context.nodes.map((node) => [node.id, new Set<string>()]));
  for (const edge of context.edges)
    if (accepts(edge) && neighbors.has(edge.source) && neighbors.has(edge.target)) {
      indexedValue(neighbors.get(edge.source)).add(edge.target);
      indexedValue(neighbors.get(edge.target)).add(edge.source);
    }
  const distance = new Map([...anchors.keys()].map((id) => [id, 0])),
    queue = [...anchors.keys()].sort(compareLayoutIds);
  for (const id of queue)
    for (const other of neighbors.get(id) ?? [])
      if (!distance.has(other)) {
        distance.set(other, indexedValue(distance.get(id)) + 1);
        queue.push(other);
      }
  const columns = new Map(anchors);
  for (const id of queue)
    if (!columns.has(id))
      columns.set(
        id,
        median(
          [...indexedValue(neighbors.get(id))]
            .filter((other) => indexedValue(distance.get(other)) < indexedValue(distance.get(id)))
            .map((other) => indexedValue(columns.get(other))),
          fallback,
        ),
      );
  for (const node of context.nodes) if (!columns.has(node.id)) columns.set(node.id, fallback);
  return columns;
}

/** Common v4 behavior has a domain only when visible allocation/realization records support it. */
export function explicitDomains(context: TypedLayoutContext): Map<string, Set<string>> {
  const nodes = new Map(context.nodes.map((node) => [node.id, node]));
  const direct = (node: TypedLayoutNode): string | undefined => {
    const kind = archimateKind(node);
    if (["businessActor", "businessInterface", "businessObject", "product"].includes(kind ?? ""))
      return "business";
    if (["applicationComponent", "applicationInterface", "dataObject"].includes(kind ?? ""))
      return "application";
    if (
      [
        "node",
        "device",
        "systemSoftware",
        "technologyInterface",
        "communicationNetwork",
        "distributionNetwork",
        "equipment",
        "facility",
        "artifact",
        "material",
      ].includes(kind ?? "")
    )
      return "technology";
  };
  const domains = new Map(
    context.nodes.map((node) => {
      const domain = direct(node);
      return [node.id, new Set<string>(domain ? [domain] : [])];
    }),
  );
  const followers = new Map(context.nodes.map((node) => [node.id, new Set<string>()]));
  for (const edge of context.edges) {
    const source = archimateKind(nodes.get(edge.source)),
      target = archimateKind(nodes.get(edge.target));
    if (
      (archimateEdge(edge, "assignment") &&
        (target === "role" ||
          (source === "role" && behaviorKinds.has(target ?? "")) ||
          (target === "service" &&
            ["businessInterface", "applicationInterface", "technologyInterface"].includes(
              source ?? "",
            )))) ||
      (archimateEdge(edge, "realization") &&
        ["process", "function"].includes(source ?? "") &&
        target === "service")
    )
      followers.get(edge.source)?.add(edge.target);
  }
  const queue = context.nodes
    .filter((node) => layoutValue(domains, node.id).size)
    .map((node) => node.id);
  for (const id of queue) {
    for (const next of followers.get(id) ?? []) {
      const target = layoutValue(domains, next);
      let changed = false;
      for (const domain of layoutValue(domains, id))
        if (!target.has(domain)) {
          target.add(domain);
          changed = true;
        }
      if (changed) queue.push(next);
    }
  }
  return domains;
}
