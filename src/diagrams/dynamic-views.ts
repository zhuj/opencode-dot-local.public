import {
  type DiagramView,
  DomainError,
  type ModelDocument,
  type Operation,
  type Profile,
  type ViewSourceRetention,
  type ViewSourceSelection,
} from "./contracts.js";
import { isGeometryOperation } from "./geometry-operations.js";
import { reconcileGeneratedView } from "./view-evolution/reconcile.js";
import { promoteGenerationMembers, syncViewSupport } from "./view-evolution/state.js";

export function viewSourceRefreshIds(operations: readonly Operation[]): string[] {
  const ids = new Set<string>();
  for (const operation of operations) {
    if (operation.kind === "setViewSources" || operation.kind === "refreshViewSources")
      ids.add(operation.viewId);
    else if (
      operation.kind === "restoreViewSources" ||
      operation.kind === "restoreViewState" ||
      operation.kind === "deleteView"
    )
      ids.delete(operation.viewId);
  }
  return [...ids];
}

/** Raw retained memberships can be merged only for commands confined to source rules/results. */
export function sourceOnlyViewIds(operations: readonly Operation[]): string[] {
  if (
    !operations.length ||
    operations.some(
      (operation) =>
        ![
          "setViewSources",
          "refreshViewSources",
          "restoreViewSources",
          "restoreViewState",
          "setViewGeneration",
          "setViewMembership",
          "materializeView",
          "updateViewLayout",
        ].includes(operation.kind),
    )
  )
    return [];
  return [...new Set(operations.map((operation) => (operation as { viewId: string }).viewId))];
}

/** Geometry edits replace only observed placements, just like a bulk layout update. */
export function hiddenSourcePreservingViewIds(operations: readonly Operation[]): string[] {
  if (operations.length && operations.every(isGeometryOperation))
    return [...new Set(operations.map((operation) => operation.viewId))];
  return sourceOnlyViewIds(operations);
}

function generated(view: DiagramView): { nodes: Set<string>; edges: Set<string> } {
  return {
    nodes: new Set(view.sourceMembership?.nodeIds ?? []),
    edges: new Set(view.sourceMembership?.edgeIds ?? []),
  };
}

function saveMembership(view: DiagramView, nodes: Iterable<string>, edges: Iterable<string>): void {
  const nodeIds = [...nodes].filter((id) => Object.hasOwn(view.nodes, id)).sort();
  const edgeIds = [...edges].filter((id) => Object.hasOwn(view.edges, id)).sort();
  if (nodeIds.length || edgeIds.length) view.sourceMembership = { nodeIds, edgeIds };
  else delete view.sourceMembership;
}

/** A manual edge owns its endpoints, even if a source originally supplied their placement. */
export function normalizeViewSourceMembership(
  view: DiagramView,
  retained?: ViewSourceRetention,
): void {
  if (view.generation) {
    syncViewSupport(view, retained);
    return;
  }
  if (!view.sourceMembership) return;
  const { nodes, edges } = generated(view);
  for (const edge of Object.values(view.edges))
    if (!edges.has(edge.id)) {
      nodes.delete(edge.sourceOccurrenceId);
      nodes.delete(edge.targetOccurrenceId);
    }
  saveMembership(view, nodes, edges);
}

/** Explicit inclusion adopts existing generated placements without moving or duplicating them. */
export function promoteViewSourceMembers(
  view: DiagramView,
  entityIds: ReadonlySet<string>,
  relationshipIds: ReadonlySet<string>,
): void {
  if (view.generation) {
    promoteGenerationMembers(view, entityIds, relationshipIds);
    return;
  }
  if (!view.sourceMembership) return;
  const { nodes, edges } = generated(view);
  for (const node of Object.values(view.nodes))
    if (entityIds.has(node.entityId)) nodes.delete(node.id);
  for (const edge of Object.values(view.edges))
    if (relationshipIds.has(edge.relationshipId)) edges.delete(edge.id);
  saveMembership(view, nodes, edges);
  normalizeViewSourceMembership(view);
}

/** Derive ordinary membership from independent sources; never change semantic objects or surviving geometry. */
export function reconcileViewSources(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  selection: ViewSourceSelection,
  retained?: ViewSourceRetention,
): { view: DiagramView; changed: boolean } {
  if (!Object.hasOwn(document.views, viewId))
    throw new DomainError("view_not_found", `View "${viewId}" was not found`, [], 404);
  const view = document.views[viewId]!;
  if (!view.sources?.length && !view.sourceMembership && !view.generation)
    return { view, changed: false };
  return reconcileGeneratedView(document, profile, view, selection, retained);
}

/** No revision change here: a service can skip storage entirely for an identical derived result. */
export function reconcileDynamicViews(
  document: ModelDocument,
  profile: Profile,
  selections: ReadonlyMap<string, ViewSourceSelection>,
  retainedViews?: Readonly<Record<string, ViewSourceRetention>>,
): { document: ModelDocument; changed: boolean; viewIds: string[] } {
  let result = document;
  const changed: string[] = [];
  for (const [id, selection] of selections) {
    const next = reconcileViewSources(result, profile, id, selection, retainedViews?.[id]);
    if (!next.changed) continue;
    if (result === document) result = { ...document, views: { ...document.views } };
    result.views[id] = next.view;
    changed.push(id);
  }
  return { document: result, changed: changed.length > 0, viewIds: changed };
}
