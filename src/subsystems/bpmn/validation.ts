import { connectionIssue, messageKinds } from "./connection-rules.ts";
import {
  createContext,
  type Diagnostic,
  differs,
  issue,
  type ModelDocument,
  type Profile,
} from "./model-context.ts";
import { bpmnActivityIds } from "./vocabulary.ts";

export { createBpmnConnectionCheck } from "./connection-rules.ts";

const conditionedSources = [
  ...bpmnActivityIds,
  "exclusive-gateway",
  "inclusive-gateway",
  "complex-gateway",
];

export function validateBpmn(document: ModelDocument, profile: Profile): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const context = createContext(document, profile, (diagnostic) => diagnostics.push(diagnostic));
  for (const entity of context.entities.values()) {
    const refs = context.references.get(entity.id) ?? {};
    const scope = context.scopes.get(entity.id);
    const parent = scope?.processId ? context.topLevelProcess(scope.processId) : undefined;
    const linkedScope = refs.activityId ? context.scopes.get(refs.activityId) : undefined;
    const laneScope = refs.laneId ? context.scopes.get(refs.laneId) : undefined;
    const poolProcess = scope?.participantId
      ? context.parentProcess(scope.participantId)
      : undefined;
    if (
      differs(scope?.processId, linkedScope?.processId) ||
      differs(scope?.processId, laneScope?.processId) ||
      differs(scope?.participantId, linkedScope?.participantId) ||
      differs(scope?.participantId, laneScope?.participantId) ||
      differs(scope?.participantId, parent?.participantId) ||
      differs(parent?.root, poolProcess)
    ) {
      diagnostics.push(
        issue(
          "bpmn_scope_conflict",
          "The BPMN Process, Participant, Lane and attached activity must identify consistent scopes.",
          entity.id,
        ),
      );
    }
    if (refs.messageId && !messageKinds.includes(context.eventKind(entity))) {
      diagnostics.push(
        issue(
          "bpmn_event_message",
          "A Message ID requires an event with a Message or Multiple kind.",
          entity.id,
          refs.messageId,
        ),
      );
    }
    const process = scope?.processId ? context.entity(scope.processId) : undefined;
    if (
      context.kind(entity) === "start-event" &&
      context.eventKind(entity) !== "none" &&
      process &&
      context.kind(process) === "sub-process"
    ) {
      diagnostics.push(
        issue(
          "bpmn_subprocess_start",
          "A Start Event in an embedded Sub-Process uses the None trigger.",
          entity.id,
          process.id,
        ),
      );
    }
    if (context.kind(entity) !== "boundary-event") continue;
    if (!Object.hasOwn(entity.properties, "activityId")) {
      diagnostics.push({
        code: "bpmn_unattached_boundary_event",
        message: "Set the Attached activity ID to complete this Boundary Event.",
        elementIds: [entity.id],
        severity: "warning",
      });
    }
    if (
      context.eventKind(entity) === "error" &&
      context.property(entity, "interrupting") === false
    ) {
      diagnostics.push(
        issue(
          "bpmn_boundary_error",
          "An Error Boundary Event always interrupts the attached activity.",
          entity.id,
        ),
      );
    }
  }
  const defaults = new Map<string, string>();
  for (const { relationship, kind, source, target } of context.relationships) {
    const message = connectionIssue(context, { kind, source, target, existingId: relationship.id });
    if (message)
      diagnostics.push(
        issue("bpmn_invalid_connection", message, relationship.id, source.id, target.id),
      );
    if (kind === "message-flow") context.reference(relationship, "messageId", kind, "Message ID");
    if (kind !== "sequence-flow") continue;
    const condition = relationship.properties.condition;
    const conditional = typeof condition === "string" && condition.trim() !== "";
    const defaultFlow = relationship.properties.defaultFlow === true;
    if ((conditional || defaultFlow) && !conditionedSources.includes(context.kind(source))) {
      diagnostics.push(
        issue(
          "bpmn_flow_condition",
          "Conditions and default flows require an Activity or an Exclusive, Inclusive or Complex Gateway.",
          relationship.id,
          source.id,
        ),
      );
    }
    if (!defaultFlow) continue;
    if (conditional)
      diagnostics.push(
        issue(
          "bpmn_default_condition",
          "A default Sequence Flow cannot also have a condition.",
          relationship.id,
          source.id,
        ),
      );
    const prior = defaults.get(source.id);
    if (prior)
      diagnostics.push(
        issue(
          "bpmn_duplicate_default",
          "This source already has a default Sequence Flow.",
          source.id,
          prior,
          relationship.id,
        ),
      );
    else defaults.set(source.id, relationship.id);
  }
  return diagnostics;
}
