import {
  createModelingContext,
  DATA_DEFINITION_IDS,
  type ModelingContext,
  type ModelingDocument,
  type ModelingNode,
  type ModelingProfile,
} from "../data-type/modeling-context.ts";
import {
  buildSequenceOrder,
  SEQUENCE_OWNERSHIP,
  sequenceMessageEvents,
  sequenceScope,
} from "./model.ts";

export function checkSequence(ctx: ModelingContext): void {
  const root = (id: string) => sequenceScope(ctx, id).root;
  const partial = (item: ModelingNode, code: string, message: string, ids = [item.id]) =>
    ctx.report(
      code,
      message,
      ids,
      ctx.text(root(item.id) ?? item, "completeness", "partial") === "complete"
        ? "error"
        : "warning",
    );
  const sameRoot = (a: ModelingNode, b: ModelingNode, edgeId?: string) => {
    const left = root(a.id),
      right = root(b.id);
    if (left && right && left.id !== right.id)
      ctx.report(
        "sequence_cross_interaction",
        "Sequence structure must stay within one interaction.",
        [edgeId ?? a.id, a.id, b.id],
      );
  };
  const conditions = (item: ModelingNode) =>
    sequenceScope(ctx, item.id)
      .ancestors.filter((ancestor) => {
        if (!ctx.is(ancestor, "sequence:operand")) return false;
        const fragment = ctx.parent(ancestor.id, ["sequence:has-operand"]);
        return fragment && ["alt", "opt", "loop"].includes(ctx.text(fragment, "operator"));
      })
      .map((item) => item.id)
      .sort()
      .join("\u0000");
  const conditionalMatch = (a: ModelingNode, b: ModelingNode, id: string) => {
    if (conditions(a) !== conditions(b))
      ctx.report(
        "sequence_conditional_scope",
        "Message ends and execution bounds must share the same conditional/loop operand scope in this supported subset.",
        [id, a.id, b.id],
      );
  };
  for (const item of ctx.of("sequence")) {
    if (!ctx.is(item, "sequence:interaction")) ctx.owned(item, SEQUENCE_OWNERSHIP);
    if (sequenceScope(ctx, item.id).cycle)
      ctx.report("sequence_ownership_cycle", "Sequence ownership cannot contain cycles.", [
        item.id,
      ]);
    if (ctx.is(item, "sequence:lifeline") && !ctx.text(item, "roleName").trim())
      ctx.report(
        "sequence_role_name",
        "Each lifeline is a named role, even when two roles represent the same subject.",
        [item.id],
      );
    if (ctx.is(item, "sequence:event")) {
      const lifeline = ctx.single(item.id, "sequence:on-lifeline");
      if (lifeline) sameRoot(item, lifeline);
    }
    if (ctx.is(item, "sequence:fragment")) {
      const operands = ctx.uniqueMembers(item, "sequence:has-operand", false),
        operator = ctx.text(item, "operator", "alt");
      const expected = operator === "ref" ? 0 : ["alt", "par"].includes(operator) ? 2 : 1;
      if (
        (operator === "ref" && operands.length) ||
        (!["alt", "par", "ref"].includes(operator) && operands.length > 1)
      )
        ctx.report(
          "sequence_operand_count",
          "This fragment operator does not allow this number of operands.",
          [item.id, ...operands.map((item) => item.id)],
        );
      if (operands.length < expected)
        partial(
          item,
          "sequence_operand_missing",
          `${operator} needs ${expected === 2 ? "at least two" : "one"} operand${expected === 2 ? "s" : ""}.`,
        );
      if (operator === "ref") {
        const reference = ctx.reference(item, "referencedInteractionRef", ["sequence:interaction"]);
        if (!reference) partial(item, "sequence_ref_missing", "Choose the referenced interaction.");
        if (reference && reference.id === root(item.id)?.id)
          ctx.report(
            "sequence_recursive_reference",
            "Directly self-referencing interactions are outside the supported expansion subset.",
            [item.id, reference.id],
          );
      } else if (ctx.property(item, "referencedInteractionRef"))
        ctx.report(
          "sequence_reference_operator",
          "Only a ref fragment can name a referenced interaction.",
          [item.id],
        );
      if (operator === "loop") {
        const min = ctx.number(item, "minIterations"),
          max = ctx.text(item, "maxIterations", "*");
        if (
          max !== "*" &&
          (!/^\d+$/.test(max) || !Number.isSafeInteger(Number(max)) || Number(max) < min)
        )
          ctx.report(
            "sequence_loop_bounds",
            "Loop maximum must be * or an integer at least the minimum.",
            [item.id],
          );
      }
      if (["alt", "opt", "loop"].includes(operator))
        for (const operand of operands)
          if (!ctx.text(operand, "guard").trim())
            partial(
              operand,
              "sequence_guard_missing",
              "Write the operand's guard (or explicit else).",
            );
    }
    if (ctx.is(item, "sequence:execution")) {
      const lifeline = ctx.single(item.id, "sequence:execution-on"),
        start = ctx.single(item.id, "sequence:starts-at"),
        finish = ctx.single(item.id, "sequence:finishes-at");
      if (lifeline) sameRoot(item, lifeline);
      if (start && finish) {
        if (start.id === finish.id)
          ctx.report(
            "sequence_execution_bounds",
            "Execution start and finish are distinct events.",
            [item.id, start.id],
          );
        conditionalMatch(start, finish, item.id);
        conditionalMatch(item, start, item.id);
      }
      for (const event of [start, finish])
        if (event) {
          sameRoot(item, event);
          const eventLifeline = ctx.target(event.id, "sequence:on-lifeline");
          if (lifeline && eventLifeline && lifeline.id !== eventLifeline.id)
            ctx.report(
              "sequence_execution_lifeline",
              "Execution bounds must occur on its lifeline.",
              [item.id, event.id, lifeline.id],
            );
        }
    }
  }
  const claimed = new Map<string, string>();
  for (const message of ctx.rels("sequence", "message")) {
    const source = ctx.document.entities[message.sourceId],
      target = ctx.document.entities[message.targetId];
    if (source && target) sameRoot(source, target, message.id);
    const { send, receive } = sequenceMessageEvents(ctx, message);
    if (!send || !receive)
      ctx.report(
        "sequence_message_events",
        "A message needs canonical send and receive event references.",
        [message.id],
      );
    if (send && receive) {
      if (send.id === receive.id)
        ctx.report(
          "sequence_message_events",
          "A message's send and receive events must be distinct.",
          [message.id, send.id],
        );
      sameRoot(send, receive, message.id);
      conditionalMatch(send, receive, message.id);
    }
    for (const [event, endpoint, expectedKind] of [
      [send, source, "send"],
      [receive, target, "receive"],
    ] as const)
      if (event) {
        if (ctx.text(event, "eventKind") !== expectedKind)
          ctx.report(
            "sequence_event_kind",
            `The ${expectedKind} reference must target a ${expectedKind} event.`,
            [message.id, event.id],
          );
        const lifeline = ctx.target(event.id, "sequence:on-lifeline");
        if (lifeline && endpoint && lifeline.id !== endpoint.id)
          ctx.report(
            "sequence_message_lifeline",
            "Message endpoint and event lifeline must agree.",
            [message.id, event.id, endpoint.id],
          );
        if (endpoint) sameRoot(event, endpoint, message.id);
        const previous = claimed.get(event.id);
        if (previous && previous !== message.id)
          ctx.report(
            "sequence_reused_message_event",
            "A send/receive occurrence belongs to one canonical message.",
            [previous, message.id, event.id],
          );
        claimed.set(event.id, message.id);
      }
    ctx.reference(message, "payloadTypeRef", DATA_DEFINITION_IDS);
    ctx.reference(message, "signatureRef", ["class:operation"]);
    const reply = ctx.reference(message, "replyToMessageRef", ["sequence:message"]);
    if (reply) {
      if (
        ctx.text(message, "messageKind") !== "reply" ||
        ctx.text(reply, "messageKind", "sync-call") !== "sync-call"
      )
        ctx.report(
          "sequence_reply_kind",
          "A reply reference connects a reply to a synchronous call.",
          [message.id, reply.id],
        );
      if (
        ctx.document.relationships[reply.id]?.sourceId !== message.targetId ||
        ctx.document.relationships[reply.id]?.targetId !== message.sourceId
      )
        ctx.report("sequence_reply_endpoints", "A reply reverses its call's lifeline roles.", [
          message.id,
          reply.id,
        ]);
    }
  }
  for (const edge of ctx.rels("sequence", "precedes")) {
    const source = ctx.document.entities[edge.sourceId],
      target = ctx.document.entities[edge.targetId];
    if (!source || !target) continue;
    sameRoot(source, target, edge.id);
    const left = sequenceScope(ctx, source.id).ancestors,
      right = sequenceScope(ctx, target.id).ancestors;
    for (const a of left.filter((node) => ctx.is(node, "sequence:operand"))) {
      const fragment = ctx.parent(a.id, ["sequence:has-operand"]);
      if (!fragment || ctx.text(fragment, "operator") !== "alt") continue;
      const opposite = right.find(
        (node) =>
          ctx.is(node, "sequence:operand") &&
          ctx.parent(node.id, ["sequence:has-operand"])?.id === fragment.id,
      );
      if (opposite && opposite.id !== a.id)
        ctx.report(
          "sequence_exclusive_order",
          "Events in exclusive alternatives cannot be ordered against one another.",
          [edge.id, a.id, opposite.id],
        );
    }
  }
  const order = buildSequenceOrder(ctx.document, ctx.profile);
  if (order.cyclic.length)
    ctx.report(
      "sequence_order_cycle",
      "Authored order, message causality, and execution bounds must form an acyclic partial order.",
      order.cyclic,
    );
  for (const interaction of ctx.of("sequence", "interaction"))
    if (ctx.text(interaction, "completeness", "partial") === "complete") {
      const scope = new Set(
        ctx
          .of("sequence")
          .filter((item) => root(item.id)?.id === interaction.id)
          .map((item) => item.id),
      );
      for (const diagnostic of ctx.diagnostics)
        if (diagnostic.severity === "warning" && diagnostic.elementIds.some((id) => scope.has(id)))
          diagnostic.severity = "error";
    }
}
export function validateSequence(document: ModelingDocument, profile: ModelingProfile) {
  const ctx = createModelingContext(document, profile);
  checkSequence(ctx);
  return ctx.diagnostics;
}
