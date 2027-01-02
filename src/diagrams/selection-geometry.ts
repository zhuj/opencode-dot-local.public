import { type Bounds, DomainError, type Point } from "./contracts.js";
import {
  activeKinds,
  archimateEdge,
  archimateKind,
  behaviorKinds,
  explicitDomains,
  informationKinds,
} from "./packs/archimate/layouts/shared.js";
import { visibleLayoutDirection } from "./typed-layout/availability.js";
import type { TypedLayoutContext } from "./typed-layout/contracts.js";
import { compareLayoutIds, layoutValue } from "./typed-layout/graph.js";

type SelectedNode = { readonly id: string; readonly kind: string; readonly bounds: Bounds };
const DEFAULT_GAP = 40;

export function selectionGeometry(
  context: TypedLayoutContext,
  ids: readonly string[],
  action: "size-peers" | "align-domains" | "straighten-path",
): Record<string, Bounds> {
  const visible = new Map(context.nodes.map((node) => [node.id, node]));
  const nodes = [...new Set(ids)].map((id): SelectedNode => {
    const node = visible.get(id);
    const kind = archimateKind(node);
    if (!node || !kind)
      throw new DomainError(
        "SELECTION_GEOMETRY_NODE",
        `Occurrence ${id} is not a visible ArchiMate node.`,
      );
    const { x, y, width, height } = node.occurrence;
    return { id, kind, bounds: { x, y, width, height } };
  });
  switch (action) {
    case "size-peers":
      return sizePeers(nodes);
    case "align-domains":
      return alignDomains(context, nodes);
    case "straighten-path":
      return straightenPath(context, nodes);
  }
}

function sizePeers(nodes: readonly SelectedNode[]): Record<string, Bounds> {
  const sizes = new Map<string, Pick<Bounds, "width" | "height">>();
  for (const { kind, bounds } of nodes) {
    const size = sizes.get(kind);
    sizes.set(kind, {
      width: Math.max(size?.width ?? 0, bounds.width),
      height: Math.max(size?.height ?? 0, bounds.height),
    });
  }
  return Object.fromEntries(
    nodes.map(({ id, kind, bounds }) => [id, { ...bounds, ...layoutValue(sizes, kind) }]),
  );
}

const bands = ["business", "application", "technology", "shared"] as const;
const aspects = ["passive", "behavior", "active", "other"] as const;
type Aspect = (typeof aspects)[number];

function aspect(kind: string): Aspect {
  if (informationKinds.has(kind) || kind === "product") return "passive";
  if (behaviorKinds.has(kind) || kind === "service") return "behavior";
  if (
    activeKinds.has(kind) ||
    kind.endsWith("Interface") ||
    ["role", "path", "communicationNetwork", "distributionNetwork"].includes(kind)
  )
    return "active";
  // Aspects for the core structure/behavior types do not imply one for every concept.
  return "other";
}

function selectionOrigin(nodes: readonly SelectedNode[]): Point {
  let x = Infinity;
  let y = Infinity;
  for (const { bounds } of nodes) {
    x = Math.min(x, bounds.x);
    y = Math.min(y, bounds.y);
  }
  return { x, y };
}

function alignDomains(
  context: TypedLayoutContext,
  nodes: readonly SelectedNode[],
): Record<string, Bounds> {
  if (!nodes.length) return {};
  // Use the visible graph, even when an explicit allocation crosses the selection boundary.
  const domains = explicitDomains(context);
  const columns = new Map<Aspect, number>();
  const rows = new Map<string, Map<Aspect, SelectedNode[]>>();
  for (const node of nodes) {
    const evidence = layoutValue(domains, node.id);
    const band =
      evidence.size === 1 ? (bands.find((name) => evidence.has(name)) ?? "shared") : "shared";
    const column = aspect(node.kind);
    const row = rows.get(band) ?? new Map<Aspect, SelectedNode[]>();
    const cell = row.get(column) ?? [];
    cell.push(node);
    row.set(column, cell);
    rows.set(band, row);
    columns.set(column, Math.max(columns.get(column) ?? 0, node.bounds.width));
  }

  const saved = context.view.layout;
  const gap = saved?.minimumNodeDistance ?? DEFAULT_GAP;
  const bandGap = Math.max(gap, saved?.spacing ?? 72);
  const origin = selectionOrigin(nodes);
  const entries: [string, Bounds][] = [];
  let y = origin.y;
  for (const band of bands) {
    const row = rows.get(band);
    if (!row) continue;
    let x = origin.x;
    let bandBottom = y;
    for (const column of aspects) {
      const width = columns.get(column);
      if (width === undefined) continue;
      const cell = row.get(column);
      if (cell) {
        cell.sort(
          (a, b) =>
            a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x || compareLayoutIds(a.id, b.id),
        );
        let cellY = y;
        for (const { id, bounds } of cell) {
          entries.push([id, { ...bounds, x, y: cellY }]);
          const bottom = cellY + bounds.height;
          bandBottom = Math.max(bandBottom, bottom);
          cellY = bottom + gap;
        }
      }
      x += width + gap;
    }
    y = bandBottom + bandGap;
  }
  return Object.fromEntries(entries);
}

function invalidChain(reason: string): never {
  throw new DomainError(
    "SELECTION_GEOMETRY_TRIGGERING_CHAIN",
    `Straighten path requires one directed Triggering chain: ${reason}.`,
  );
}

function triggeringChain(
  context: TypedLayoutContext,
  nodes: readonly SelectedNode[],
): SelectedNode[] {
  if (nodes.length < 2) invalidChain("select at least two occurrences");
  const selected = new Map(nodes.map((node) => [node.id, node]));
  const next = new Map<string, string>();
  const incoming = new Set<string>();
  for (const edge of context.edges) {
    const { source, target } = edge;
    if (!selected.has(source) || !selected.has(target) || !archimateEdge(edge, "triggering"))
      continue;
    if (source === target) invalidChain("the selection is cyclic (a self-loop)");
    const successor = next.get(source);
    if (successor === target) invalidChain("parallel Triggering edges make the path ambiguous");
    if (successor !== undefined) invalidChain("the path forks");
    if (incoming.has(target)) invalidChain("the path merges");
    next.set(source, target);
    incoming.add(target);
  }
  const starts = nodes.filter(({ id }) => !incoming.has(id));
  const [first] = starts;
  if (!first) invalidChain("the selection is cyclic");
  if (starts.length !== 1) invalidChain("the selection is disconnected");
  const ordered: SelectedNode[] = [];
  // With at most one predecessor per node, a path from a root cannot enter a cycle.
  for (let id: string | undefined = first.id; id !== undefined; id = next.get(id)) {
    ordered.push(layoutValue(selected, id));
  }
  if (ordered.length !== nodes.length)
    invalidChain("a disconnected cycle remains outside the path");
  return ordered;
}

function straightenPath(
  context: TypedLayoutContext,
  nodes: readonly SelectedNode[],
): Record<string, Bounds> {
  const chain = triggeringChain(context, nodes);
  const saved = context.view.layout;
  const direction = visibleLayoutDirection(
    saved?.direction ?? "right",
    saved?.relationDirection ?? "forward",
  );
  const horizontal = direction === "right" || direction === "left";
  if (direction === "left" || direction === "up") chain.reverse();
  const { x, y } = selectionOrigin(nodes);
  const gap = saved?.minimumNodeDistance ?? DEFAULT_GAP;
  const crossSize = chain.reduce(
    (max, { bounds }) => Math.max(max, horizontal ? bounds.height : bounds.width),
    0,
  );
  let along = horizontal ? x : y;
  return Object.fromEntries(
    chain.map(({ id, bounds }) => {
      const crossOffset = (crossSize - (horizontal ? bounds.height : bounds.width)) / 2;
      const position = horizontal
        ? { x: along, y: y + crossOffset }
        : { x: x + crossOffset, y: along };
      along += (horizontal ? bounds.width : bounds.height) + gap;
      return [id, { ...bounds, ...position }];
    }),
  );
}
