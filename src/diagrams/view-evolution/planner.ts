import {
  DomainError,
  type ModelDocument,
  type ModelSnapshot,
  type Operation,
  type Profile,
  type ViewSourceObservation,
} from "../contracts.js";
import { applyOperations } from "../domain.js";
import { evaluateViewSourceSelections, type ViewQueryRunner } from "../view-source-evaluation.js";
import type { PlannedViewReconciliation, ViewReconciliationRequest } from "./contracts.js";
import { describeViewDifferences, emptyReconciliationCounts } from "./differences.js";
import { placeAddedOccurrences } from "./placement.js";
import { reconcileGeneratedView } from "./reconcile.js";
import { routeAddedConnections } from "./routing.js";
import {
  ensureViewGeneration,
  evolutionDigest,
  generationFingerprint,
  membershipFingerprint,
  semanticFingerprint,
} from "./state.js";

/** Query evaluation and geometric planning operate on one captured immutable observation. */
export async function planOneView(
  observation: ViewSourceObservation,
  profile: Profile,
  viewId: string,
  request: ViewReconciliationRequest,
  runner: ViewQueryRunner,
  context: { now: number },
  signal?: AbortSignal,
): Promise<PlannedViewReconciliation> {
  const base = observation.snapshot.document,
    before = base.views[viewId];
  if (!before) throw new DomainError("view_not_found", `View ${viewId} was not found.`, [], 404);
  try {
    let document = base;
    const commands: Operation[] = [];
    const sources = request.sources?.[viewId];
    if (sources) commands.push({ kind: "setViewSources", viewId, sources });
    const decision = request.decisions?.[viewId];
    if (decision) commands.push({ kind: "setViewMembership", viewId, decision });
    if (commands.length) {
      document = applyOperations(base, profile, commands, {
        deferViewSources: true,
        retainedViews: observation.retainedViews,
      });
      document.revision = base.revision;
    }
    const selection = (
      await evaluateViewSourceSelections(document, profile, [viewId], runner, context, signal)
    ).get(viewId)!;
    signal?.throwIfAborted();
    if (request.mode === "add-only") {
      const view = structuredClone(document.views[viewId]!);
      const generation = ensureViewGeneration(view);
      const desiredNodes = new Set(selection.entityIds),
        desiredEdges = new Set(selection.relationshipIds);
      for (const node of Object.values(view.nodes))
        if (!desiredNodes.has(node.entityId)) generation.support.nodes[node.id]!.manual = true;
      for (const edge of Object.values(view.edges))
        if (!desiredEdges.has(edge.relationshipId))
          generation.support.edges[edge.id]!.manual = true;
      document = { ...document, views: { ...document.views, [viewId]: view } };
    }
    let after = reconcileGeneratedView(
      document,
      profile,
      document.views[viewId]!,
      selection,
      observation.retainedViews?.[viewId],
    ).view;
    const warnings: string[] = [];
    const preference = after.generation?.placement;
    const placement =
      request.placement ??
      (preference === "review-full"
        ? "rebuild"
        : preference === "review-affected"
          ? "arrange-affected"
          : "place-new");
    if (placement === "place-new") {
      const result = placeAddedOccurrences(document, profile, before, after);
      after = result.view;
      warnings.push(...result.warnings);
      const routed = await routeAddedConnections(document, profile, before, after);
      after = routed.view;
      warnings.push(...routed.warnings);
    }
    if (placement === "arrange-affected" || placement === "rebuild") {
      const staged = { ...document, views: { ...document.views, [viewId]: after } };
      const added = Object.keys(after.nodes).filter((id) => !before.nodes[id]);
      const affected = new Set(added);
      for (const edge of Object.values(after.edges))
        if (added.includes(edge.sourceOccurrenceId) || added.includes(edge.targetOccurrenceId)) {
          affected.add(edge.sourceOccurrenceId);
          affected.add(edge.targetOccurrenceId);
        }
      if (placement === "rebuild" || affected.size) {
        const { planFiniteLayout } = await import("../finite-layout.js");
        const { typedLayoutsForView } = await import("../typed-layout/availability.js");
        const definition =
          typedLayoutsForView(profile, after.viewTypeId ?? "general").find(
            (value) => value.id === after.layout?.typedLayout?.id,
          ) ?? typedLayoutsForView(profile, after.viewTypeId ?? "general")[0];
        const common = {
          direction: after.layout?.direction ?? definition?.defaultDirection ?? "down",
          spacing: Math.max(24, after.layout?.spacing ?? 72),
          respectPins: true,
          preserveManualRoutes: true,
          ...(placement === "arrange-affected" ? { nodeIds: [...affected] } : {}),
        };
        const planned = definition
          ? await planFiniteLayout(staged, profile, viewId, {
              algorithm: "typed",
              layoutId: definition.id,
              ...common,
              routeEdges: true,
            })
          : await planFiniteLayout(staged, profile, viewId, {
              operation: "arrange-route",
              arrangement: "banded",
              caption: after.layout?.caption ?? "type",
              ...common,
            });
        if (planned.stats.failedEdges)
          throw new DomainError(
            "VIEW_UPDATE_ROUTING",
            "Some connections could not be routed around protected contents. No partial arrangement was applied.",
            [],
            409,
          );
        warnings.push(...planned.warnings);
        if (planned.operations.length)
          after = applyOperations(staged, profile, planned.operations).views[viewId]!;
      }
    }
    if (observation.retainedViews?.[viewId]?.occurrenceIds.length)
      warnings.push(
        "Unavailable source placements are retained exactly in the authored view. This update only changes available members.",
      );
    // Do not persist a fresh timestamp/fingerprint for an otherwise identical result.
    const normalized = (view: typeof after) => ({
      ...view,
      generation: view.generation && { ...view.generation, fingerprints: undefined },
    });
    if (evolutionDigest(normalized(after)) !== evolutionDigest(normalized(before))) {
      const generation = ensureViewGeneration(after);
      generation.fingerprints = {
        semantic: semanticFingerprint(base),
        profile: evolutionDigest(profile),
        generation: generationFingerprint(after),
        membership: membershipFingerprint(after),
      };
    } else after = before;
    const operations: Operation[] =
      evolutionDigest(after) === evolutionDigest(before)
        ? []
        : [{ kind: "restoreViewState", viewId, view: after }];
    if (operations.length)
      applyOperations(base, profile, operations, { retainedViews: observation.retainedViews });
    return {
      viewId,
      status: "ready",
      before: structuredClone(before),
      after: structuredClone(after),
      ...describeViewDifferences(base, profile, before, after),
      warnings,
      operations,
    };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      viewId,
      status: "blocked",
      before: structuredClone(before),
      differences: [],
      counts: emptyReconciliationCounts(),
      warnings: [],
      operations: [],
      error: {
        code: error instanceof DomainError ? error.code : "VIEW_UPDATE_FAILED",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export function plannedDocument(
  snapshot: ModelSnapshot,
  profile: Profile,
  operations: Operation[],
): ModelDocument {
  return operations.length
    ? applyOperations(snapshot.document, profile, operations)
    : snapshot.document;
}
