import {
  DomainError,
  type ModelDocument,
  type Profile,
  type ViewSourceSelection,
} from "./contracts.js";
import {
  compileViewSource,
  compileViewSources,
  createGraphQuerySnapshot,
  type GraphQueryRequest,
  type GraphQueryResult,
  type GraphQuerySnapshot,
} from "./graph-query.js";
import type { ViewSourceResult } from "./view-evolution/contracts.js";

export interface ViewQueryRunner {
  run(
    snapshot: GraphQuerySnapshot,
    request: GraphQueryRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<GraphQueryResult>;
  dispose(): void;
}

/** Query workers run here, after the source observation lease has been released. */
export async function evaluateViewSourceSelections(
  document: ModelDocument,
  profile: Profile,
  viewIds: readonly string[],
  runner: ViewQueryRunner,
  context: { now: number },
  signal?: AbortSignal,
): Promise<Map<string, ViewSourceSelection>> {
  const selections = new Map<string, ViewSourceSelection>();
  const snapshot = createGraphQuerySnapshot(document, profile, undefined, context);
  for (const viewId of new Set(viewIds)) {
    signal?.throwIfAborted();
    const view = document.views[viewId];
    if (!view) throw new DomainError("view_not_found", `View "${viewId}" was not found`, [], 404);
    if (!view.sources?.some((source) => source.enabled !== false)) {
      selections.set(viewId, { entityIds: [], relationshipIds: [], sourceResults: [] });
      continue;
    }
    // Keep the pre-existing aggregate program budget even though each contribution now runs independently.
    compileViewSources(profile, view.sources);
    const sourceResults: ViewSourceResult[] = [];
    for (const source of view.sources.filter((source) => source.enabled !== false)) {
      signal?.throwIfAborted();
      const result = await runner.run(
        snapshot,
        { expression: compileViewSource(profile, source), resultKind: "selection", context },
        signal ? { signal } : {},
      );
      if (!result.selection)
        throw new DomainError(
          "QUERY_SELECTION_INVALID",
          "A source query must return a validated graph selection.",
        );
      sourceResults.push({
        sourceId: source.id,
        entityIds: [
          ...new Set([...result.selection.nodeIds, ...result.selection.contextNodeIds]),
        ].sort(),
        relationshipIds: [...result.selection.edgeIds].sort(),
        contextEntityIds: [...result.selection.contextNodeIds].sort(),
      });
    }
    selections.set(viewId, {
      entityIds: [...new Set(sourceResults.flatMap((result) => result.entityIds))].sort(),
      relationshipIds: [
        ...new Set(sourceResults.flatMap((result) => result.relationshipIds)),
      ].sort(),
      sourceResults,
    });
  }
  return selections;
}
