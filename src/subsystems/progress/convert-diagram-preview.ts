import { mutationFingerprint } from "../../lib/mutations.ts";
import {
  classifyLegacyDiagramEdge,
  classifyLegacyDiagramEntity,
  decidedBindingMatches,
  diagramArtifactPreimage,
  legacyPinOf,
} from "./convert-diagram-classify.ts";
import { buildDiagramIncidentMappings, indexDiagramSources } from "./convert-diagram-incidents.ts";
import {
  type DiagramConversionCandidate,
  type DiagramConversionHost,
  type DiagramConversionInvalid,
  type DiagramConversionPlan,
  type DiagramKeptEdge,
  diagramNodeSourceType,
  legacySlug,
  type ResolvedDiagramSource,
  sha256Hex,
  stampOf,
} from "./convert-diagram-types.ts";
import type { PlanningDocument, PlanningProfile } from "./planning/model.ts";
import { isPlanningCalendarDate } from "./schemas.ts";

/**
 * Preview legacy diagram artifacts against current native sources.
 * Deterministic order: nodes (document order), then edges. Already
 * native-backed entities are never node candidates; their edges still
 * convert. Candidates whose endpoints cannot resolve are reported invalid.
 */
export async function previewDiagramConversions(
  host: DiagramConversionHost,
  document: PlanningDocument,
  profile: PlanningProfile | undefined,
  storageId: string,
  options: { readonly primarySystemId?: string } = {},
): Promise<DiagramConversionPlan> {
  const { recordsByTypeId, stampIndex } = await indexDiagramSources(host);
  const candidates: DiagramConversionCandidate[] = [];
  const invalid: DiagramConversionInvalid[] = [];
  const resolved = new Map<string, ResolvedDiagramSource>();
  const entities = Object.values(document.entities);
  for (const entity of entities) {
    const legacyKind = classifyLegacyDiagramEntity(entity, profile, options.primarySystemId);
    if (!legacyKind) continue;
    const sourceType = diagramNodeSourceType[legacyKind];
    const carriedId =
      typeof entity.properties.sourceId === "string" ? entity.properties.sourceId : undefined;
    const carriedType =
      typeof entity.properties.sourceType === "string" ? entity.properties.sourceType : undefined;
    if (carriedType === sourceType && carriedId) {
      const existing = recordsByTypeId.get(`${sourceType}:${carriedId}`);
      if (existing && !existing.partial) {
        resolved.set(entity.id, { sourceType, sourceId: carriedId, existing: true });
        continue;
      }
      if (existing?.partial) {
        invalid.push({ elementId: entity.id, reason: "SOURCE_PARTIAL" });
        continue;
      }
    }
    // Reached milestones need evidence before they may become completed.
    const reached =
      legacyKind === "milestone" &&
      (entity.properties.state === "reached" || entity.properties.status === "completed");
    const evidence =
      typeof entity.properties.evidence === "string" ? entity.properties.evidence : undefined;
    if (reached && !evidence?.trim()) {
      invalid.push({ elementId: entity.id, reason: "REACHED_MILESTONE_EVIDENCE_MISSING" });
      continue;
    }
    for (const dateKey of ["date", "horizonStart", "horizonFinish", "statusDate"]) {
      const value = entity.properties[dateKey];
      if (value !== undefined && !isPlanningCalendarDate(value)) {
        invalid.push({ elementId: entity.id, reason: `INVALID_DATE:${dateKey}` });
        break;
      }
    }
    if (invalid.at(-1)?.elementId === entity.id) continue;
    const stamped = stampIndex.get(`${storageId}:${entity.id}`);
    // NC1: a stamped source is adopted only when the legacy entity is
    // byte-identical to what was converted; a post-interruption edit
    // refuses recovery (no deletion queued, nothing reported applied).
    if (stamped && stamped.preimage !== diagramArtifactPreimage(entity)) {
      invalid.push({ elementId: entity.id, reason: "STAMP_PREIMAGE_CONFLICT" });
      continue;
    }
    let sourceId = stamped?.type === sourceType ? stamped.id : undefined;
    let existing = sourceId !== undefined;
    if (!sourceId) {
      sourceId = carriedType === sourceType && carriedId ? carriedId : legacySlug(entity.label);
      if (!sourceId) {
        invalid.push({ elementId: entity.id, reason: "UNSLUGGABLE_LABEL" });
        continue;
      }
      const collision = recordsByTypeId.get(`${sourceType}:${sourceId}`);
      if (collision) {
        if (collision.partial) {
          invalid.push({ elementId: entity.id, reason: "SOURCE_PARTIAL" });
          continue;
        }
        // Explicit-id match adopts the existing source (crash recovery);
        // an unrelated record at the slug forces a suffixed identity.
        const stamp = stampOf(collision.object);
        if (stamp?.entityId !== entity.id)
          sourceId = `${sourceId}-${mutationFingerprint(entity.id).slice(0, 8)}`;
        else if (stamp.preimage !== diagramArtifactPreimage(entity)) {
          invalid.push({ elementId: entity.id, reason: "STAMP_PREIMAGE_CONFLICT" });
          continue;
        } else existing = true;
      }
    }
    const preimage = diagramArtifactPreimage(entity);
    candidates.push({
      id: sha256Hex(
        JSON.stringify(["diagram-node", storageId, entity.id, sourceType, sourceId, preimage]),
      ),
      kind: "diagram-node",
      entityId: entity.id,
      sourceType,
      sourceId,
      existing,
      preimage,
    });
    resolved.set(entity.id, { sourceType, sourceId, existing });
  }
  const keptEdges: DiagramKeptEdge[] = [];
  for (const relationship of Object.values(document.relationships)) {
    const edgeKind = classifyLegacyDiagramEdge(relationship, profile, options.primarySystemId);
    if (!edgeKind) continue;
    if (edgeKind === "contains" || edgeKind === "schedules" || edgeKind === "relates") {
      keptEdges.push({
        relationshipId: relationship.id,
        kind: edgeKind,
        fromEntityId: relationship.sourceId,
        toEntityId: relationship.targetId,
        properties: { ...relationship.properties },
      });
      continue;
    }
    const dependentEntityId =
      edgeKind === "precedes" ? relationship.targetId : relationship.sourceId;
    const predecessorEntityId =
      edgeKind === "precedes" ? relationship.sourceId : relationship.targetId;
    if (relationship.sourceId === relationship.targetId) {
      invalid.push({ elementId: relationship.id, reason: "SELF_DEPENDENCY" });
      continue;
    }
    const dependent = resolved.get(dependentEntityId);
    const predecessor = resolved.get(predecessorEntityId);
    if (!dependent || !predecessor) {
      invalid.push({ elementId: relationship.id, reason: "UNRESOLVABLE_ENDPOINT" });
      continue;
    }
    let dependencyType = "FS";
    let lagDays = 0;
    if (edgeKind === "precedes") {
      const rawType = relationship.properties.dependency;
      if (rawType !== undefined && !["FS", "SS", "FF", "SF"].includes(String(rawType))) {
        invalid.push({ elementId: relationship.id, reason: "INVALID_DEPENDENCY_TYPE" });
        continue;
      }
      dependencyType = String(rawType ?? "FS");
      const rawLag = relationship.properties.lagDays;
      if (
        rawLag !== undefined &&
        (!Number.isSafeInteger(rawLag) || Math.abs(Number(rawLag)) > 36_500)
      ) {
        invalid.push({ elementId: relationship.id, reason: "INVALID_LAG" });
        continue;
      }
      lagDays = Number(rawLag ?? 0);
    }
    let effectiveDecision: string | undefined;
    const decision = String(relationship.properties.decision ?? "pending");
    if (edgeKind === "requires") {
      if (dependent.sourceType !== "planning_sync_point") {
        invalid.push({ elementId: relationship.id, reason: "INVALID_READINESS_OWNER" });
        continue;
      }
      if (!["work_item", "planning_milestone"].includes(predecessor.sourceType)) {
        invalid.push({ elementId: relationship.id, reason: "INVALID_READINESS_TARGET" });
        continue;
      }
      if (!["pending", "accepted", "rejected"].includes(decision)) {
        invalid.push({ elementId: relationship.id, reason: "INVALID_DECISION" });
        continue;
      }
      const pin = legacyPinOf(relationship);
      const targetRecord = recordsByTypeId.get(`${predecessor.sourceType}:${predecessor.sourceId}`);
      const evidence = relationship.properties.evidence;
      if (decision === "pending") effectiveDecision = "pending";
      else if (targetRecord)
        effectiveDecision = decidedBindingMatches(
          pin,
          decision,
          typeof evidence === "string" ? evidence : undefined,
          predecessor.sourceId,
          targetRecord.checksum,
        )
          ? decision
          : "pending";
      // A non-pending legacy decision without evidence can never transfer
      // (even demoted to pending it records an intended decision that was
      // never substantiated), so preview flags it unconvertible — matching
      // the doctor finding. Demotion applies only when evidence exists but
      // the legacy pin no longer matches the target binding.
      if (decision !== "pending" && !(typeof evidence === "string" && evidence.trim())) {
        invalid.push({ elementId: relationship.id, reason: "DECISION_EVIDENCE_MISSING" });
        continue;
      }
    }
    const preimage = diagramArtifactPreimage(relationship);
    candidates.push({
      id: sha256Hex(
        JSON.stringify([
          "diagram-edge",
          storageId,
          relationship.id,
          edgeKind,
          dependent.sourceType,
          dependent.sourceId,
          predecessor.sourceType,
          predecessor.sourceId,
          dependencyType,
          lagDays,
          decision,
          preimage,
        ]),
      ),
      kind: "diagram-edge",
      relationshipId: relationship.id,
      edgeKind,
      dependentEntityId,
      predecessorEntityId,
      dependencyType,
      lagDays,
      required: relationship.properties.required !== false,
      decision,
      ...(effectiveDecision === undefined ? {} : { effectiveDecision }),
      preimage,
    });
  }
  const incidents = buildDiagramIncidentMappings(document, candidates, invalid, keptEdges);
  return {
    schema: "progress-diagram-conversion-plan/v1",
    candidates,
    invalid,
    keptEdges,
    incidents,
    preimage: sha256Hex(
      candidates
        .map((candidate) => candidate.id)
        .sort()
        .join(",") || "empty",
    ),
  };
}
