import {
  createContext,
  differs,
  type Entity,
  type ModelDocument,
  type Profile,
} from "./model-context.ts";
import { bpmnActivityIds } from "./vocabulary.ts";

export const messageKinds = ["message", "multiple", "parallel-multiple"];
const payloadKinds = [...messageKinds, "error", "escalation", "signal"];
const gatewayTriggerKinds = ["message", "signal", "timer", "conditional", "multiple"];
type Context = ReturnType<typeof createContext>;

interface Connection {
  readonly kind: string;
  readonly source: Entity;
  readonly target: Entity;
  readonly existingId?: string;
}

function sequenceFlowIssue(
  context: Context,
  { source, target, existingId }: Connection,
): string | undefined {
  const sourceScope = context.scopes.get(source.id);
  const targetScope = context.scopes.get(target.id);
  if (differs(sourceScope?.participantId, targetScope?.participantId))
    return "Sequence Flow cannot cross participants.";
  if (differs(sourceScope?.processId, targetScope?.processId))
    return "Sequence Flow cannot cross a Process or Sub-Process boundary.";
  const incoming = context.incoming(target.id, "sequence-flow");
  if (context.kind(source) !== "event-based-gateway") {
    if (
      incoming.some((edge) => {
        const previous = context.entity(edge.sourceId);
        return (
          edge.id !== existingId && previous && context.kind(previous) === "event-based-gateway"
        );
      })
    )
      return "A branch selected by an Event-Based Gateway cannot have another incoming Sequence Flow.";
    return;
  }
  const receiveTask = context.kind(target) === "task" && context.taskKind(target) === "receive";
  const catchEvent =
    context.kind(target) === "intermediate-catch-event" &&
    gatewayTriggerKinds.includes(context.eventKind(target));
  if (!receiveTask && !catchEvent)
    return "An Event-Based Gateway requires a Receive Task or an eligible Intermediate Catch Event.";
  if (incoming.some((edge) => edge.id !== existingId))
    return "A branch selected by an Event-Based Gateway cannot have another incoming Sequence Flow.";
  if (receiveTask && context.attachedActivities.has(target.id))
    return "An Event-Based Gateway cannot route to a Receive Task with a Boundary Event.";
  if (receiveTask || context.eventKind(target) === "message") {
    const incompatibleBranch = context.outgoing(source.id, "sequence-flow").some((edge) => {
      const other = context.entity(edge.targetId);
      return (
        edge.id !== existingId &&
        other &&
        (receiveTask
          ? context.eventKind(other) === "message"
          : context.taskKind(other) === "receive")
      );
    });
    if (incompatibleBranch)
      return "An Event-Based Gateway cannot mix Receive Tasks with message-catching branches.";
  }
}

function messageFlowIssue(
  context: Context,
  { source, target, existingId }: Connection,
): string | undefined {
  if (
    context.ambiguousParticipants.has(source.id) ||
    context.ambiguousParticipants.has(target.id)
  ) {
    return "Set the Participant ID on each Message Flow endpoint whose Process belongs to multiple pools.";
  }
  if (
    context.scopes.get(source.id)?.participantId === context.scopes.get(target.id)?.participantId
  ) {
    return "Message Flow requires different participants. Assign Participant IDs or connect a separate Pool.";
  }
  const sourceKind = context.kind(source);
  const targetKind = context.kind(target);
  const sourceEvent = sourceKind === "end-event" || sourceKind === "intermediate-throw-event";
  const targetEvent =
    targetKind === "start-event" ||
    targetKind === "boundary-event" ||
    targetKind === "intermediate-catch-event";
  if (sourceEvent && !messageKinds.includes(context.eventKind(source)))
    return "The sending event needs a Message or Multiple result.";
  if (targetEvent && !messageKinds.includes(context.eventKind(target)))
    return "The receiving event needs a Message or Multiple trigger.";
  if (sourceKind === "task" && context.taskKind(source) === "receive")
    return "A Receive Task can receive a Message Flow.";
  if (targetKind === "task" && context.taskKind(target) === "send")
    return "A Send Task can send a Message Flow.";
  if (
    sourceEvent &&
    (sourceKind !== "end-event" || context.eventKind(source) !== "multiple") &&
    context.outgoing(source.id, "message-flow").some((edge) => edge.id !== existingId)
  ) {
    return "This sending event allows one outgoing Message Flow.";
  }
  if (
    targetEvent &&
    targetKind !== "start-event" &&
    context.incoming(target.id, "message-flow").some((edge) => edge.id !== existingId)
  ) {
    return "This receiving event allows one incoming Message Flow.";
  }
}

function dataFlowIssue(context: Context, data: Entity, consumer: Entity): string | undefined {
  if (
    !bpmnActivityIds.includes(context.kind(consumer)) &&
    !payloadKinds.includes(context.eventKind(consumer))
  ) {
    return "Data Association requires an activity or an event that carries data.";
  }
  if (context.kind(data) === "data-object" && !context.dataInScope(data, consumer)) {
    return "The Data Object is outside the scope of this activity or event.";
  }
}

export function connectionIssue(context: Context, connection: Connection): string | undefined {
  switch (connection.kind) {
    case "sequence-flow":
      return sequenceFlowIssue(context, connection);
    case "message-flow":
      return messageFlowIssue(context, connection);
    case "data-input-association":
      return dataFlowIssue(context, connection.source, connection.target);
    case "data-output-association":
      return dataFlowIssue(context, connection.target, connection.source);
  }
}

/** Supplies property- and scope-dependent restrictions after the shared endpoint matrix check. */
export function createBpmnConnectionCheck(document: ModelDocument, profile: Profile) {
  const context = createContext(document, profile);
  return (edgeTypeId: string, sourceId: string, targetId: string): string | undefined => {
    const kind = context.edgeTypes.get(edgeTypeId);
    const source = context.entity(sourceId);
    const target = context.entity(targetId);
    if (kind && source && target) return connectionIssue(context, { kind, source, target });
  };
}
