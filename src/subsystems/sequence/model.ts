import {
  createModelingContext,
  type ModelingContext,
  type ModelingDocument,
  type ModelingNode,
  type ModelingProfile,
  topologicalRanks,
} from "../data-type/modeling-context.ts";

export const SEQUENCE_OWNERSHIP = [
  "sequence:has-lifeline",
  "sequence:contains",
  "sequence:has-operand",
] as const;
/** Scope is source ownership, never canvas position. All walks are bounded even for invalid input. */
export function sequenceScope(
  ctx: ModelingContext,
  id: string,
): { root?: ModelingNode; ancestors: ModelingNode[]; cycle: boolean } {
  const seen = new Set<string>(),
    ancestors: ModelingNode[] = [];
  let current = ctx.document.entities[id];
  while (current) {
    if (seen.has(current.id)) return { ancestors, cycle: true };
    seen.add(current.id);
    if (ctx.is(current, "sequence:interaction")) return { root: current, ancestors, cycle: false };
    const parent = ctx.parent(current.id, SEQUENCE_OWNERSHIP);
    if (!parent) break;
    ancestors.push(parent);
    current = parent;
  }
  return { ancestors, cycle: false };
}
export function sequenceMessageEvents(ctx: ModelingContext, message: ModelingNode) {
  return {
    send: ctx.reference(message, "sendEventRef", ["sequence:event"]),
    receive: ctx.reference(message, "receiveEventRef", ["sequence:event"]),
  };
}
/** Returns the authored partial order plus message/execution causal constraints, not a total order. */
export function buildSequenceOrder(
  document: ModelingDocument,
  profile: ModelingProfile,
  interactionId?: string,
) {
  const ctx = createModelingContext(document, profile);
  const events = ctx
    .of("sequence", "event")
    .filter((event) => !interactionId || sequenceScope(ctx, event.id).root?.id === interactionId);
  const ids = new Set(events.map((event) => event.id));
  const links: { sourceId: string; targetId: string; reason: string; relationshipId?: string }[] =
    ctx
      .rels("sequence", "precedes")
      .filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId))
      .map((edge) => ({
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        reason: "authored",
        relationshipId: edge.id,
      }));
  for (const message of ctx.rels("sequence", "message")) {
    const { send, receive } = sequenceMessageEvents(ctx, message);
    if (send && receive && ids.has(send.id) && ids.has(receive.id))
      links.push({
        sourceId: send.id,
        targetId: receive.id,
        reason: "message",
        relationshipId: message.id,
      });
    const reply = ctx.reference(message, "replyToMessageRef", ["sequence:message"]);
    const callReceive = reply && sequenceMessageEvents(ctx, reply).receive;
    if (send && callReceive && ids.has(send.id) && ids.has(callReceive.id))
      links.push({
        sourceId: callReceive.id,
        targetId: send.id,
        reason: "reply",
        relationshipId: message.id,
      });
  }
  for (const execution of ctx.of("sequence", "execution")) {
    const start = ctx.target(execution.id, "sequence:starts-at"),
      finish = ctx.target(execution.id, "sequence:finishes-at");
    if (start && finish && ids.has(start.id) && ids.has(finish.id))
      links.push({ sourceId: start.id, targetId: finish.id, reason: "execution" });
  }
  return {
    events,
    links,
    ...topologicalRanks(
      events.map((item) => item.id),
      links,
    ),
  };
}
