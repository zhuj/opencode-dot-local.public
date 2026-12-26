import type { ViewProjection } from "../contracts.js";
import { relationObjectId } from "../relation-object-identity.js";

export interface SemanticQuerySelection {
  nodeIds: string[];
  edgeIds: string[];
  contextNodeIds: string[];
}
export interface OccurrenceQuerySelection {
  nodeIds: string[];
  edgeIds: string[];
  contextNodeIds: string[];
  /** Backing relationships required to display label endpoints, not query matches. */
  contextEdgeIds?: string[];
}

/** Use the same visible occurrences in Info and in exports, including filter context. */
export function filteredProjection(
  view: ViewProjection,
  viewFilter: OccurrenceQuerySelection,
): ViewProjection {
  const nodes = new Set([...viewFilter.nodeIds, ...viewFilter.contextNodeIds]),
    edges = new Set([...viewFilter.edgeIds, ...(viewFilter.contextEdgeIds ?? [])]);
  return {
    ...view,
    nodes: Object.fromEntries(Object.entries(view.nodes).filter(([id]) => nodes.has(id))),
    edges: Object.fromEntries(
      Object.entries(view.edges).filter(
        ([id, edge]) =>
          edges.has(id) && nodes.has(edge.sourceOccurrenceId) && nodes.has(edge.targetOccurrenceId),
      ),
    ),
  };
}

/** Preserve repeated occurrences and the exact endpoints of each visible edge. */
export function querySelectionOccurrences(
  view: ViewProjection,
  selection: SemanticQuerySelection,
): OccurrenceQuerySelection {
  const nodes = new Set(selection.nodeIds),
    edges = new Set(selection.edgeIds),
    context = new Set(selection.contextNodeIds);
  const nodeIds = Object.values(view.nodes)
    .filter((node) => nodes.has(node.entityId))
    .map((node) => node.id);
  const matched = new Set(nodeIds);
  const contextIds = new Set(
    Object.values(view.nodes)
      .filter((node) => context.has(node.entityId) && !matched.has(node.id))
      .map((node) => node.id),
  );
  const edgeIds = new Set<string>();
  for (const edge of Object.values(view.edges)) {
    if (
      !edges.has(edge.relationshipId) ||
      !view.nodes[edge.sourceOccurrenceId] ||
      !view.nodes[edge.targetOccurrenceId]
    )
      continue;
    edgeIds.add(edge.id);
    for (const id of [edge.sourceOccurrenceId, edge.targetOccurrenceId])
      if (!matched.has(id)) contextIds.add(id);
  }
  const contextEdges = new Set<string>();
  const allBacking =
    view.all || view.id === "@all"
      ? new Map(
          Object.values(view.edges).map((edge) => [relationObjectId(edge.relationshipId), edge.id]),
        )
      : undefined;
  const queued = new Set([...nodeIds, ...contextIds]),
    queue = [...queued];
  for (let index = 0; index < queue.length; index++) {
    const node = view.nodes[queue[index]!];
    if (!node) continue;
    const backingId = view.nodeHints?.[node.id]?.edgeOccurrenceId ?? allBacking?.get(node.entityId);
    const backing = backingId && view.edges[backingId];
    // A free relation-object card remains independent. A label join belongs
    // to this exact occurrence, even when the same edge appears elsewhere.
    if (
      !backing ||
      relationObjectId(backing.relationshipId) !== node.entityId ||
      !view.nodes[backing.sourceOccurrenceId] ||
      !view.nodes[backing.targetOccurrenceId]
    )
      continue;
    if (!edgeIds.has(backing.id)) contextEdges.add(backing.id);
    for (const id of [backing.sourceOccurrenceId, backing.targetOccurrenceId]) {
      if (!matched.has(id)) contextIds.add(id);
      if (!queued.has(id)) {
        queued.add(id);
        queue.push(id);
      }
    }
  }
  return {
    nodeIds: nodeIds.sort(),
    edgeIds: [...edgeIds].sort(),
    contextNodeIds: [...contextIds].sort(),
    ...(contextEdges.size ? { contextEdgeIds: [...contextEdges].sort() } : {}),
  };
}

interface FilterElement {
  id: string;
  args?: Record<string, unknown>;
}
interface FilterRoot<T> {
  readonly children: readonly T[];
  add(child: T, index?: number): void;
  removeAll(): void;
}

/** Remove hidden objects from the interaction index as well as the rendered tree. */
export class CanvasVisibility<T extends FilterElement> {
  private visible?: Set<string>;
  private readonly original = new WeakMap<FilterRoot<T>, T[]>();
  set(ids: readonly string[] | undefined): void {
    this.visible = ids === undefined ? undefined : new Set(ids);
  }
  allows(id: string): boolean {
    return !this.visible || this.visible.has(id);
  }
  /** A compact publication must patch the complete view, including filtered children. */
  children(root: FilterRoot<T>): readonly T[] {
    return this.original.get(root) ?? root.children;
  }
  apply(root: FilterRoot<T>, replace = false): void {
    if (replace) this.original.set(root, [...root.children]);
    let original = this.original.get(root);
    if (!original) {
      original = [...root.children];
      this.original.set(root, original);
    }
    const domain = (element: T) =>
      (element.id.startsWith("node:") && typeof element.args?.entityId === "string") ||
      (element.id.startsWith("edge:") && typeof element.args?.relationshipId === "string");
    // Transient feedback belongs to its tool. Do not retain it in the base view.
    const current = new Set(root.children);
    const originalSet = new Set(original);
    const visibleEdges = new Map(
      original
        .filter(
          (child) =>
            child.id.startsWith("edge:") &&
            typeof child.args?.relationshipId === "string" &&
            this.allows(child.id),
        )
        .map((child) => [child.id, child]),
    );
    const shown = (child: T): boolean => {
      if (child.args?.edgeLabelAnchor !== true) return this.allows(child.id);
      const backing =
        typeof child.args.edgeOccurrenceId === "string"
          ? visibleEdges.get(`edge:${child.args.edgeOccurrenceId}`)
          : undefined;
      return (
        !!backing &&
        child.args.entityId === relationObjectId(backing.args!.relationshipId as string)
      );
    };
    const desired = original.filter((child) => (domain(child) ? shown(child) : current.has(child)));
    for (const child of root.children)
      if (!originalSet.has(child) && !domain(child)) desired.push(child);
    const wanted = new Set(desired);
    for (const child of [...root.children])
      if (!wanted.has(child)) {
        if ("selected" in child) Reflect.set(child, "selected", false);
      }
    if (
      root.children.length === desired.length &&
      desired.every((child, index) => root.children[index] === child)
    )
      return;
    root.removeAll();
    for (const child of desired) root.add(child);
  }
}
