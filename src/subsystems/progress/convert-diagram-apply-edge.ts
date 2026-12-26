import { FrameworkError } from "../../lib/errors.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import { decidedBindingMatches, legacyPinOf } from "./convert-diagram-classify.ts";
import {
  type DiagramConversionApplyResult,
  type DiagramConversionHost,
  type DiagramEdgeConversionCandidate,
  isRecord,
  type ResolvedDiagramSource,
} from "./convert-diagram-types.ts";
import type {
  PlanningDocument,
  PlanningNativeDependency,
  PlanningReadinessInput,
} from "./planning/model.ts";
import type { PlanningRelationsUpdateRequest } from "./requests.ts";

export interface DiagramEdgeApplyContext {
  readonly host: DiagramConversionHost;
  readonly document: PlanningDocument;
  readonly candidate: DiagramEdgeConversionCandidate;
  readonly storageId: string;
  readonly resolveSource: (entityId: string) => ResolvedDiagramSource | undefined;
  readonly refusedNodeReasons: ReadonlyMap<string, string>;
  readonly updatedSourceIds: Set<string>;
  readonly removedRelationshipIds: string[];
  readonly results: DiagramConversionApplyResult["results"][number][];
}

export async function applyDiagramEdgeCandidate(
  ctx: DiagramEdgeApplyContext,
): Promise<"applied" | "already-recorded"> {
  const {
    host,
    document,
    candidate,
    storageId,
    resolveSource,
    refusedNodeReasons,
    updatedSourceIds,
    removedRelationshipIds,
    results,
  } = ctx;
  const dependent = resolveSource(candidate.dependentEntityId);
  const predecessor = resolveSource(candidate.predecessorEntityId);
  if (!dependent || !predecessor)
    throw new FrameworkError("VALIDATION_ERROR", "UNRESOLVABLE_ENDPOINT");
  if (
    refusedNodeReasons.has(candidate.dependentEntityId) ||
    refusedNodeReasons.has(candidate.predecessorEntityId)
  )
    throw new FrameworkError("VALIDATION_ERROR", "UNRESOLVABLE_ENDPOINT");
  const edge = document.relationships[candidate.relationshipId];
  if (!edge) throw new FrameworkError("NOT_FOUND", "Diagram relationship vanished.");
  const current = await host.getSource(dependent.sourceType, dependent.sourceId);
  if (!current) throw new FrameworkError("NOT_FOUND", "Dependent source vanished.");
  // R4-E2: predecessor must verifiably exist at write time, whatever its
  // resolution path was.
  const predecessorNow = await host.getSource(predecessor.sourceType, predecessor.sourceId);
  if (!predecessorNow) throw new FrameworkError("VALIDATION_ERROR", "UNRESOLVABLE_ENDPOINT");
  const requestId = `diagram-conversion-${mutationFingerprint(`${storageId}:${candidate.relationshipId}`).slice(0, 32)}`;
  if (candidate.edgeKind === "requires") {
    const storedInputs = (
      Array.isArray(current.object.readinessInputs) ? current.object.readinessInputs : []
    ) as PlanningReadinessInput[];
    // C5: transfer an accepted/rejected legacy decision only when the
    // FULL historical binding (recorded decision + evidence + pin
    // checksum) still matches, re-read at write time. Preview
    // effectiveDecision is never trusted for the binding check: a
    // preview/apply divergence demotes to pending, never approves.
    let effectiveDecision = candidate.decision;
    let expectedTargetChecksum: string | undefined;
    if (candidate.decision !== "pending") {
      const pin = legacyPinOf(edge);
      const targetNow = await host.getSource(predecessor.sourceType, predecessor.sourceId);
      const matched = decidedBindingMatches(
        pin,
        candidate.decision,
        typeof edge.properties.evidence === "string" ? edge.properties.evidence : undefined,
        predecessor.sourceId,
        targetNow?.checksum,
      );
      if (!matched) effectiveDecision = "pending";
      else expectedTargetChecksum = targetNow?.checksum;
    }
    const legacyEvidence =
      typeof edge.properties.evidence === "string" ? edge.properties.evidence : undefined;
    if (effectiveDecision !== "pending" && !legacyEvidence?.trim()) effectiveDecision = "pending";
    const entry = {
      targetType: predecessor.sourceType,
      targetId: predecessor.sourceId,
      required: candidate.required,
      decision: effectiveDecision,
      ...(expectedTargetChecksum === undefined ? {} : { expectedTargetChecksum }),
      ...(effectiveDecision === "pending"
        ? legacyEvidence?.trim()
          ? { evidence: legacyEvidence }
          : {}
        : { evidence: String(edge.properties.evidence ?? "") }),
    };
    const alreadyRecorded = storedInputs.some(
      (input) =>
        input.targetType === predecessor.sourceType &&
        input.targetId.toLowerCase() === predecessor.sourceId.toLowerCase() &&
        input.decision === effectiveDecision &&
        (input.evidence ?? undefined) === (entry.evidence ?? undefined) &&
        input.required === candidate.required,
    );
    if (alreadyRecorded) {
      updatedSourceIds.add(`${dependent.sourceType}:${dependent.sourceId}`);
      removedRelationshipIds.push(candidate.relationshipId);
      results.push({ id: candidate.id, kind: candidate.kind, state: "already-applied" });
      return "already-recorded";
    }
    const readinessInputs = [
      ...storedInputs.filter(
        (input) =>
          !(
            input.targetType === predecessor.sourceType &&
            input.targetId.toLowerCase() === predecessor.sourceId.toLowerCase()
          ),
      ),
      entry,
    ];
    const updated = await host.updatePlanningRelations({
      requestId,
      sourceType: dependent.sourceType as PlanningRelationsUpdateRequest["sourceType"],
      sourceId: dependent.sourceId,
      expectedChecksum: current.checksum,
      readinessInputs: readinessInputs as NonNullable<
        PlanningRelationsUpdateRequest["readinessInputs"]
      >,
    });
    const readback = await host.getSource(dependent.sourceType, dependent.sourceId);
    const verified = (
      Array.isArray(readback?.object.readinessInputs) ? readback.object.readinessInputs : []
    ) as PlanningReadinessInput[];
    if (
      !readback ||
      readback.checksum !== updated.source.checksum ||
      !verified.some(
        (input) =>
          input.targetType === predecessor.sourceType &&
          input.targetId.toLowerCase() === predecessor.sourceId.toLowerCase(),
      )
    )
      throw new FrameworkError("VALIDATION_ERROR", "Readiness write read-back mismatch.");
  } else {
    const relationsRecord = isRecord(current.object.relations) ? current.object.relations : {};
    const storedDeps = (
      Array.isArray(relationsRecord.dependencies) ? relationsRecord.dependencies : []
    ) as PlanningNativeDependency[];
    const entry = {
      targetType: predecessor.sourceType,
      targetId: predecessor.sourceId,
      type: candidate.dependencyType,
      lagDays: candidate.lagDays,
    };
    const alreadyRecorded = storedDeps.some(
      (dep) =>
        dep.targetType === predecessor.sourceType &&
        dep.targetId.toLowerCase() === predecessor.sourceId.toLowerCase() &&
        dep.type === candidate.dependencyType &&
        dep.lagDays === candidate.lagDays,
    );
    if (alreadyRecorded) {
      updatedSourceIds.add(`${dependent.sourceType}:${dependent.sourceId}`);
      removedRelationshipIds.push(candidate.relationshipId);
      results.push({ id: candidate.id, kind: candidate.kind, state: "already-applied" });
      return "already-recorded";
    }
    const dependencies = [
      ...storedDeps.filter(
        (dep) =>
          !(
            dep.targetType === predecessor.sourceType &&
            dep.targetId.toLowerCase() === predecessor.sourceId.toLowerCase() &&
            dep.type === candidate.dependencyType
          ),
      ),
      entry,
    ];
    const updated = await host.updatePlanningRelations({
      requestId,
      sourceType: dependent.sourceType as PlanningRelationsUpdateRequest["sourceType"],
      sourceId: dependent.sourceId,
      expectedChecksum: current.checksum,
      dependencies: dependencies as NonNullable<PlanningRelationsUpdateRequest["dependencies"]>,
    });
    const readback = await host.getSource(dependent.sourceType, dependent.sourceId);
    const verifiedRelations = isRecord(readback?.object.relations) ? readback.object.relations : {};
    const verified = (
      Array.isArray(verifiedRelations.dependencies) ? verifiedRelations.dependencies : []
    ) as PlanningNativeDependency[];
    if (
      !readback ||
      readback.checksum !== updated.source.checksum ||
      !verified.some(
        (dep) =>
          dep.targetType === predecessor.sourceType &&
          dep.targetId.toLowerCase() === predecessor.sourceId.toLowerCase() &&
          dep.type === candidate.dependencyType,
      )
    )
      throw new FrameworkError("VALIDATION_ERROR", "Dependency write read-back mismatch.");
  }
  updatedSourceIds.add(`${dependent.sourceType}:${dependent.sourceId}`);
  removedRelationshipIds.push(candidate.relationshipId);
  results.push({ id: candidate.id, kind: candidate.kind, state: "applied" });
  return "applied";
}
