import { containerNodeAppearance } from "../../../container-node-appearance.js";
import { containerFacts } from "../../../container-presentation.js";
import { type Bounds, DomainError } from "../../../contracts.js";
import { groupEncloses, type LayoutGroups } from "../../../layout-groups.js";
import { entityCaption } from "../../../projections.js";
import type { TypedLayoutContext } from "../../../typed-layout/contracts.js";
import { compareLayoutIds, layoutValue } from "../../../typed-layout/graph.js";
import { archimateKind } from "./shared.js";

function conflict(message: string): never {
  throw new DomainError("LAYOUT_FIX_CONFLICT", message);
}

type Tile = { id: string; bounds: Bounds; children: Tile[] };

/** Grid cells grow to the largest sibling; no label or child is shrunk to fit. */
function grid(tiles: Tile[], gap: number) {
  const columns = Math.ceil(Math.sqrt(tiles.length));
  const width = Math.max(...tiles.map((tile) => tile.bounds.width));
  const height = Math.max(...tiles.map((tile) => tile.bounds.height));
  tiles.forEach((tile, i) => {
    tile.bounds = {
      x: (i % columns) * (width + gap),
      y: Math.floor(i / columns) * (height + gap),
      width,
      height,
    };
  });
  return {
    width: columns * (width + gap) - gap,
    height: Math.ceil(tiles.length / columns) * (height + gap) - gap,
  };
}

/** Only renderer-supported membership may become implicit. Reject ambiguous
 * appearance pairing rather than nesting under an arbitrary copy of an owner. */
export function selectionTiles(context: TypedLayoutContext, ids: string[], capabilities: boolean) {
  const { document, profile, view } = context;
  const nodes = new Map(context.nodes.map((n) => [n.id, n]));
  const selected = ids.map((id) => layoutValue(nodes, id));
  if (capabilities && selected.some((n) => archimateKind(n) !== "capability"))
    conflict("Select only capabilities for the tile grid.");
  const appearances = new Map<string, string>();
  for (const node of context.nodes) {
    const key = node.entity.id;
    appearances.set(key, appearances.has(key) ? "" : node.id);
  }
  if (selected.some((n) => !appearances.get(n.entity.id)))
    conflict("Repeated appearances make nesting ambiguous.");
  const { members } = containerFacts(document, profile);
  const scope = new Set(ids),
    owners = new Map<string, string>(),
    children = new Map<string, string[]>();
  for (const node of selected) {
    for (const entityId of members.get(node.entity.id) ?? []) {
      const child = appearances.get(entityId);
      if (child === undefined || !scope.has(child)) continue;
      if (owners.has(child)) conflict("A selected member has multiple owners.");
      owners.set(child, node.id);
      const list = children.get(node.id) ?? [];
      list.push(child);
      children.set(node.id, list);
    }
  }
  if (!capabilities && !owners.size) conflict("No supported ownership among selected occurrences.");
  const gap = view.layout?.minimumNodeDistance ?? 40;
  const order = (a: string, b: string) =>
    view.nodes[a].y - view.nodes[b].y ||
    view.nodes[a].x - view.nodes[b].x ||
    compareLayoutIds(a, b);
  const build = (id: string, depth: number): Tile => {
    if (depth > 3) conflict("Nesting is limited to three levels.");
    const node = layoutValue(nodes, id);
    const { width, height } = node.occurrence;
    const tile: Tile = { id, bounds: { x: 0, y: 0, width, height }, children: [] };
    const members = children.get(id);
    if (!members) return tile;
    tile.children = members.sort(order).map((child) => build(child, depth + 1));
    const size = grid(tile.children, gap);
    const padding = 16;
    const outerWidth = Math.max(width, size.width + padding * 4);
    const outerHeight = Math.max(height, size.height + padding * 4 + 64);
    const content = containerNodeAppearance(
      node.type,
      outerWidth,
      outerHeight,
      node.entity.properties,
      {
        fallbackSystemId: profile.id,
        populated: true,
        title: entityCaption(node.entity, node.type, document),
      },
    )?.content;
    if (!content) conflict("This owner has no supported container presentation.");
    tile.bounds.width = outerWidth;
    tile.bounds.height = outerHeight;
    for (const child of tile.children) {
      child.bounds.x += content.x + padding;
      child.bounds.y += content.y + padding;
    }
    return tile;
  };
  const roots = ids
    .filter((id) => !owners.has(id))
    .sort(order)
    .map((id) => build(id, 1));
  const placed = new Map<string, Bounds>();
  const place = (tile: Tile, x: number, y: number) => {
    const bounds = { ...tile.bounds, x: x + tile.bounds.x, y: y + tile.bounds.y };
    placed.set(tile.id, bounds);
    for (const child of tile.children) place(child, bounds.x, bounds.y);
  };
  if (!capabilities) {
    for (const tile of roots) {
      const origin = view.nodes[tile.id];
      place(tile, origin.x, origin.y + (origin.height - tile.bounds.height) / 2);
    }
  } else if (roots.length) {
    grid(roots, gap);
    const x = Math.min(...selected.map((n) => n.occurrence.x)),
      y = Math.min(...selected.map((n) => n.occurrence.y));
    for (const tile of roots) place(tile, x, y);
  }
  if (placed.size !== ids.length) conflict("The selected ownership links contain a cycle.");
  return { bounds: Object.fromEntries(placed), children };
}

/** A fix may introduce an enclosure only for the recorded, selected children. */
export function checkEnclosures(
  before: LayoutGroups,
  after: LayoutGroups,
  plan: {
    nodes: Readonly<Record<string, Bounds>>;
    selected: ReadonlySet<string>;
    nested?: ReadonlyMap<string, string[]>;
  },
) {
  const { nodes, selected, nested } = plan;
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((id, index) => id === b[index]);
  for (const [id, frame] of after.groups) {
    if (before.groups.has(id)) continue;
    const expected = nested?.get(id);
    if (
      !expected ||
      expected.length !== frame.directMemberIds.length ||
      !expected.every((member) => frame.directMemberIds.includes(member)) ||
      frame.memberIds.some(
        (member) => !selected.has(member) || !groupEncloses(frame.contentBounds, nodes[member]),
      )
    )
      conflict("Cannot verify the new enclosure against recorded ownership.");
  }
  if (nested && [...nested.keys()].some((id) => !after.groups.has(id)))
    conflict("Not every selected owner can display its members.");
  for (const [id, frame] of before.groups) {
    const next = after.groups.get(id);
    if (
      !next ||
      !same(next.memberIds, frame.memberIds) ||
      !same(next.directMemberIds, frame.directMemberIds) ||
      frame.memberIds.some((member) => !groupEncloses(next.contentBounds, nodes[member]))
    )
      conflict(`Would change membership or overflow container ${id}.`);
  }
}

export function containerBounds(
  view: TypedLayoutContext["view"],
  groups: LayoutGroups,
  options: { ids: string[]; fit: boolean },
) {
  const { ids, fit } = options;
  const frame = groups.groups.get(ids[0]);
  if (ids.length !== 1 || !frame?.directMemberIds.length)
    return conflict("Select one existing populated container.");
  const members = frame.directMemberIds.map((id) => view.nodes[id]);
  const { contentBounds: content, bounds } = frame;
  const padding = 16;
  if (fit) {
    const x = Math.min(...members.map((n) => n.x)) - padding - (content.x - bounds.x);
    const y = Math.min(...members.map((n) => n.y)) - padding - (content.y - bounds.y);
    const right = Math.max(...members.map((n) => n.x + n.width)) + padding;
    const bottom = Math.max(...members.map((n) => n.y + n.height)) + padding;
    return {
      [ids[0]]: {
        x,
        y,
        width: right - x + bounds.x + bounds.width - content.x - content.width,
        height: bottom - y + bounds.y + bounds.height - content.y - content.height,
      },
    };
  }
  const gap = view.layout?.minimumNodeDistance ?? 40;
  let x = content.x + padding,
    y = content.y + padding,
    height = 0;
  const changes = new Map<string, Bounds>();
  const columns = Math.ceil(Math.sqrt(members.length));
  for (const n of members.sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (
      height &&
      (x + n.width > content.x + content.width - padding || changes.size % columns === 0)
    ) {
      x = content.x + padding;
      y += height + gap;
      height = 0;
    }
    if (
      x + n.width > content.x + content.width - padding ||
      y + n.height > content.y + content.height - padding
    )
      return conflict("Members do not fit. Enlarge the container before tidying.");
    changes.set(n.id, { x, y, width: n.width, height: n.height });
    x += n.width + gap;
    height = Math.max(height, n.height);
  }
  return Object.fromEntries(changes);
}
