import { DEFAULT_MINIMUM_NODE_EDGE_DISTANCE } from "./connection-preferences.js";
import type { Bounds, LayoutDirection, Point } from "./contracts.js";
import { horizontalLayout, layoutPrimary } from "./layout-direction.js";
import type { SchematicEndpoint, SchematicEndpointWork } from "./schematic-endpoints.js";
import { schematicRound, simplifyOrthogonal } from "./schematic-geometry.js";
import { schematicSharingKey } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import type { SchematicWorkBudget } from "./schematic-work-budget.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
type Direction = LayoutDirection;

/**
 * Dense, fully movable views can reserve a separate routing band for each node.
 * Keep the semantic rank axis exactly as placed; expand only the cross axis.
 * Rank peers (including hierarchy cycles) therefore retain the same depth.
 */
export function spreadSchematicChannels(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  spacing: number,
  direction: Direction,
  minimumEdgeDistance = 6,
  clearance = DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
): Record<string, Bounds> | undefined {
  if (!nodes.length) return {};
  const laneGap = Math.max(6, minimumEdgeDistance);
  const horizontal = horizontalLayout(direction);
  const groups = new Map(nodes.map((node) => [node.occurrence.id, new Set<string>()]));
  for (const { occurrence, relationship, groupingTitle } of edges)
    for (const end of ["source", "target"] as const) {
      groups
        .get(end === "source" ? occurrence.sourceOccurrenceId : occurrence.targetOccurrenceId)
        ?.add(
          JSON.stringify([
            end,
            occurrence.id,
            relationship.type,
            groupingTitle ?? relationship.label ?? "",
            end === "source" ? relationship.sourcePortId : relationship.targetPortId,
          ]),
        );
    }
  const rank = (node: SchematicNode) => layoutPrimary(node.envelope, direction);
  const across = (node: SchematicNode) => (horizontal ? node.envelope.y : node.envelope.x);
  // ELK's sibling order can change after applying new routes. A canonical order
  // makes a repeated arrangement a no-op, while explicit user order wins.
  const sorted = [...nodes].sort(
    (a, b) =>
      Number(!!a.band.annotation) - Number(!!b.band.annotation) ||
      rank(a) - rank(b) ||
      (a.hint?.order ?? 0) - (b.hint?.order ?? 0) ||
      compare(a.occurrence.id, b.occurrence.id),
  );
  const margin = (node: SchematicNode) =>
    clearance + laneGap * ((groups.get(node.occurrence.id)?.size ?? 0) + 1);
  let origin = Infinity;
  for (const node of nodes) origin = Math.min(origin, across(node));
  // The node-envelope origin, not the outer routing margin, is the anchor. This
  // prevents each rerun from translating the whole view by another margin.
  let cursor = origin - margin(sorted[0]);
  const result: Record<string, Bounds> = {};
  const limit = 1_000_000 - clearance - laneGap * (edges.length + 3);
  for (const node of sorted) {
    const padding = margin(node),
      position = cursor + padding;
    const bounds = {
      ...node.occurrence,
      x: horizontal
        ? node.occurrence.x
        : schematicRound(position - (node.envelope.x - node.occurrence.x)),
      y: horizontal
        ? schematicRound(position - (node.envelope.y - node.occurrence.y))
        : node.occurrence.y,
    };
    const envelope = {
      ...node.envelope,
      x: node.envelope.x + bounds.x - node.occurrence.x,
      y: node.envelope.y + bounds.y - node.occurrence.y,
    };
    // Isolated nodes never reach a route validator; validate their bounds here
    // too, including enough headroom for the outer six-unit edge tracks.
    if (
      [
        envelope.x - padding,
        envelope.y - padding,
        envelope.x + envelope.width + padding,
        envelope.y + envelope.height + padding,
      ].some((value) => !Number.isFinite(value) || Math.abs(value) > limit)
    )
      return;
    result[node.occurrence.id] = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
    cursor =
      position +
      (horizontal ? node.envelope.height : node.envelope.width) +
      padding +
      Math.max(24, spacing);
  }
  return result;
}

/**
 * Share a clear cross-axis row across ranks while preserving every primary
 * coordinate. Canonical peer order makes the result stable after Apply.
 */
export function packSchematicChannels(
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
  spacing: number,
  direction: Direction,
  minimumEdgeDistance = 6,
  clearance = DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
): Record<string, Bounds> | undefined {
  if (!nodes.length) return {};
  const laneGap = Math.max(6, minimumEdgeDistance);
  const horizontal = horizontalLayout(direction);
  const groups = new Map(nodes.map((node) => [node.occurrence.id, new Set<string>()]));
  for (const { occurrence, relationship, groupingTitle } of edges)
    for (const end of ["source", "target"] as const) {
      groups
        .get(end === "source" ? occurrence.sourceOccurrenceId : occurrence.targetOccurrenceId)
        ?.add(
          JSON.stringify([
            end,
            occurrence.id,
            relationship.type,
            groupingTitle ?? relationship.label ?? "",
            end === "source" ? relationship.sourcePortId : relationship.targetPortId,
          ]),
        );
    }
  // Rank identity belongs to the node placement; different port-label widths
  // must not turn peers at one semantic depth into separate packed columns.
  const primary = (node: SchematicNode) => layoutPrimary(node.occurrence, direction);
  const across = (node: SchematicNode) => (horizontal ? node.envelope.y : node.envelope.x);
  const size = (node: SchematicNode) => (horizontal ? node.envelope.height : node.envelope.width);
  const ranks = new Map<number, SchematicNode[]>(),
    annotations: SchematicNode[] = [];
  const peerOrder = (a: SchematicNode, b: SchematicNode) =>
    (a.hint?.order ?? 0) - (b.hint?.order ?? 0) || compare(a.occurrence.id, b.occurrence.id);
  for (const node of nodes) {
    if (node.band.annotation) {
      annotations.push(node);
      continue;
    }
    const peers = ranks.get(primary(node)) ?? [];
    peers.push(node);
    ranks.set(primary(node), peers);
  }
  const rows: SchematicNode[][] = [];
  for (const [, peers] of [...ranks].sort(([a], [b]) => a - b)) {
    for (const [index, node] of peers.sort(peerOrder).entries()) (rows[index] ??= []).push(node);
  }
  for (const node of annotations.sort((a, b) => primary(a) - primary(b) || peerOrder(a, b)))
    rows.push([node]);
  // In Right, a semantic group has at most one above and one below departure.
  // In transposed Down, physical top/bottom body sides both turn into the upper
  // band, so reserve two slots per group there. Final validation remains exact.
  const margin = (row: readonly SchematicNode[]) =>
    clearance +
    laneGap *
      ((horizontal ? 1 : 2) *
        row.reduce((total, node) => total + (groups.get(node.occurrence.id)?.size ?? 0), 0) +
        2);
  let origin = Infinity;
  for (const node of nodes) origin = Math.min(origin, across(node));
  let cursor = origin - margin(rows[0]);
  const result: Record<string, Bounds> = {},
    limit = 1_000_000 - clearance - laneGap * (edges.length + 3);
  for (const row of rows) {
    const padding = margin(row),
      position = cursor + padding;
    let height = 0;
    for (const node of row) {
      const bounds = {
        x: horizontal
          ? node.occurrence.x
          : schematicRound(position - (node.envelope.x - node.occurrence.x)),
        y: horizontal
          ? schematicRound(position - (node.envelope.y - node.occurrence.y))
          : node.occurrence.y,
        width: node.occurrence.width,
        height: node.occurrence.height,
      };
      const envelope = {
        ...node.envelope,
        x: node.envelope.x + bounds.x - node.occurrence.x,
        y: node.envelope.y + bounds.y - node.occurrence.y,
      };
      if (
        [
          envelope.x - padding,
          envelope.y - padding,
          envelope.x + envelope.width + padding,
          envelope.y + envelope.height + padding,
        ].some((value) => !Number.isFinite(value) || Math.abs(value) > limit)
      )
        return;
      result[node.occurrence.id] = bounds;
      height = Math.max(height, size(node));
    }
    cursor = position + height + padding + Math.max(24, spacing);
  }
  return result;
}

interface EndpointGroup {
  key: string;
  node: SchematicNode;
  side: SchematicEndpoint["side"];
  portId?: string;
  members: SchematicEndpoint[];
  original: Point;
}
interface ChannelPaths {
  paths: Map<string, Point[]>;
  groups: number;
  tracks: number;
}
export interface SchematicChannelOptions {
  minimumNodeEdgeDistance?: number;
  minimumEdgeDistance?: number;
  packedRows?: boolean;
  compactTracks?: boolean;
  workBudget?: SchematicWorkBudget;
}

function channelPaths(
  work: readonly SchematicEndpointWork[],
  nodes: ReadonlyMap<string, SchematicNode>,
  options: SchematicChannelOptions,
): ChannelPaths | undefined {
  const laneGap = Math.max(6, options.minimumEdgeDistance ?? 6);
  const clearance = options.minimumNodeEdgeDistance ?? DEFAULT_MINIMUM_NODE_EDGE_DISTANCE;
  const groups = new Map<string, EndpointGroup>();
  const byNode = new Map<string, Map<SchematicEndpoint["side"], EndpointGroup[]>>();
  for (const item of work)
    for (const end of ["source", "target"] as const) {
      const endpoint = item[end],
        node = nodes.get(endpoint.nodeId)!;
      // Equal semantic keys alone are insufficient: the physical lead and side
      // must also match before the construction can share a terminal channel.
      const key =
        schematicSharingKey(item.edge, end, nodes) +
        JSON.stringify([
          item.edge.occurrence.id,
          endpoint.side,
          endpoint.portId ?? null,
          endpoint.lead,
        ]);
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          node,
          side: endpoint.side,
          portId: endpoint.portId,
          members: [],
          original: { ...endpoint.stub },
        };
        groups.set(key, group);
        const sides =
          byNode.get(endpoint.nodeId) ?? new Map<SchematicEndpoint["side"], EndpointGroup[]>();
        const list = sides.get(endpoint.side) ?? [];
        list.push(group);
        sides.set(endpoint.side, list);
        byNode.set(endpoint.nodeId, sides);
      }
      group.members.push(endpoint);
    }
  if (options.packedRows) {
    const rows = new Map<number, { top: number; bottom: number; groups: EndpointGroup[] }>();
    for (const node of nodes.values()) {
      const key = schematicRound(node.envelope.y);
      const row = rows.get(key) ?? {
        top: node.envelope.y,
        bottom: node.envelope.y + node.envelope.height,
        groups: [],
      };
      row.top = Math.min(row.top, node.envelope.y);
      row.bottom = Math.max(row.bottom, node.envelope.y + node.envelope.height);
      rows.set(key, row);
    }
    for (const group of groups.values())
      rows.get(schematicRound(group.node.envelope.y))!.groups.push(group);
    const gutterIndex = new Map<EndpointGroup, number>();
    for (const sides of byNode.values())
      for (const [side, list] of sides) {
        if (side !== "left" && side !== "right") continue;
        for (const [index, group] of list
          .sort((a, b) => a.original.y - b.original.y || compare(a.key, b.key))
          .entries())
          gutterIndex.set(group, index);
      }
    for (const row of rows.values()) {
      let above = 0,
        below = 0;
      for (const group of row.groups.sort((a, b) => compare(a.key, b.key))) {
        const y = schematicRound(
          group.side === "bottom"
            ? row.bottom + clearance + laneGap * ++below
            : row.top - clearance - laneGap * ++above,
        );
        for (const endpoint of group.members) {
          if (group.side === "left" || group.side === "right") {
            // Leave a side tab through its own short gutter before crossing a
            // shared row. Every incompatible group gets a separate gutter.
            const x = schematicRound(
              group.side === "left"
                ? group.node.envelope.x - clearance - laneGap * (gutterIndex.get(group)! + 1)
                : group.node.envelope.x +
                    group.node.envelope.width +
                    clearance +
                    laneGap * (gutterIndex.get(group)! + 1),
            );
            const end = { x, y };
            endpoint.lead = [...endpoint.lead, { x, y: endpoint.stub.y }, end];
            endpoint.stub = end;
          } else {
            const end = { x: endpoint.stub.x, y };
            endpoint.lead = [...endpoint.lead, end];
            endpoint.stub = end;
          }
        }
      }
    }
  } else {
    for (const [nodeId, sides] of byNode)
      for (const [side, list] of sides) {
        const node = nodes.get(nodeId)!;
        list.sort((a, b) => a.original.y - b.original.y || compare(a.key, b.key));
        if (side === "top" || side === "bottom") {
          list.sort((a, b) => compare(a.key, b.key));
          for (const [index, group] of list.entries()) {
            const y = schematicRound(
              side === "top"
                ? node.envelope.y - clearance - laneGap * (index + 1)
                : node.envelope.y + node.envelope.height + clearance + laneGap * (index + 1),
            );
            for (const endpoint of group.members) {
              const end = { x: endpoint.stub.x, y };
              endpoint.lead = [...endpoint.lead, end];
              endpoint.stub = end;
            }
          }
        } else {
          const coordinates: number[] = [];
          let previous = -Infinity,
            shift = 0;
          for (const group of list) {
            const y = Math.max(group.original.y, previous + laneGap);
            coordinates.push(y);
            previous = y;
            shift = Math.max(shift, y - group.original.y);
          }
          const familyIndices = new Map<string, number>();
          for (const [index, group] of list.entries()) {
            const y = schematicRound(coordinates[index] - shift / 2);
            if (Math.abs(y - group.original.y) < 0.001) continue;
            const family = group.portId ?? "",
              fan = familyIndices.get(family) ?? 0;
            familyIndices.set(family, fan + 1);
            const x = schematicRound(
              side === "left"
                ? node.envelope.x - clearance - laneGap * (fan + 1)
                : node.envelope.x + node.envelope.width + clearance + laneGap * (fan + 1),
            );
            for (const endpoint of group.members) {
              const end = { x, y };
              endpoint.lead = [...endpoint.lead, { x, y: endpoint.stub.y }, end];
              endpoint.stub = end;
            }
          }
        }
      }
  }
  let left = Infinity,
    right = -Infinity,
    top = Infinity;
  const include = (point: Point) => {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
  };
  for (const item of work)
    for (const point of [...item.source.lead, ...item.target.lead]) include(point);
  for (const node of nodes.values()) {
    include({ x: node.envelope.x - clearance, y: node.envelope.y - clearance });
    include({
      x: node.envelope.x + node.envelope.width + clearance,
      y: node.envelope.y + node.envelope.height + clearance,
    });
  }
  left -= laneGap;
  right += laneGap;
  top -= laneGap;
  const paths = new Map<string, Point[]>();
  const horizontal = (side: SchematicEndpoint["side"]) =>
    side === "left" || side === "right" ? side : undefined;
  const tracks: Record<"left" | "right", { low: number; high: number }[][]> = {
    left: [],
    right: [],
  };
  const allocate = (side: "left" | "right", a: number, b: number): number | undefined => {
    const interval = { low: Math.min(a, b) - laneGap, high: Math.max(a, b) + laneGap };
    for (let index = 0; index < tracks[side].length; index++) {
      let clear = true;
      for (const other of tracks[side][index]) {
        if (options.workBudget && !options.workBudget.consume(1)) return;
        if (interval.low < other.high && interval.high > other.low) {
          clear = false;
          break;
        }
      }
      if (clear) {
        tracks[side][index].push(interval);
        return index + 1;
      }
    }
    tracks[side].push([interval]);
    return tracks[side].length;
  };
  for (const [index, item] of [...work]
    .sort((a, b) => compare(a.edge.occurrence.id, b.edge.occurrence.id))
    .entries()) {
    const sourceSide = horizontal(item.source.side) ?? horizontal(item.target.side) ?? "right";
    const targetSide = horizontal(item.target.side) ?? horizontal(item.source.side) ?? "right";
    const source = item.source.stub,
      target = item.target.stub,
      y = schematicRound(top - laneGap * (index + 1));
    const sourceTrack = options.compactTracks
      ? allocate(sourceSide, source.y, sourceSide === targetSide ? target.y : y)
      : index + 1;
    const targetTrack =
      sourceSide === targetSide
        ? sourceTrack
        : options.compactTracks
          ? allocate(targetSide, target.y, y)
          : index + 1;
    if (sourceTrack === undefined || targetTrack === undefined) return;
    const sx = schematicRound(
      sourceSide === "left" ? left - laneGap * sourceTrack : right + laneGap * sourceTrack,
    );
    const tx = schematicRound(
      targetSide === "left" ? left - laneGap * targetTrack : right + laneGap * targetTrack,
    );
    paths.set(
      item.edge.occurrence.id,
      simplifyOrthogonal(
        sourceSide === targetSide
          ? [source, { x: sx, y: source.y }, { x: sx, y: target.y }, target]
          : [
              source,
              { x: sx, y: source.y },
              { x: sx, y },
              { x: tx, y },
              { x: tx, y: target.y },
              target,
            ],
      ),
    );
  }
  return {
    paths,
    groups: groups.size,
    tracks: options.compactTracks ? tracks.left.length + tracks.right.length : work.length,
  };
}

/** Candidate construction only: every path still passes the authoritative validators. */
export function channelSchematicPaths(
  work: readonly SchematicEndpointWork[],
  nodes: ReadonlyMap<string, SchematicNode>,
  direction: Direction,
  options: SchematicChannelOptions = {},
): ChannelPaths | undefined {
  // Channel construction uses physical terminal sides and works in either
  // horizontal direction. Vertical layouts transpose the same geometry; do not
  // reverse source/target order or reflect named ports with the hierarchy.
  if (horizontalLayout(direction)) return channelPaths(work, nodes, options);
  const point = (value: Point): Point => ({ x: value.y, y: value.x });
  const sides = { left: "top", right: "bottom", top: "left", bottom: "right" } as const;
  const transpose = (value: SchematicEndpoint): SchematicEndpoint => ({
    ...value,
    side: sides[value.side],
    anchor: point(value.anchor),
    stub: point(value.stub),
    lead: value.lead.map(point),
  });
  const transformed = work.map((item) => ({
    ...item,
    source: transpose(item.source),
    target: transpose(item.target),
  }));
  const transformedNodes = new Map(
    [...nodes].map(([id, node]) => [
      id,
      {
        ...node,
        envelope: {
          x: node.envelope.y,
          y: node.envelope.x,
          width: node.envelope.height,
          height: node.envelope.width,
        },
      },
    ]),
  );
  const result = channelPaths(transformed, transformedNodes, options);
  if (!result) return;
  for (let index = 0; index < work.length; index++)
    for (const end of ["source", "target"] as const) {
      work[index][end].lead = transformed[index][end].lead.map(point);
      work[index][end].stub = point(transformed[index][end].stub);
    }
  return {
    groups: result.groups,
    tracks: result.tracks,
    paths: new Map([...result.paths].map(([id, path]) => [id, path.map(point)])),
  };
}
