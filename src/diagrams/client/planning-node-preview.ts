import { planningNativeKindForSourceType } from "../../subsystems/progress/planning/vocabulary.ts";
import { planningDisplayProperties } from "../../subsystems/progress/planning-display.ts";
import type { PlanningNodeCreateRequest } from "../../subsystems/progress/requests.ts";
import type { Entity, ObjectMetadata, Operation, Profile, Properties } from "../contracts.js";
import { sha256Hex } from "../sha256.js";

/** Derive the default dialog slug from a title: lowercase words joined by single hyphens. */
export function planningNodeSlugFromTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .replace(/-{2,}/gu, "-")
    .slice(0, 200);
}

/** Mirror of the server CreationNameSchema slug rule, checked before submit. */
export function isValidPlanningNodeSlug(slug: string): boolean {
  return (
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug) && new TextEncoder().encode(slug).byteLength <= 200
  );
}

/**
 * Reserve exactly the native writer's source identity before sending the
 * retry-safe request. The id formula mirrors `nativeId` in
 * dot-local/source-identities.ts (SHA-256 of the JSON `[type, id]` pair),
 * reimplemented with the client digest so preview and projection agree.
 */
export function planningNodePreview(
  request: PlanningNodeCreateRequest,
  profile: Profile,
): { entity: Entity; operations: Operation[] } {
  if (!request.name)
    throw new Error("Reserve a stable planning node slug before queueing creation.");
  const sourceId = request.name.toLowerCase();
  const kind = planningNativeKindForSourceType(request.type);
  if (!kind) throw new Error("The requested planning node type is not a native planning type.");
  const type = profile.nodeTypes.find(
    (candidate) =>
      candidate.sourceKind === "dot-local" &&
      (candidate.systemId ?? profile.id) === "progress" &&
      (candidate.localTypeId ?? candidate.id) === request.type,
  );
  if (!type) throw new Error(`The native ${request.type} type is unavailable in this model.`);
  const digest = sha256Hex(
    new TextEncoder().encode(JSON.stringify([request.type, sourceId])),
  ).slice(0, 40);
  const display: Record<string, unknown> = {
    name: sourceId,
    title: request.title,
    description: request.description ?? "",
    outcome: request.description || request.title,
    nextAction: `Begin: ${request.title}`,
    status: "planned",
    ...(request.owner === undefined ? {} : { owner: request.owner }),
    ...(request.type === "planning_scope"
      ? {
          ...(request.horizonStart === undefined ? {} : { horizonStart: request.horizonStart }),
          ...(request.horizonFinish === undefined ? {} : { horizonFinish: request.horizonFinish }),
          ...(request.statusDate === undefined ? {} : { statusDate: request.statusDate }),
        }
      : {}),
    ...(request.type === "planning_milestone"
      ? {
          ...(request.date === undefined ? {} : { date: request.date }),
          ...(request.evidence === undefined ? {} : { evidence: request.evidence }),
        }
      : {}),
    ...(request.type === "planning_sync_point"
      ? {
          ...(request.date === undefined ? {} : { date: request.date }),
          policy: request.policy ?? "all",
          ...(request.quorum === undefined ? {} : { quorum: request.quorum }),
        }
      : {}),
  };
  const properties: Properties = {
    ...planningDisplayProperties(request.type, display),
    sourceType: request.type,
    sourceId,
    sourcePartial: false,
  };
  for (const [key, value] of Object.entries(display))
    if (Object.hasOwn(type.properties ?? {}, key) && typeof value === "string")
      properties[key] = value;
  // Mirror the repository projection: native typed dependencies/readiness
  // ride entity metadata so optimistic Gantt rows synthesize the same links
  // and gates as the persisted projection.
  const metadata: ObjectMetadata = {};
  if (
    (request.type === "planning_milestone" || request.type === "planning_sync_point") &&
    request.dependencies !== undefined &&
    request.dependencies.length > 0
  )
    metadata.planningDependencies = request.dependencies.map((dependency) => ({
      targetType: dependency.targetType,
      targetId: dependency.targetId.toLowerCase(),
      type: dependency.type ?? "FS",
      lagDays: dependency.lagDays ?? 0,
    }));
  if (
    request.type === "planning_sync_point" &&
    request.readinessInputs !== undefined &&
    request.readinessInputs.length > 0
  )
    metadata.readinessInputs = request.readinessInputs.map((input) => ({
      ...input,
      targetId: input.targetId.toLowerCase(),
    }));
  // Source bytes, checksum, file path and timestamps are supplied only by the
  // native writer. This is a UI projection; these operations are never sent to /changes.
  const entity: Entity = {
    id: `source-${digest}`,
    type: type.id,
    label: request.title,
    properties,
    ...(Object.keys(metadata).length ? { metadata } : {}),
    ...(type.ports ? { ports: structuredClone(type.ports) } : {}),
  };
  return { entity, operations: [{ kind: "createEntity", entity }] };
}
