import type { EstimationTree, EstimationTreeNode } from "../subsystems/estimation/contracts.ts";
import type { Bounds } from "./contracts.js";

export interface EstimationPlacement extends Bounds {
  id: string;
  parentId: string | null;
  side: "left" | "right" | "center";
  depth: number;
}
export interface EstimationLayout {
  nodes: EstimationPlacement[];
  roots: string[];
  order: string[];
  bounds: Bounds;
}
export interface EstimationLayoutOptions {
  /** View membership and transient visibility, not the scope used for calculation. */
  visibleIds?: ReadonlySet<string>;
  collapsed?: ReadonlySet<string>;
}

export function estimationNodeSize(node: Pick<EstimationTreeNode, "kind" | "label">): {
  width: number;
  height: number;
} {
  const root = node.kind === "root";
  const compact = node.kind === "role" || node.kind === "category";
  const min = root ? 228 : compact ? 94 : node.kind === "note" ? 168 : 118;
  const max = root ? 272 : compact ? 174 : node.kind === "note" ? 236 : 228;
  const glyph = root ? 11.5 : node.kind === "section" ? 7.8 : 7;
  const padding = root ? 44 : 32;
  const width =
    node.kind === "estimate"
      ? 170
      : Math.max(min, Math.min(max, Math.ceil(node.label.length * glyph + padding)));
  const charsPerLine = Math.max(8, Math.floor((width - padding) / glyph));
  const lines = Math.min(3, Math.max(1, Math.ceil(node.label.length / charsPerLine)));
  const height = root
    ? lines * 26 + 57
    : node.kind === "estimate"
      ? 60
      : node.kind === "section"
        ? lines * 19 + 51
        : Math.max(54, lines * 18 + 32);
  return { width, height };
}

/** A deterministic, iterative two-sided mind map. It never changes saved graph geometry. */
export function layoutEstimationTree(
  tree: EstimationTree,
  options: EstimationLayoutOptions = {},
): EstimationLayout {
  const candidates = tree.nodes.filter(
    (node) => !options.visibleIds || options.visibleIds.has(node.id),
  );
  const byId = new Map(candidates.map((node) => [node.id, node]));
  const children = new Map(
    candidates.map((node) => [node.id, node.childIds.filter((id) => byId.has(id))]),
  );
  const roots = candidates
    .filter((node) => !node.parentId || !byId.has(node.parentId))
    .map((node) => node.id);
  const visited = new Set<string>();
  const order: string[] = [];
  const parent = new Map<string, string | null>();
  // Malformed historical documents are bounded here; validation reports their topology separately.
  const visit = (rootId: string) => {
    const stack: { id: string; parentId: string | null }[] = [{ id: rootId, parentId: null }];
    while (stack.length) {
      const entry = stack.pop()!;
      if (visited.has(entry.id)) continue;
      visited.add(entry.id);
      order.push(entry.id);
      parent.set(entry.id, entry.parentId);
      if (options.collapsed?.has(entry.id)) continue;
      for (const id of [...(children.get(entry.id) ?? [])].reverse())
        stack.push({ id, parentId: entry.id });
    }
  };
  for (const root of roots) visit(root);
  // A view may contain a malformed closed cycle with no root. Do not hang or omit its evidence.
  if (!roots.length && candidates.length) {
    roots.push(candidates[0].id);
    visit(candidates[0].id);
  }
  const effectiveChildren = new Map(
    order.map((id) => [
      id,
      options.collapsed?.has(id)
        ? []
        : (children.get(id) ?? []).filter(
            (child) => visited.has(child) && parent.get(child) === id,
          ),
    ]),
  );
  const sizes = new Map(order.map((id) => [id, estimationNodeSize(byId.get(id)!)]));
  const heights = new Map<string, number>();
  const gapY = 18,
    gapX = 30;
  for (const id of [...order].reverse()) {
    const kids = effectiveChildren.get(id)!;
    const height =
      kids.reduce((total, child) => total + (heights.get(child) ?? sizes.get(child)!.height), 0) +
      Math.max(0, kids.length - 1) * gapY;
    heights.set(id, Math.max(sizes.get(id)!.height, height));
  }
  const positions = new Map<string, EstimationPlacement>();
  let nextTop = 0;
  for (const rootId of roots) {
    const root = byId.get(rootId);
    if (!root || !visited.has(rootId)) continue;
    const rootSize = sizes.get(rootId)!;
    const left: string[] = [],
      right: string[] = [];
    let leftHeight = 0,
      rightHeight = 0;
    for (const id of effectiveChildren.get(rootId) ?? []) {
      const node = byId.get(id)!;
      const side =
        node.side === "auto" ? (rightHeight <= leftHeight ? "right" : "left") : node.side;
      const list = side === "left" ? left : right;
      const height = heights.get(id)! + (list.length ? gapY : 0);
      list.push(id);
      if (side === "left") leftHeight += height;
      else rightHeight += height;
    }
    const totalHeight = Math.max(rootSize.height, leftHeight, rightHeight);
    const centerY = nextTop + totalHeight / 2;
    positions.set(rootId, {
      id: rootId,
      parentId: null,
      x: -rootSize.width / 2,
      y: centerY - rootSize.height / 2,
      ...rootSize,
      side: "center",
      depth: 0,
    });
    for (const [side, ids, height] of [
      ["left", left, leftHeight],
      ["right", right, rightHeight],
    ] as const) {
      let y = centerY - height / 2;
      const stack: { id: string; parentId: string; top: number; depth: number }[] = [];
      for (const id of ids) {
        stack.push({ id, parentId: rootId, top: y, depth: 1 });
        y += heights.get(id)! + gapY;
      }
      while (stack.length) {
        const item = stack.pop()!,
          size = sizes.get(item.id)!,
          anchor = positions.get(item.parentId)!;
        const nodeY = item.top + heights.get(item.id)! / 2 - size.height / 2;
        const horizontalGap = item.depth === 1 ? 48 : gapX;
        positions.set(item.id, {
          id: item.id,
          parentId: item.parentId,
          x:
            side === "right"
              ? anchor.x + anchor.width + horizontalGap
              : anchor.x - horizontalGap - size.width,
          y: nodeY,
          ...size,
          side,
          depth: item.depth,
        });
        const kids = effectiveChildren.get(item.id)!;
        const span =
          kids.reduce((sum, id) => sum + heights.get(id)!, 0) + Math.max(0, kids.length - 1) * gapY;
        let childY = nodeY + size.height / 2 - span / 2;
        for (const id of kids) {
          stack.push({ id, parentId: item.id, top: childY, depth: item.depth + 1 });
          childY += heights.get(id)! + gapY;
        }
      }
    }
    nextTop += totalHeight + 160;
  }
  const nodes = order.flatMap((id) => (positions.has(id) ? [positions.get(id)!] : []));
  if (!nodes.length)
    return { nodes: [], roots: [], order: [], bounds: { x: 0, y: 0, width: 0, height: 0 } };
  const minX = Math.min(...nodes.map((node) => node.x)),
    minY = Math.min(...nodes.map((node) => node.y));
  const maxX = Math.max(...nodes.map((node) => node.x + node.width)),
    maxY = Math.max(...nodes.map((node) => node.y + node.height));
  return {
    nodes,
    roots,
    order: nodes.map((node) => node.id),
    bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
  };
}
