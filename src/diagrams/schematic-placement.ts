import ELK from "elkjs/lib/elk.bundled.js";
import type { ElkNode } from "elkjs/lib/elk-api.js";
import { resolveConnectionPreferences } from "./connection-preferences.js";
import type { Bounds, LayoutDirection, Point } from "./contracts.js";
import { orientFlexibleHierarchyEdges } from "./hierarchy-flexible-edges.js";
import { horizontalLayout, layoutPrimary, orientLayoutPosition } from "./layout-direction.js";
import { inflate, overlaps, SchematicSpatialIndex, schematicRound } from "./schematic-geometry.js";
import type { SchematicLayoutOptions } from "./schematic-layout.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const across = (point: Point, direction: LayoutDirection) =>
  horizontalLayout(direction) ? point.y : point.x;

/** Cycles are condensed, keeping a cyclic hierarchy in one row rather than inventing ownership. */
function rankComponents(ids: readonly string[], pairs: readonly [string, string][]) {
  const outgoing = new Map(ids.map((id) => [id, new Set<string>()]));
  const incoming = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const [from, to] of pairs)
    if (from !== to && outgoing.has(from) && outgoing.has(to)) {
      outgoing.get(from)!.add(to);
      incoming.get(to)!.add(from);
    }
  const seen = new Set<string>(),
    finished: string[] = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    const stack: { id: string; done: boolean }[] = [{ id: start, done: false }];
    while (stack.length) {
      const current = stack.pop()!;
      if (current.done) {
        finished.push(current.id);
        continue;
      }
      if (seen.has(current.id)) continue;
      seen.add(current.id);
      stack.push({ id: current.id, done: true });
      for (const id of outgoing.get(current.id)!)
        if (!seen.has(id)) stack.push({ id, done: false });
    }
  }
  const groupOf = new Map<string, number>(),
    groups: string[][] = [];
  for (const start of finished.reverse()) {
    if (groupOf.has(start)) continue;
    const group: string[] = [],
      stack = [start];
    groupOf.set(start, groups.length);
    while (stack.length) {
      const id = stack.pop()!;
      group.push(id);
      for (const previous of incoming.get(id)!)
        if (!groupOf.has(previous)) {
          groupOf.set(previous, groups.length);
          stack.push(previous);
        }
    }
    groups.push(group);
  }
  const edges = groups.map(() => new Set<number>()),
    indegrees = groups.map(() => 0),
    depth = groups.map(() => 0);
  for (const [from, targets] of outgoing)
    for (const to of targets) {
      const a = groupOf.get(from)!,
        b = groupOf.get(to)!;
      if (a !== b && !edges[a].has(b)) {
        edges[a].add(b);
        indegrees[b]++;
      }
    }
  const queue = indegrees.flatMap((count, index) => (count === 0 ? [index] : []));
  for (let i = 0; i < queue.length; i++)
    for (const child of edges[queue[i]]) {
      depth[child] = Math.max(depth[child], depth[queue[i]] + 1);
      if (--indegrees[child] === 0) queue.push(child);
    }
  return { groups, levels: new Map(ids.map((id) => [id, depth[groupOf.get(id)!]])) };
}

/** An association can refine order inside a band without redefining the band's meaning. */
function flexiblePlacementPairs(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  hard: readonly [string, string][],
): [string, string][] {
  const bandOf = new Map<string, string>(),
    members = new Map<string, string[]>();
  for (const {
    occurrence: { id },
    band,
  } of nodes) {
    bandOf.set(id, band.id);
    const ids = members.get(band.id) ?? [];
    ids.push(id);
    members.set(band.id, ids);
  }
  const byBand = new Map<string, { source: string; target: string }[]>();
  for (const {
    occurrence: { sourceOccurrenceId: source, targetOccurrenceId: target },
    flexibleHierarchy,
    role,
  } of edges) {
    if (!flexibleHierarchy || role.role !== "association" || source === target) continue;
    const band = bandOf.get(source);
    if (band === undefined || band !== bandOf.get(target)) continue;
    const pairs = byBand.get(band) ?? [];
    pairs.push({ source, target });
    byBand.set(band, pairs);
  }
  if (!byBand.size) return [];
  const hardByBand = new Map<string, [string, string][]>();
  for (const pair of hard) {
    const [source, target] = pair,
      band = bandOf.get(source);
    if (band === undefined || band !== bandOf.get(target) || !byBand.has(band)) continue;
    const pairs = hardByBand.get(band) ?? [];
    pairs.push(pair);
    hardByBand.set(band, pairs);
  }
  const result: [string, string][] = [];
  for (const [band, pairs] of byBand) {
    const ids = members.get(band);
    if (!ids) continue;
    const { groups, levels } = rankComponents(ids, hardByBand.get(band) ?? []);
    const representatives = new Map<string, string>();
    const components = groups.map((group) => {
      const id = group.reduce((first, next) => (compare(first, next) <= 0 ? first : next));
      group.forEach((member) => representatives.set(member, id));
      return { id, hardRank: levels.get(id) ?? 0 };
    });
    const links = pairs.flatMap(({ source, target }) => {
      const from = representatives.get(source),
        to = representatives.get(target);
      return from !== undefined && to !== undefined && from !== to
        ? [{ source: from, target: to }]
        : [];
    });
    for (const { source, target } of orientFlexibleHierarchyEdges({ components, edges: links }))
      result.push([source, target]);
  }
  return result;
}

export interface SchematicPlacementResult {
  nodes: Record<string, Bounds>;
  warnings: string[];
  elkUsed: boolean;
}

export async function arrangeSchematicNodes(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  selected: ReadonlySet<string>,
  protectedIds: ReadonlySet<string>,
  options: SchematicLayoutOptions,
  protectedCorridors: readonly Bounds[] = [],
): Promise<SchematicPlacementResult> {
  const warnings: string[] = [];
  const distances = resolveConnectionPreferences(undefined, options);
  const candidates = nodes.filter((node) => selected.has(node.occurrence.id));
  const normal = candidates.filter((node) => !node.band.annotation);
  if (!candidates.length) return { nodes: {}, warnings, elkUsed: false };
  const ids = new Set(normal.map((node) => node.occurrence.id));
  const hierarchy: [string, string][] = edges
    .filter((edge) => edge.role.role === "hierarchy")
    .flatMap((edge) => {
      const { sourceOccurrenceId: source, targetOccurrenceId: target } = edge.occurrence;
      if (source === target || !ids.has(source) || !ids.has(target)) return [];
      return [edge.role.direction === "reverse" ? [target, source] : [source, target]] as [
        string,
        string,
      ][];
    });
  const direction = options.direction;
  const horizontal = horizontalLayout(direction);
  if (candidates.every((node) => protectedIds.has(node.occurrence.id))) {
    const fixedById = new Map(candidates.map((node) => [node.occurrence.id, node.envelope]));
    if (
      hierarchy.some(
        ([from, to]) =>
          layoutPrimary(fixedById.get(from)!, direction) >=
          layoutPrimary(fixedById.get(to)!, direction),
      )
    ) {
      warnings.push(
        "Fixed positions contradict the requested hierarchy direction. Pins and preserved manual routes take priority.",
      );
    }
    const fixed = new SchematicSpatialIndex<Bounds>();
    let collision = false;
    for (const node of nodes) {
      if (
        fixed
          .query(inflate(node.envelope, distances.minimumNodeDistance))
          .some((other) => overlaps(inflate(node.envelope, distances.minimumNodeDistance), other))
      )
        collision = true;
      fixed.add(node.envelope);
    }
    if (collision)
      warnings.push(
        "Some pinned or unselected node envelopes are closer than the requested minimum node gap. Their positions are preserved; connected routes may have no clear path.",
      );
    return { nodes: {}, warnings, elkUsed: false };
  }
  const gap = distances.minimumNodeDistance;
  const rankGap = Math.max(
    gap,
    options.spacing,
    distances.connectionRouting === "perpendicular"
      ? distances.minimumNodeEdgeDistance * 2 + distances.minimumEdgeDistance
      : 0,
  );
  const placementPairs = [...hierarchy, ...flexiblePlacementPairs(normal, edges, hierarchy)];
  const elk = new ELK();
  let placed: ElkNode;
  try {
    placed = await elk.layout({
      id: "schematic-root",
      layoutOptions: {
        // ELK establishes sibling order; the envelope-aware placement below owns
        // reversal so physical node sizes, port sides and pinned nodes stay intact.
        "elk.algorithm": "layered",
        "elk.direction": horizontal ? "RIGHT" : "DOWN",
        "elk.randomSeed": "1",
        "elk.spacing.nodeNode": String(gap),
        "elk.layered.spacing.nodeNodeBetweenLayers": String(rankGap + 24),
        "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
        "elk.layered.crossingMinimization.forceNodeModelOrder": "false",
        "elk.padding": "[top=0,left=0,bottom=0,right=0]",
      },
      children: normal.map((node) => ({
        id: node.occurrence.id,
        width: node.envelope.width,
        height: node.envelope.height,
      })),
      edges: placementPairs.map(([source, target], index) => ({
        id: `hierarchy-${index}`,
        sources: [source],
        targets: [target],
      })),
    });
  } finally {
    // elk.bundled uses an in-process worker shim with no terminate method.
    // Browser cancellation terminates our surrounding Schematic worker instead.
    const worker = (elk as unknown as { worker?: { worker?: { terminate?: () => void } } }).worker
      ?.worker;
    if (typeof worker?.terminate === "function") elk.terminateWorker();
  }
  const elkNodes = new Map(placed.children?.map((node) => [node.id, node]) ?? []);
  const bands = new Map<string, SchematicNode[]>();
  for (const node of normal) {
    const group = bands.get(node.band.id) ?? [];
    group.push(node);
    bands.set(node.band.id, group);
  }
  const bandOf = new Map(normal.map((node) => [node.occurrence.id, node.band.id]));
  const bandOrder = (a: string, b: string) =>
    Math.min(...bands.get(a)!.map((node) => node.band.order)) -
      Math.min(...bands.get(b)!.map((node) => node.band.order)) || compare(a, b);
  const bandEdges = new Map([...bands.keys()].map((id) => [id, new Set<string>()]));
  const indegree = new Map([...bands.keys()].map((id) => [id, 0]));
  for (const [source, target] of hierarchy) {
    const a = bandOf.get(source)!,
      b = bandOf.get(target)!;
    if (a !== b && !bandEdges.get(a)!.has(b)) {
      bandEdges.get(a)!.add(b);
      indegree.set(b, indegree.get(b)! + 1);
    }
  }
  const ordered: string[] = [],
    available = [...bands.keys()].filter((id) => indegree.get(id) === 0).sort(bandOrder);
  while (available.length) {
    const id = available.shift()!;
    ordered.push(id);
    for (const next of bandEdges.get(id)!) {
      indegree.set(next, indegree.get(next)! - 1);
      if (indegree.get(next) === 0) {
        available.push(next);
        available.sort(bandOrder);
      }
    }
  }
  if (ordered.length < bands.size) {
    warnings.push(
      "Hierarchy cycles cross presentation bands; cyclic bands use stable vocabulary order.",
    );
    ordered.push(...[...bands.keys()].filter((id) => !ordered.includes(id)).sort(bandOrder));
  }
  const rows: { band: number; nodes: SchematicNode[]; breadth: number; depth: number }[] = [];
  ordered.forEach((band, bandIndex) => {
    const group = bands.get(band)!,
      { levels: rank } = rankComponents(
        group.map((node) => node.occurrence.id),
        placementPairs,
      );
    const groups = new Map<number, SchematicNode[]>();
    for (const node of group) {
      const level = rank.get(node.occurrence.id)!;
      const row = groups.get(level) ?? [];
      row.push(node);
      groups.set(level, row);
    }
    for (const [, row] of [...groups].sort(([a], [b]) => a - b)) {
      row.sort((a, b) => {
        const orderA = a.hint?.order,
          orderB = b.hint?.order;
        if (orderA !== undefined || orderB !== undefined) {
          const delta = (orderA ?? 0) - (orderB ?? 0);
          if (delta) return delta;
        }
        const pointA = elkNodes.get(a.occurrence.id),
          pointB = elkNodes.get(b.occurrence.id);
        return (
          across({ x: pointA?.x ?? 0, y: pointA?.y ?? 0 }, direction) -
            across({ x: pointB?.x ?? 0, y: pointB?.y ?? 0 }, direction) ||
          compare(a.occurrence.id, b.occurrence.id)
        );
      });
      rows.push({
        band: bandIndex,
        nodes: row,
        breadth:
          row.reduce(
            (sum, node) => sum + (horizontal ? node.envelope.height : node.envelope.width),
            0,
          ) +
          Math.max(0, row.length - 1) * gap,
        depth: Math.max(
          ...row.map((node) => (horizontal ? node.envelope.width : node.envelope.height)),
        ),
      });
    }
  });
  const widest = Math.max(0, ...rows.map((row) => row.breadth));
  const stagger = Math.min(220, Math.max(100, widest / 3));
  const desired = new Map<string, Point>();
  const loopCount = new Map<string, number>();
  for (const {
    occurrence: { sourceOccurrenceId, targetOccurrenceId },
  } of edges) {
    if (sourceOccurrenceId === targetOccurrenceId)
      loopCount.set(sourceOccurrenceId, (loopCount.get(sourceOccurrenceId) ?? 0) + 1);
  }
  let depth = 0;
  for (const row of rows) {
    let breadth =
      (widest - row.breadth) / 2 +
      (options.arrangement === "staggered"
        ? row.band % 3 === 0
          ? stagger
          : row.band % 3 === 1
            ? stagger / 2
            : 0
        : 0);
    let loops = 0;
    for (const node of row.nodes) {
      desired.set(
        node.occurrence.id,
        horizontal ? { x: depth, y: breadth } : { x: breadth, y: depth },
      );
      breadth += (horizontal ? node.envelope.height : node.envelope.width) + gap;
      loops += loopCount.get(node.occurrence.id) ?? 0;
    }
    depth += row.depth + rankGap + 28 + Math.min(160, loops * 12);
  }
  const extentRight = Math.max(
    0,
    ...normal.map((node) => (desired.get(node.occurrence.id)?.x ?? 0) + node.envelope.width),
  );
  let annotationY = 0;
  for (const node of candidates.filter((node) => node.band.annotation)) {
    desired.set(node.occurrence.id, { x: extentRight + gap * 2, y: annotationY });
    annotationY += node.envelope.height + gap;
  }
  for (const node of candidates)
    desired.set(
      node.occurrence.id,
      orientLayoutPosition(desired.get(node.occurrence.id)!, node.envelope, direction),
    );
  const minDesiredX = Math.min(...[...desired.values()].map((point) => point.x));
  const minDesiredY = Math.min(...[...desired.values()].map((point) => point.y));
  const origin = {
    x: Math.min(...candidates.map((node) => node.envelope.x)),
    y: Math.min(...candidates.map((node) => node.envelope.y)),
  };
  const occupied = new SchematicSpatialIndex<Bounds & { id: string }>();
  const fixed = nodes.filter(
    (node) => !selected.has(node.occurrence.id) || protectedIds.has(node.occurrence.id),
  );
  for (const node of fixed) occupied.add({ ...node.envelope, id: node.occurrence.id });
  let fixedOverlap = false;
  for (const node of fixed)
    if (
      occupied
        .query(inflate(node.envelope, gap))
        .some(
          (other) =>
            other.id !== node.occurrence.id && overlaps(inflate(node.envelope, gap), other),
        )
    )
      fixedOverlap = true;
  if (fixedOverlap)
    warnings.push(
      "Some pinned or unselected node envelopes are closer than the requested minimum node gap. Their positions are preserved; connected routes may have no clear path.",
    );
  protectedCorridors.forEach((corridor, index) =>
    occupied.add({ ...corridor, id: `protected-route-${index}` }),
  );
  const result: Record<string, Bounds> = {};
  const movedEnvelopes = new Map<string, Bounds>();
  for (const node of candidates) {
    const id = node.occurrence.id;
    if (protectedIds.has(id)) {
      movedEnvelopes.set(id, node.envelope);
      continue;
    }
    const proposal = desired.get(id)!;
    const envelope = {
      ...node.envelope,
      x: origin.x + proposal.x - minDesiredX,
      y: origin.y + proposal.y - minDesiredY,
    };
    let attempts = 0;
    while (attempts++ <= nodes.length) {
      const collisions = occupied
        .query(inflate(envelope, gap))
        .filter((other) => overlaps(inflate(envelope, gap), other));
      if (!collisions.length) break;
      if (!horizontal)
        envelope.x = Math.max(...collisions.map((other) => other.x + other.width)) + gap;
      else envelope.y = Math.max(...collisions.map((other) => other.y + other.height)) + gap;
    }
    if (Math.abs(envelope.x) > 999_000 || Math.abs(envelope.y) > 999_000) {
      warnings.push(
        `Node ${id} has no free placement inside the coordinate limits; its position was preserved.`,
      );
      occupied.add({ ...node.envelope, id });
      continue;
    }
    occupied.add({ ...envelope, id });
    movedEnvelopes.set(id, envelope);
    const bounds = {
      x: schematicRound(envelope.x - (node.envelope.x - node.occurrence.x)),
      y: schematicRound(envelope.y - (node.envelope.y - node.occurrence.y)),
      width: node.occurrence.width,
      height: node.occurrence.height,
    };
    if (bounds.x !== node.occurrence.x || bounds.y !== node.occurrence.y) result[id] = bounds;
  }
  if (
    hierarchy.some(([from, to]) => {
      const a = movedEnvelopes.get(from),
        b = movedEnvelopes.get(to);
      return (
        a &&
        b &&
        (protectedIds.has(from) || protectedIds.has(to)) &&
        layoutPrimary(a, direction) >= layoutPrimary(b, direction)
      );
    })
  )
    warnings.push(
      "Fixed positions contradict the requested hierarchy direction. Pins and preserved manual routes take priority.",
    );
  return { nodes: result, warnings, elkUsed: true };
}
