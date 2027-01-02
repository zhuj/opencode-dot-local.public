import { poolMemberships } from "../subsystems/bpmn/membership.ts";
import { planPoolMembership } from "./bpmn-membership-editing.js";
import { isContainerType } from "./container-presentation.js";
import {
  type DiagramView,
  DomainError,
  type ModelDocument,
  type Operation,
  type Profile,
} from "./contracts.js";
import { applyOperations } from "./domain.js";

export interface ContainerEditPlan {
  operations: Operation[];
  affectedIds: string[];
  summary: string;
}
/** BPMN fields and context edges have different authorities; only occurrence pairing is view-local. */
export function planContainerEdit(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  input: {
    containerOccurrenceId: string;
    memberOccurrenceIds: readonly string[];
    remove?: boolean;
    move?: boolean;
  },
  id: () => string,
): ContainerEditPlan {
  const containerOccurrence = view.nodes[input.containerOccurrenceId],
    container = containerOccurrence && document.entities[containerOccurrence.entityId];
  const type = container && profile.nodeTypes.find((type) => type.id === container.type);
  if (!container || !type || !isContainerType(type, profile.id))
    throw new DomainError("CONTAINER_NOT_FOUND", "Choose a group or pool.", [], 404);
  const occurrences = [...new Set(input.memberOccurrenceIds)]
    .map((id) => view.nodes[id])
    .filter((node) => node && node.id !== containerOccurrence.id);
  if (!occurrences.length)
    throw new DomainError("MEMBERS_REQUIRED", "Choose members to add or remove.");
  const nativePool =
    (type.systemId ?? profile.id) === "bpmn" &&
    (type.localTypeId ?? type.id.split(":").at(-1)) === "participant";
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const nativeIds = new Set(
    occurrences
      .filter((node) => {
        const memberType = types.get(document.entities[node.entityId]?.type);
        return (
          nativePool &&
          (memberType?.systemId ?? profile.id) === "bpmn" &&
          !!memberType?.properties?.participantId
        );
      })
      .map((node) => node.entityId),
  );
  if (input.remove) {
    const memberships = new Map(
      poolMemberships(document, profile).map((row) => [row.memberId, row.poolId]),
    );
    for (const id of nativeIds) if (memberships.get(id) !== container.id) nativeIds.delete(id);
  }
  const operations: Operation[] = [],
    affectedIds = new Set<string>();
  if (nativeIds.size) {
    const plan = planPoolMembership(document, profile, {
      memberIds: [...nativeIds],
      poolId: input.remove ? null : container.id,
    });
    operations.push(...plan.operations);
    plan.affectedIds.forEach((id) => affectedIds.add(id));
  }
  const contextType = profile.edgeTypes.find(
    (type) =>
      (type.systemId === "integration" && type.localTypeId === "context-member-of") ||
      type.id === "integration:context-member-of",
  );
  const hints: NonNullable<Extract<Operation, { kind: "updateViewLayout" }>["nodeHints"]> = {};
  for (const node of occurrences) {
    const existing =
      contextType &&
      Object.values(document.relationships).filter(
        (edge) =>
          edge.type === contextType.id &&
          edge.sourceId === node.entityId &&
          edge.targetId === container.id,
      );
    if (input.remove) {
      if (!nativeIds.has(node.entityId) && !existing?.length)
        throw new DomainError(
          "MEMBERSHIP_OWNER_REQUIRED",
          "This object has no editable context membership in the selected container. Native Process/Lane membership is changed through its owner scope fields.",
          [],
          409,
        );
      for (const edge of existing ?? [])
        operations.push({ kind: "deleteRelationship", relationshipId: edge.id });
    } else if (!nativeIds.has(node.entityId)) {
      if (!contextType)
        throw new DomainError(
          "CONTEXT_MEMBERSHIP_UNAVAILABLE",
          "This profile has no explicit context membership relationship.",
          [],
          409,
        );
      if (input.move) {
        const previousOccurrence = view.nodeHints?.[node.id]?.containerOccurrenceId;
        const previousTarget = previousOccurrence && view.nodes[previousOccurrence]?.entityId;
        if (previousTarget && previousTarget !== container.id)
          for (const edge of Object.values(document.relationships))
            if (
              edge.type === contextType.id &&
              edge.sourceId === node.entityId &&
              edge.targetId === previousTarget
            )
              operations.push({ kind: "deleteRelationship", relationshipId: edge.id });
      }
      if (!existing?.length) {
        const relationshipId = `membership-${id()}`;
        operations.push({
          kind: "createRelationship",
          relationship: {
            id: relationshipId,
            type: contextType.id,
            sourceId: node.entityId,
            targetId: container.id,
            properties: {},
          },
        });
        if (view.id !== "@all")
          operations.push({
            kind: "addEdgeOccurrence",
            viewId: view.id,
            occurrence: {
              id: `edge-${id()}`,
              relationshipId,
              sourceOccurrenceId: node.id,
              targetOccurrenceId: containerOccurrence.id,
            },
          });
      }
    }
    const hint = { ...view.nodeHints?.[node.id] };
    if (input.remove) {
      if (hint.containerOccurrenceId === containerOccurrence.id) delete hint.containerOccurrenceId;
    } else hint.containerOccurrenceId = containerOccurrence.id;
    hints[node.id] = Object.keys(hint).length ? hint : null;
    affectedIds.add(node.entityId);
  }
  operations.push({ kind: "updateViewLayout", viewId: view.id, nodeHints: hints });
  // Same final-state domain validation used by the guarded writer; this does not persist anything.
  applyOperations(document, profile, operations);
  return {
    operations,
    affectedIds: [...affectedIds],
    summary:
      (input.remove ? "Remove membership for " : "Assign membership for ") +
      affectedIds.size +
      " source objects. BPMN scope changes and explicit context relationships are committed together; other views keep their layout.",
  };
}
