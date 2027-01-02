import assert from "node:assert/strict";
import {
  PLANNING_SOURCE_TYPES,
  type PlanningNodeKind,
} from "../../subsystems/progress/planning/model.ts";
import { composeModelProfile } from "../composition.js";
import type { Entity, ObjectMetadata, Operation, Profile, Properties } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import {
  planningAddNodeOperations,
  planningAttachOperations,
  planningAttachTaskOperations,
  planningCreateOperations,
  planningSetScheduleOperations,
} from "../planning-operations.js";
import { ProfileRegistry } from "../profiles.js";

/** Semantic fixture only; native-source tests separately create real TaskContracts. */
export function planningTaskEntity(
  profile: Profile,
  id: string,
  properties: Properties = {},
  metadata?: ObjectMetadata,
): Entity {
  const type = profile.nodeTypes.find(
    (candidate) => candidate.sourceKind === "dot-local" && candidate.localTypeId === "work_item",
  );
  assert(type, "The composed profile must expose canonical work items");
  return {
    id,
    type: type.id,
    label: `Task ${id}`,
    properties: {
      sourceType: "work_item",
      sourceId: `source-${id}`,
      sourcePath: `work-items/${id}.md`,
      sourceChecksum: "a".repeat(64),
      sourcePartial: false,
      taskQueueId: "delivery",
      taskOwner: "owner-a",
      status: "planned",
      ...properties,
    },
    ...(metadata === undefined ? {} : { metadata }),
  };
}

/**
 * Semantic fixture for a native planning source entity (planning_scope and
 * siblings). Mirrors {@link planningTaskEntity}: source-backed, complete and
 * read-only through diagram operations.
 */
export function planningNativeEntity(
  profile: Profile,
  kind: PlanningNodeKind,
  id: string,
  properties: Properties = {},
  metadata?: ObjectMetadata,
): Entity {
  const sourceType = PLANNING_SOURCE_TYPES[kind];
  const type = profile.nodeTypes.find(
    (candidate) =>
      candidate.sourceKind === "dot-local" &&
      candidate.systemId === "progress" &&
      candidate.localTypeId === sourceType,
  );
  assert(type, `The composed profile must expose native ${sourceType}`);
  return {
    id,
    type: type.id,
    label: `${kind} ${id}`,
    properties: {
      sourceType,
      sourceId: `source-${id}`,
      sourcePath: `${sourceType}/${id}.md`,
      sourceChecksum: "b".repeat(64),
      sourcePartial: false,
      status: "planned",
      ...properties,
    },
    ...(metadata === undefined ? {} : { metadata }),
  };
}

export function planningFixture(primary = "planning") {
  const registry = new ProfileRegistry(),
    pin = registry.get(primary);
  const profile = composeModelProfile(
    { profile: { id: pin.id, version: pin.version } },
    registry.list(),
  );
  let document = createDocument(
    { id: "planning-test", name: "Planning test", profileId: primary },
    profile,
  );
  const apply = (operations: Operation[]) => {
    if (operations.length) document = applyOperations(document, profile, operations);
    return document;
  };
  return {
    get document() {
      return document;
    },
    profile,
    apply,
    scope(id: string) {
      return apply(
        planningCreateOperations(document, profile, {
          scopeId: id,
          label: id,
          viewId: `view-${id}`,
        }),
      );
    },
    add(id: string, kind: PlanningNodeKind, parentId?: string, properties?: Properties) {
      return apply(
        planningAddNodeOperations(document, profile, {
          id,
          kind,
          label: id,
          ...(parentId ? { parentId, relationshipId: `contains-${parentId}-${id}` } : {}),
          ...(properties ? { properties } : {}),
        }),
      );
    },
    task(id: string, properties?: Properties, metadata?: ObjectMetadata) {
      return apply([
        { kind: "createEntity", entity: planningTaskEntity(profile, id, properties, metadata) },
      ]);
    },
    native(kind: PlanningNodeKind, id: string, properties?: Properties, metadata?: ObjectMetadata) {
      return apply([
        {
          kind: "createEntity",
          entity: planningNativeEntity(profile, kind, id, properties, metadata),
        },
      ]);
    },
    /** Attach any planning entity (native or legacy) under a scope/phase. */
    attachAny(entityId: string, parentId: string) {
      return apply(
        planningAttachOperations(document, profile, {
          entityId,
          parentId,
          relationshipId: `contains-${parentId}-${entityId}`,
        }),
      );
    },
    attach(taskId: string, parentId: string) {
      return apply(
        planningAttachTaskOperations(document, profile, {
          taskId,
          parentId,
          relationshipId: `contains-${parentId}-${taskId}`,
        }),
      );
    },
    schedule(taskId: string, scopeId: string, startDate: string | null, finishDate: string | null) {
      return apply(
        planningSetScheduleOperations(document, profile, {
          taskId,
          scopeId,
          startDate,
          finishDate,
          relationshipId: `schedule-${scopeId}-${taskId}`,
        }),
      );
    },
  };
}
