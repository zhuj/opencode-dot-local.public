import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import { diagramArtifactPreimage } from "./convert-diagram-classify.ts";
import {
  type DiagramConversionApplyResult,
  type DiagramConversionCreatedSource,
  type DiagramConversionHost,
  type DiagramLegacyNodeKind,
  type DiagramNodeConversionCandidate,
  diagramNodeSourceType,
  isRecord,
  type ResolvedDiagramSource,
  stampOf,
} from "./convert-diagram-types.ts";
import type { PlanningEntity } from "./planning/model.ts";
import { createProgressRegistry } from "./registry.ts";
import type { PlanningNodeCreateRequest } from "./requests.ts";
import { type WorkItem, WorkItemSchema } from "./schemas.ts";

const legacyWorkItemStatus = (entity: PlanningEntity): WorkItem["status"] => {
  const raw = entity.properties.status;
  if (raw === "doing" || raw === "active") return "active";
  if (raw === "done" || raw === "completed") return "completed";
  return "planned";
};

export function stampFor(
  storageId: string,
  entity: PlanningEntity,
  kind: DiagramLegacyNodeKind,
): Record<string, unknown> {
  // NC1: the stamp binds the exact legacy entity content converted, so a
  // post-interruption edit is detected on recovery instead of silently
  // discarded when the stamped source is adopted.
  return { storageId, entityId: entity.id, kind, preimage: diagramArtifactPreimage(entity) };
}

export async function createConvertedNode(
  host: DiagramConversionHost,
  storageId: string,
  entity: PlanningEntity,
  candidate: DiagramNodeConversionCandidate,
): Promise<DiagramConversionCreatedSource> {
  const legacyKind = (Object.entries(diagramNodeSourceType).find(
    ([, type]) => type === candidate.sourceType,
  )?.[0] ?? "task") as DiagramLegacyNodeKind;
  const stamp = stampFor(storageId, entity, legacyKind);
  if (candidate.sourceType === "work_item") {
    const now = new Date();
    const title = entity.label;
    const outcome =
      typeof entity.properties.outcome === "string"
        ? entity.properties.outcome
        : typeof entity.properties.description === "string"
          ? entity.properties.description
          : title;
    const object: WorkItem = {
      id: candidate.sourceId,
      name: candidate.sourceId,
      title,
      description: outcome,
      createdAt: now,
      updatedAt: now,
      retiredAt: null,
      tags: {},
      metadata: { legacyDiagram: stamp },
      outcome,
      acceptance: [],
      status: legacyWorkItemStatus(entity),
      nextAction: `Begin: ${title}`,
      blockers: [],
      verification: { state: "pending" },
      checkpoints: [],
      relations: { parent: null, dependencies: [] },
    };
    if (!Schema.is(WorkItemSchema)(object))
      throw new FrameworkError("VALIDATION_ERROR", "Converted work item is schema-invalid.");
    const created = await host.createSource(
      "work_item",
      createProgressRegistry().encode("work_item", object),
      "",
    );
    return created.source;
  }
  const text = (key: string) =>
    typeof entity.properties[key] === "string" ? (entity.properties[key] as string) : undefined;
  const request = {
    requestId: `diagram-conversion-${mutationFingerprint(`${storageId}:${entity.id}`).slice(0, 32)}`,
    type: candidate.sourceType as PlanningNodeCreateRequest["type"],
    name: candidate.sourceId,
    title: entity.label,
    ...(text("description") === undefined ? {} : { description: text("description") }),
    ...(text("owner") === undefined ? {} : { owner: text("owner") }),
    ...(text("date") === undefined ? {} : { date: text("date") }),
    ...(text("evidence") === undefined ? {} : { evidence: text("evidence") }),
    ...(text("horizonStart") === undefined ? {} : { horizonStart: text("horizonStart") }),
    ...(text("horizonFinish") === undefined ? {} : { horizonFinish: text("horizonFinish") }),
    ...(text("statusDate") === undefined ? {} : { statusDate: text("statusDate") }),
    ...(candidate.sourceType === "planning_sync_point"
      ? {
          policy: (["all", "any", "quorum"].includes(String(entity.properties.policy))
            ? entity.properties.policy
            : "all") as PlanningNodeCreateRequest["policy"],
          ...(typeof entity.properties.quorum === "number" &&
          Number.isSafeInteger(entity.properties.quorum)
            ? { quorum: entity.properties.quorum }
            : {}),
        }
      : {}),
    ...(candidate.sourceType === "planning_milestone" ||
    candidate.sourceType === "planning_sync_point"
      ? { dependencies: [] }
      : {}),
    ...(candidate.sourceType === "planning_sync_point" ? { readinessInputs: [] } : {}),
  } as unknown as PlanningNodeCreateRequest;
  const created = await host.createPlanningNode(request as PlanningNodeCreateRequest);
  const completed =
    candidate.sourceType === "planning_milestone" &&
    (entity.properties.state === "reached" || entity.properties.status === "completed");
  const stamped = await host.updateSource(
    candidate.sourceType,
    candidate.sourceId,
    {
      ...created.source.object,
      metadata: {
        ...(isRecord(created.source.object.metadata) ? created.source.object.metadata : {}),
        legacyDiagram: stamp,
      },
      ...(completed ? { status: "completed" } : {}),
    } as Record<string, unknown>,
    created.source.body,
    created.source.checksum,
  );
  return stamped.source;
}

export async function applyDiagramNodeCandidate(
  host: DiagramConversionHost,
  storageId: string,
  entity: PlanningEntity,
  candidate: DiagramNodeConversionCandidate,
  createdSources: Map<string, ResolvedDiagramSource>,
  createdSourceIds: string[],
  results: DiagramConversionApplyResult["results"][number][],
): Promise<void> {
  if (candidate.existing) {
    const current = await host.getSource(candidate.sourceType, candidate.sourceId);
    if (!current) throw new FrameworkError("NOT_FOUND", "Existing source vanished.");
    if (!stampOf(current.object))
      await host.updateSource(
        candidate.sourceType,
        candidate.sourceId,
        {
          ...current.object,
          metadata: {
            ...(isRecord(current.object.metadata) ? current.object.metadata : {}),
            legacyDiagram: stampFor(
              storageId,
              entity,
              (Object.entries(diagramNodeSourceType).find(
                ([, type]) => type === candidate.sourceType,
              )?.[0] ?? "task") as DiagramLegacyNodeKind,
            ),
          },
        },
        current.body,
        current.checksum,
      );
    createdSources.set(entity.id, {
      sourceType: candidate.sourceType,
      sourceId: candidate.sourceId,
      existing: true,
    });
    results.push({ id: candidate.id, kind: candidate.kind, state: "already-applied" });
  } else {
    const created = await createConvertedNode(host, storageId, entity, candidate);
    const readback = await host.getSource(candidate.sourceType, candidate.sourceId);
    if (!readback || readback.checksum !== created.checksum)
      throw new FrameworkError("VALIDATION_ERROR", "Converted source read-back mismatch.");
    createdSources.set(entity.id, {
      sourceType: candidate.sourceType,
      sourceId: candidate.sourceId,
      existing: false,
    });
    createdSourceIds.push(`${candidate.sourceType}:${candidate.sourceId}`);
    results.push({ id: candidate.id, kind: candidate.kind, state: "applied" });
  }
}
