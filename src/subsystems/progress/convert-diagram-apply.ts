import { FrameworkError } from "../../lib/errors.ts";
import { applyDiagramEdgeCandidate } from "./convert-diagram-apply-edge.ts";
import { applyDiagramNodeCandidate } from "./convert-diagram-create.ts";
import { buildDiagramDeletionPlan } from "./convert-diagram-deletion.ts";
import { previewDiagramConversions } from "./convert-diagram-preview.ts";
import type {
  DiagramConversionApplyOptions,
  DiagramConversionApplyResult,
  DiagramConversionHost,
  DiagramEdgeConversionCandidate,
  ResolvedDiagramSource,
} from "./convert-diagram-types.ts";
import type { PlanningDocument, PlanningProfile } from "./planning/model.ts";

/**
 * Apply selected diagram conversions: create native sources (stamp-matched
 * on re-runs), write native relations through the Phase 3 endpoint shapes,
 * verify by read-back, and only then delete the diagram artifacts through
 * the host callback. A crash before deletion re-runs cleanly: stamps and
 * deterministic requestIds make every step idempotent.
 */
export async function applyDiagramConversions(
  host: DiagramConversionHost,
  document: PlanningDocument,
  profile: PlanningProfile | undefined,
  storageId: string,
  select: readonly string[],
  options: DiagramConversionApplyOptions = {},
): Promise<DiagramConversionApplyResult> {
  for (const selected of select)
    if (!/^[a-f0-9]{64}$/.test(selected))
      throw new FrameworkError("INVALID_INPUT", "select must list distinct 64-hex candidate ids.");
  if (new Set(select).size !== select.length)
    throw new FrameworkError("INVALID_INPUT", "select must list distinct candidate ids.");
  const plan = await previewDiagramConversions(host, document, profile, storageId, {
    primarySystemId: options.primarySystemId,
  });
  const byId = new Map(plan.candidates.map((candidate) => [candidate.id, candidate]));
  // C1: a node candidate may only be deleted when EVERY incident
  // relationship is either a selected conversion or a recreatable kept
  // edge. Anything else refuses that candidate before any write.
  const edgeCandidateByRelationship = new Map(
    plan.candidates
      .filter((candidate) => candidate.kind === "diagram-edge")
      .map((candidate) => [
        (candidate as DiagramEdgeConversionCandidate).relationshipId,
        candidate.id,
      ]),
  );
  const refusedNodeReasons = new Map<string, string>();
  for (const mapping of plan.incidents) {
    if (
      !select.includes(
        plan.candidates.find((c) => c.kind === "diagram-node" && c.entityId === mapping.entityId)
          ?.id ?? "",
      )
    )
      continue;
    for (const incident of mapping.relationships) {
      if (incident.disposition === "unconvertible")
        refusedNodeReasons.set(
          mapping.entityId,
          `INCIDENT_UNCONVERTIBLE:${incident.relationshipId}`,
        );
      else if (
        incident.disposition === "converted" &&
        !select.includes(edgeCandidateByRelationship.get(incident.relationshipId) ?? "")
      )
        refusedNodeReasons.set(
          mapping.entityId,
          `INCIDENT_EDGE_UNSELECTED:${incident.relationshipId}`,
        );
      if (refusedNodeReasons.has(mapping.entityId)) break;
    }
  }
  const results: DiagramConversionApplyResult["results"][number][] = [];
  const createdSources = new Map<string, ResolvedDiagramSource>();
  const createdSourceIds: string[] = [];
  const updatedSourceIds = new Set<string>();
  const removedEntityIds: string[] = [];
  const removedRelationshipIds: string[] = [];
  const resolveSource = (entityId: string): ResolvedDiagramSource | undefined => {
    if (createdSources.has(entityId)) return createdSources.get(entityId);
    // R4-E2: a planned source resolves ONLY via createdSources (creation
    // succeeded earlier in this apply) or a preview-verified existing
    // source. A selected-but-failed node candidate never resolves, so
    // its incident edge fails instead of writing a dangling dependency.
    const candidate = plan.candidates.find(
      (entry) => entry.kind === "diagram-node" && entry.entityId === entityId,
    );
    if (candidate && candidate.kind === "diagram-node")
      return candidate.existing
        ? {
            sourceType: candidate.sourceType,
            sourceId: candidate.sourceId,
            existing: true,
          }
        : undefined;
    // Already native-backed entities are not candidates; their source
    // identity rides on the projected entity properties.
    const entity = document.entities[entityId];
    const sourceType = entity?.properties.sourceType,
      sourceId = entity?.properties.sourceId;
    return typeof sourceType === "string" && typeof sourceId === "string"
      ? { sourceType, sourceId, existing: true }
      : undefined;
  };
  for (const selected of select) {
    const candidate = byId.get(selected);
    if (!candidate) {
      results.push({
        id: selected,
        kind: "diagram-node",
        state: "failed",
        reason:
          options.expectedPreimages?.[selected] !== undefined
            ? "PREIMAGE_CHANGED"
            : "CANDIDATE_NOT_FOUND",
      });
      continue;
    }
    if (
      options.expectedPreimages?.[selected] !== undefined &&
      options.expectedPreimages[selected] !== candidate.preimage
    ) {
      results.push({
        id: candidate.id,
        kind: candidate.kind,
        state: "failed",
        reason: "PREIMAGE_CHANGED",
      });
      continue;
    }
    const refusedReason =
      candidate.kind === "diagram-node" ? refusedNodeReasons.get(candidate.entityId) : undefined;
    if (refusedReason !== undefined) {
      results.push({
        id: candidate.id,
        kind: candidate.kind,
        state: "failed",
        reason: refusedReason,
      });
      continue;
    }
    try {
      if (candidate.kind === "diagram-node") {
        const entity = document.entities[candidate.entityId];
        if (!entity) throw new FrameworkError("NOT_FOUND", "Diagram entity vanished.");
        await applyDiagramNodeCandidate(
          host,
          storageId,
          entity,
          candidate,
          createdSources,
          createdSourceIds,
          results,
        );
        removedEntityIds.push(candidate.entityId);
        continue;
      }
      await applyDiagramEdgeCandidate({
        host,
        document,
        candidate,
        storageId,
        resolveSource,
        refusedNodeReasons,
        updatedSourceIds,
        removedRelationshipIds,
        results,
      });
    } catch (error) {
      results.push({
        id: candidate.id,
        kind: candidate.kind,
        state: "failed",
        reason:
          error instanceof FrameworkError
            ? `${error.code}: ${error.message}`
            : error instanceof Error
              ? error.message
              : String(error),
      });
    }
  }
  if (options.failBeforeDelete)
    throw new FrameworkError(
      "CONVERSION_DELETE_FAILED",
      "Simulated crash after native writes, before diagram deletion (test seam).",
    );
  const {
    keptEdges,
    deletedRelationshipIds,
    entityPreimages,
    relationshipPreimages,
    convertedEdges,
    entityReplacements,
  } = buildDiagramDeletionPlan({
    plan,
    document,
    results,
    removedEntityIds,
    removedRelationshipIds,
    resolveSource,
  });
  if (options.deleteDiagramArtifacts && (removedEntityIds.length || removedRelationshipIds.length))
    await options.deleteDiagramArtifacts({
      entityIds: removedEntityIds,
      relationshipIds: removedRelationshipIds,
      deletedRelationshipIds,
      keptEdges,
      entityReplacements,
      convertedEdges,
      preimages: { entities: entityPreimages, relationships: relationshipPreimages },
    });
  return {
    schema: "progress-diagram-conversion-result/v1",
    results,
    createdSourceIds,
    updatedSourceIds: [...updatedSourceIds],
    removedEntityIds,
    removedRelationshipIds,
    remaining: plan.candidates.filter((candidate) => !select.includes(candidate.id)),
  };
}
