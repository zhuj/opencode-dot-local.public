import {
  createModelingContext,
  type ModelingSystem,
  typeIdentity,
} from "../subsystems/data-type/modeling-context.ts";
import { objectReference } from "../subsystems/object-reference-values.ts";
import { sequenceScope } from "../subsystems/sequence/model.ts";
import {
  DomainError,
  type Entity,
  type ModelDocument,
  type Operation,
  type Profile,
  type Properties,
} from "./contracts.js";
import { modelingViewInclusion } from "./modeling-view-inclusion.js";
import { ALL_VIEW_ID } from "./packs/view-types.js";
import { projectRequestedRelationObjects } from "./relation-objects.js";

export const modelingOwnerEdges: Readonly<Record<string, string>> = {
  "data-type:field": "data-type:has-field",
  "data-type:enum-value": "data-type:has-value",
  "data-type:variant": "data-type:has-variant",
  "class:property": "class:owns-property",
  "class:operation": "class:owns-operation",
  "class:parameter": "class:has-parameter",
  "sequence:lifeline": "sequence:has-lifeline",
  "sequence:event": "sequence:contains",
  "sequence:execution": "sequence:contains",
  "sequence:fragment": "sequence:contains",
  "sequence:operand": "sequence:has-operand",
  "er:attribute": "er:owns-attribute",
  "er:key": "er:owns-key",
  "er:key-member": "er:has-key-member",
  "er:foreign-key": "er:owns-foreign-key",
  "er:foreign-key-member": "er:has-foreign-key-member",
};
export const modelingTypeSlots: Readonly<Record<string, string>> = {
  "data-type:field": "data-type:field-type",
  "data-type:alias": "data-type:alias-of",
  "data-type:variant": "data-type:variant-type",
  "class:property": "class:property-type",
  "class:parameter": "class:parameter-type",
  "er:attribute": "er:attribute-type",
};
function fail(message: string, ...elementIds: string[]): never {
  throw new DomainError(
    "MODELING_INVALID_OPERATION",
    message,
    [{ code: "MODELING_INVALID_OPERATION", message, severity: "error", elementIds }],
    422,
  );
}
export function modelingNodeType(profile: Profile, canonical: string): string {
  const found = profile.nodeTypes.find((type) => typeIdentity(profile, type) === canonical);
  if (!found) fail(`The ${canonical} node type is unavailable in this model.`);
  return found.id;
}
export function modelingEdgeType(profile: Profile, canonical: string): string {
  const found = profile.edgeTypes.find((type) => typeIdentity(profile, type) === canonical);
  if (!found) fail(`The ${canonical} relationship is unavailable in this model.`);
  return found.id;
}
function unused(document: ModelDocument, ...ids: string[]) {
  if (new Set(ids).size !== ids.length) fail("New object IDs must be distinct.", ...ids);
  for (const id of ids)
    if (document.entities[id] || document.relationships[id])
      fail("This canonical object ID is already in use.", id);
}
function node(document: ModelDocument, id: string): Entity {
  const result = document.entities[id];
  if (!result) fail("Select an existing canonical node.", id);
  return result;
}
function include(
  document: ModelDocument,
  profile: Profile,
  viewId: string | undefined,
  entityIds: string[],
  relationshipIds: string[] = [],
  operations: readonly Operation[] = [],
): Operation[] {
  if (!viewId || viewId === ALL_VIEW_ID) return [];
  const view = document.views[viewId];
  if (!view) fail("The destination view is unavailable.", viewId);
  return modelingViewInclusion(document, profile, {
    viewId,
    viewTypeId: view.viewTypeId,
    entityIds,
    relationshipIds,
    operations,
    projectedEntities: projectRequestedRelationObjects({ ...document, profile }, entityIds),
    edgeOccurrences: Object.values(view.edges),
  });
}
function createEdge(
  profile: Profile,
  id: string,
  canonical: string,
  sourceId: string,
  targetId: string,
  properties: Properties = {},
  label?: string,
): Operation {
  return {
    kind: "createRelationship",
    relationship: {
      id,
      type: modelingEdgeType(profile, canonical),
      sourceId,
      targetId,
      properties,
      ...(label !== undefined ? { label } : {}),
    },
  };
}
export function modelingReference(
  profile: Profile,
  item: { id: string; type: string; properties?: Readonly<Properties> },
  edge = false,
): string {
  const type = (edge ? profile.edgeTypes : profile.nodeTypes).find((type) => type.id === item.type);
  if (!type) fail("The object has an unregistered type.", item.id);
  if (
    !edge &&
    type.sourceKind === "dot-local" &&
    typeof item.properties?.sourceType === "string" &&
    typeof item.properties.sourceId === "string"
  )
    return objectReference({ type: item.properties.sourceType, id: item.properties.sourceId });
  return objectReference({
    type: `${edge ? "edge" : "node"}:${typeIdentity(profile, type)}`,
    id: item.id,
  });
}

export interface ModelingAddNodeInput {
  id: string;
  system: ModelingSystem;
  kind: string;
  label: string;
  properties?: Properties;
  ownerId?: string;
  typeTargetId?: string;
  viewId?: string;
}
/** Creates canonical members and their one ownership/type slot in a single guarded batch. */
export function modelingAddNodeOperations(
  document: ModelDocument,
  profile: Profile,
  input: ModelingAddNodeInput,
): Operation[] {
  const canonical = `${input.system}:${input.kind}`,
    type = modelingNodeType(profile, canonical);
  const properties = { ...input.properties },
    ctx = createModelingContext(document, profile);
  const ownerKind = modelingOwnerEdges[canonical],
    slot = modelingTypeSlots[canonical];
  const typeDescriptor = profile.nodeTypes.find((item) => item.id === type)!;
  const ids = [input.id],
    relations: Operation[] = [],
    shown = [input.id],
    relationshipIds: string[] = [];
  if (input.ownerId) {
    const owner = node(document, input.ownerId);
    if (!ownerKind && canonical !== "use-case:use-case")
      fail("This node kind has no canonical owner slot.", input.id);
    const relationKind = ownerKind ?? "use-case:in-scope",
      relationId = `${input.id}-owner`;
    ids.push(relationId);
    relationshipIds.push(relationId);
    shown.push(owner.id);
    const inverted = canonical === "use-case:use-case";
    relations.push(
      createEdge(
        profile,
        relationId,
        relationKind,
        inverted ? input.id : owner.id,
        inverted ? owner.id : input.id,
      ),
    );
    if (typeDescriptor.properties?.ordinal && properties.ordinal === undefined) {
      properties.ordinal =
        Math.max(
          -1,
          ...ctx.children(owner.id, relationKind).map((item) => ctx.number(item, "ordinal")),
        ) + 1;
    }
  }
  if (typeDescriptor.properties?.ordinal && properties.ordinal === undefined)
    properties.ordinal = 0;
  if (canonical === "sequence:lifeline" && properties.roleName === undefined)
    properties.roleName = input.label;
  if (input.typeTargetId) {
    if (!slot) fail("This node kind has no type slot.", input.id);
    node(document, input.typeTargetId);
    const relationId = `${input.id}-type`;
    ids.push(relationId);
    relationshipIds.push(relationId);
    shown.push(input.typeTargetId);
    relations.push(createEdge(profile, relationId, slot, input.id, input.typeTargetId));
  }
  unused(document, ...ids);
  const operations: Operation[] = [
    { kind: "createEntity", entity: { id: input.id, type, label: input.label, properties } },
    ...relations,
  ];
  return [
    ...operations,
    ...include(document, profile, input.viewId, shown, relationshipIds, operations),
  ];
}

export function modelingLinkOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    type: string;
    sourceId: string;
    targetId: string;
    properties?: Properties;
    label?: string;
    viewId?: string;
  },
): Operation[] {
  unused(document, input.id);
  const requested = new Set(
    projectRequestedRelationObjects({ ...document, profile }, [input.sourceId, input.targetId]).map(
      (item) => item.id,
    ),
  );
  for (const id of [input.sourceId, input.targetId])
    if (!document.entities[id] && !requested.has(id))
      fail("Select an existing canonical node or relationship object.", id);
  if (input.type === "sequence:message")
    fail("Create a message with its send and receive events using the message editor.");
  const operations = [
    createEdge(
      profile,
      input.id,
      input.type,
      input.sourceId,
      input.targetId,
      input.properties,
      input.label,
    ),
  ];
  return [
    ...operations,
    ...include(
      document,
      profile,
      input.viewId,
      [input.sourceId, input.targetId],
      [input.id],
      operations,
    ),
  ];
}

export function modelingUpdateLinkOperations(
  document: ModelDocument,
  profile: Profile,
  input: Omit<Extract<Operation, { kind: "updateRelationship" }>, "kind"> & { viewId?: string },
): Operation[] {
  const existing = document.relationships[input.relationshipId];
  if (!existing) fail("Select an existing canonical relationship.", input.relationshipId);
  if (createModelingContext(document, profile).is(existing, "sequence:message"))
    fail("Edit messages together with their canonical send and receive events.", existing.id);
  const { viewId, ...update } = input;
  const operations: Operation[] = [{ kind: "updateRelationship", ...update }];
  return [
    ...operations,
    ...include(
      document,
      profile,
      viewId,
      [input.sourceId ?? existing.sourceId, input.targetId ?? existing.targetId],
      [existing.id],
      operations,
    ),
  ];
}

export function modelingSetSlotOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    sourceId: string;
    type: string;
    targetId?: string;
    relationshipId: string;
    viewId?: string;
  },
): Operation[] {
  node(document, input.sourceId);
  if (input.targetId) node(document, input.targetId);
  const ctx = createModelingContext(document, profile),
    current = ctx.outgoing(input.sourceId, input.type);
  if (current.length > 1)
    fail("Repair duplicate slot relations before editing this slot.", input.sourceId);
  const existing = current[0];
  if (!input.targetId)
    return existing ? [{ kind: "deleteRelationship", relationshipId: existing.id }] : [];
  if (existing?.targetId === input.targetId) return [];
  if (!existing) unused(document, input.relationshipId);
  const operations: Operation[] = [
    existing
      ? { kind: "updateRelationship", relationshipId: existing.id, targetId: input.targetId }
      : createEdge(profile, input.relationshipId, input.type, input.sourceId, input.targetId),
  ];
  return [
    ...operations,
    ...include(
      document,
      profile,
      input.viewId,
      [input.sourceId, input.targetId],
      [existing?.id ?? input.relationshipId],
      operations,
    ),
  ];
}

export function modelingReorderMembersOperations(
  document: ModelDocument,
  profile: Profile,
  input: { ownerId: string; relation: string; memberIds: readonly string[] },
): Operation[] {
  const ctx = createModelingContext(document, profile),
    children = ctx.children(input.ownerId, input.relation);
  if (
    children.length !== input.memberIds.length ||
    new Set(input.memberIds).size !== children.length ||
    input.memberIds.some((id) => !children.some((item) => item.id === id))
  )
    fail("Name every member of this owner exactly once when reordering.", input.ownerId);
  const operations: Operation[] = input.memberIds.flatMap((id, ordinal) =>
    ctx.number(node(document, id), "ordinal") === ordinal
      ? []
      : [{ kind: "updateEntity" as const, entityId: id, properties: { ordinal } }],
  );
  // A referenced key's member identities do not change. Reorder the dependent
  // mapping rows in the same batch so their existing attribute correspondence remains intact.
  if (input.relation === "er:has-key-member")
    for (const reference of ctx.incoming(input.ownerId, "er:references-key")) {
      const mappings = ctx
        .children(reference.sourceId, "er:has-foreign-key-member")
        .map((item) => ({ item, target: ctx.target(item.id, "er:target-key-member") }));
      mappings.sort(
        (a, b) =>
          input.memberIds.indexOf(a.target?.id ?? "") - input.memberIds.indexOf(b.target?.id ?? ""),
      );
      for (const [ordinal, { item }] of mappings.entries())
        if (ctx.number(item, "ordinal") !== ordinal)
          operations.push({ kind: "updateEntity", entityId: item.id, properties: { ordinal } });
    }
  return operations;
}

export function modelingIncludeScopeOperations(
  document: ModelDocument,
  profile: Profile,
  ownerId: string,
  viewId: string,
): Operation[] {
  node(document, ownerId);
  const ctx = createModelingContext(document, profile),
    visited = new Set<string>(),
    pending = [ownerId];
  const kinds = new Set(Object.values(modelingOwnerEdges));
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const edge of ctx.outgoing(id))
      if (kinds.has(ctx.canonical(edge))) pending.push(edge.targetId);
  }
  const relations = ctx.edges.filter(
    (edge) => visited.has(edge.sourceId) && visited.has(edge.targetId),
  );
  return include(
    document,
    profile,
    viewId,
    [...visited],
    relations.map((edge) => edge.id),
  );
}

export interface SequenceMessageInput {
  id: string;
  label: string;
  sourceId: string;
  targetId: string;
  ownerId?: string;
  viewId?: string;
  sendEventId?: string;
  receiveEventId?: string;
  messageKind?: "sync-call" | "async-call" | "async-signal" | "reply";
  payloadTypeId?: string;
  signatureId?: string;
  replyToMessageId?: string;
  afterMessageId?: string;
}
/** One canonical message edge; its two events are addressable occurrences, never duplicate messages. */
export function sequenceCreateMessageOperations(
  document: ModelDocument,
  profile: Profile,
  input: SequenceMessageInput,
): Operation[] {
  const ctx = createModelingContext(document, profile),
    source = node(document, input.sourceId),
    target = node(document, input.targetId);
  if (!ctx.is(source, "sequence:lifeline") || !ctx.is(target, "sequence:lifeline"))
    fail("Messages connect lifeline roles.", source.id, target.id);
  const root = sequenceScope(ctx, source.id).root,
    targetRoot = sequenceScope(ctx, target.id).root;
  if (!root || root.id !== targetRoot?.id)
    fail("Both lifelines must belong to the same interaction.", source.id, target.id);
  const owner = node(document, input.ownerId ?? root.id);
  if (
    !(ctx.is(owner, "sequence:interaction") || ctx.is(owner, "sequence:operand")) ||
    sequenceScope(ctx, owner.id).root?.id !== root.id
  )
    fail("Choose this interaction or one of its operands as message scope.", owner.id);
  const sendId = input.sendEventId ?? `${input.id}-send`,
    receiveId = input.receiveEventId ?? `${input.id}-receive`;
  const eventType = modelingNodeType(profile, "sequence:event"),
    properties: Properties = {
      messageKind: input.messageKind ?? "sync-call",
      sendEventRef: objectReference({ type: "node:sequence:event", id: sendId }),
      receiveEventRef: objectReference({ type: "node:sequence:event", id: receiveId }),
    };
  if (input.payloadTypeId)
    properties.payloadTypeRef = modelingReference(profile, node(document, input.payloadTypeId));
  if (input.signatureId)
    properties.signatureRef = modelingReference(profile, node(document, input.signatureId));
  if (input.replyToMessageId) {
    const reply = document.relationships[input.replyToMessageId];
    if (!reply || !ctx.is(reply, "sequence:message"))
      fail("Choose an existing canonical call message.");
    properties.replyToMessageRef = modelingReference(profile, reply, true);
  }
  const relations = [
    `${sendId}-owner`,
    `${receiveId}-owner`,
    `${sendId}-lifeline`,
    `${receiveId}-lifeline`,
    input.id,
  ];
  unused(document, sendId, receiveId, ...relations);
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: {
        id: sendId,
        type: eventType,
        label: `${input.label} · send`,
        properties: { eventKind: "send" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: receiveId,
        type: eventType,
        label: `${input.label} · receive`,
        properties: { eventKind: "receive" },
      },
    },
    createEdge(profile, relations[0], "sequence:contains", owner.id, sendId),
    createEdge(profile, relations[1], "sequence:contains", owner.id, receiveId),
    createEdge(profile, relations[2], "sequence:on-lifeline", sendId, source.id),
    createEdge(profile, relations[3], "sequence:on-lifeline", receiveId, target.id),
    createEdge(
      profile,
      input.id,
      "sequence:message",
      source.id,
      target.id,
      properties,
      input.label,
    ),
  ];
  if (input.afterMessageId) {
    const previous = document.relationships[input.afterMessageId];
    const receive = previous && ctx.reference(previous, "receiveEventRef", ["sequence:event"]);
    if (!previous || !ctx.is(previous, "sequence:message") || !receive)
      fail("Choose a message with a valid receive event for the ordering constraint.");
    const id = `${input.id}-after`;
    unused(document, id);
    relations.push(id);
    operations.push(
      createEdge(profile, id, "sequence:precedes", receive.id, sendId, { reason: "message-order" }),
    );
  }
  return [
    ...operations,
    ...include(
      document,
      profile,
      input.viewId,
      [owner.id, source.id, target.id, sendId, receiveId],
      relations,
      operations,
    ),
  ];
}

export function sequenceCreateFragmentOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    label: string;
    ownerId: string;
    operator: "alt" | "opt" | "loop" | "par" | "critical" | "ref";
    referencedInteractionId?: string;
    viewId?: string;
  },
): Operation[] {
  const properties: Properties = { operator: input.operator };
  if (input.referencedInteractionId)
    properties.referencedInteractionRef = modelingReference(
      profile,
      node(document, input.referencedInteractionId),
    );
  const operations = modelingAddNodeOperations(document, profile, {
    id: input.id,
    system: "sequence",
    kind: "fragment",
    label: input.label,
    ownerId: input.ownerId,
    properties,
    viewId: input.viewId,
  });
  const count = input.operator === "ref" ? 0 : ["alt", "par"].includes(input.operator) ? 2 : 1;
  for (let ordinal = 0; ordinal < count; ordinal++) {
    const id = `${input.id}-operand-${ordinal}`,
      edgeId = `${id}-owner`;
    unused(document, id, edgeId);
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: modelingNodeType(profile, "sequence:operand"),
          label: `Operand ${ordinal + 1}`,
          properties: {
            ordinal,
            guard: input.operator === "alt" && ordinal === 1 ? "else" : "true",
          },
        },
      },
      createEdge(profile, edgeId, "sequence:has-operand", input.id, id),
    );
    operations.push(...include(document, profile, input.viewId, [id], [edgeId], operations));
  }
  return operations;
}

export function sequenceOrderMessagesOperations(
  document: ModelDocument,
  profile: Profile,
  input: { beforeId: string; afterId: string; relationshipId: string; viewId?: string },
): Operation[] {
  const ctx = createModelingContext(document, profile),
    before = document.relationships[input.beforeId],
    after = document.relationships[input.afterId];
  if (
    !before ||
    !after ||
    !ctx.is(before, "sequence:message") ||
    !ctx.is(after, "sequence:message") ||
    before.id === after.id
  )
    fail("Choose two distinct canonical messages.");
  const end = ctx.reference(before, "receiveEventRef", ["sequence:event"]),
    start = ctx.reference(after, "sendEventRef", ["sequence:event"]);
  if (!end || !start) fail("Both messages need valid event references.");
  const existing = ctx
    .outgoing(end.id, "sequence:precedes")
    .find((edge) => edge.targetId === start.id);
  if (existing) return [];
  return modelingLinkOperations(document, profile, {
    id: input.relationshipId,
    type: "sequence:precedes",
    sourceId: end.id,
    targetId: start.id,
    properties: { reason: "message-order" },
    viewId: input.viewId,
  });
}

export function erCreateKeyOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    label: string;
    ownerId: string;
    attributeIds: readonly string[];
    kind?: "candidate" | "primary" | "unique";
    viewId?: string;
  },
): Operation[] {
  const ctx = createModelingContext(document, profile);
  if (!input.attributeIds.length || new Set(input.attributeIds).size !== input.attributeIds.length)
    fail("Choose distinct attributes in the intended key order.");
  for (const id of input.attributeIds)
    if (ctx.parent(id, ["er:owns-attribute"])?.id !== input.ownerId)
      fail("Every key attribute must belong to its entity.", id);
  const operations = modelingAddNodeOperations(document, profile, {
    id: input.id,
    system: "er",
    kind: "key",
    label: input.label,
    ownerId: input.ownerId,
    properties: { kind: input.kind ?? "candidate" },
    viewId: input.viewId,
  });
  for (const [ordinal, attributeId] of input.attributeIds.entries()) {
    const id = `${input.id}-member-${ordinal}`,
      ownerId = `${id}-owner`,
      targetId = `${id}-attribute`;
    unused(document, id, ownerId, targetId);
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: modelingNodeType(profile, "er:key-member"),
          label: node(document, attributeId).label,
          properties: { ordinal },
        },
      },
      createEdge(profile, ownerId, "er:has-key-member", input.id, id),
      createEdge(profile, targetId, "er:key-member-attribute", id, attributeId),
    );
    operations.push(
      ...include(
        document,
        profile,
        input.viewId,
        [id, attributeId],
        [ownerId, targetId],
        operations,
      ),
    );
  }
  return operations;
}

export function erCreateForeignKeyOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    label: string;
    ownerId: string;
    targetKeyId: string;
    sourceAttributeIds: readonly string[];
    viewId?: string;
  },
): Operation[] {
  const ctx = createModelingContext(document, profile),
    key = node(document, input.targetKeyId);
  if (!ctx.is(key, "er:key")) fail("Choose a canonical candidate key.", key.id);
  const members = ctx
    .children(key.id, "er:has-key-member")
    .sort((a, b) => ctx.number(a, "ordinal") - ctx.number(b, "ordinal"));
  if (
    !members.length ||
    input.sourceAttributeIds.length !== members.length ||
    new Set(input.sourceAttributeIds).size !== members.length
  )
    fail("Supply one distinct source attribute per referenced key member, in key order.");
  for (const id of input.sourceAttributeIds)
    if (ctx.parent(id, ["er:owns-attribute"])?.id !== input.ownerId)
      fail("Source attributes must belong to the foreign-key owner.", id);
  const operations = modelingAddNodeOperations(document, profile, {
    id: input.id,
    system: "er",
    kind: "foreign-key",
    label: input.label,
    ownerId: input.ownerId,
    viewId: input.viewId,
  });
  const referenceId = `${input.id}-key`;
  unused(document, referenceId);
  operations.push(createEdge(profile, referenceId, "er:references-key", input.id, key.id));
  for (const [ordinal, member] of members.entries()) {
    const id = `${input.id}-member-${ordinal}`,
      ownerId = `${id}-owner`,
      sourceId = `${id}-source`,
      targetId = `${id}-target`;
    const attributeId = input.sourceAttributeIds[ordinal];
    unused(document, id, ownerId, sourceId, targetId);
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: modelingNodeType(profile, "er:foreign-key-member"),
          label: `${node(document, attributeId).label} → ${member.label ?? member.id}`,
          properties: { ordinal },
        },
      },
      createEdge(profile, ownerId, "er:has-foreign-key-member", input.id, id),
      createEdge(profile, sourceId, "er:source-attribute", id, attributeId),
      createEdge(profile, targetId, "er:target-key-member", id, member.id),
    );
    operations.push(
      ...include(
        document,
        profile,
        input.viewId,
        [id, attributeId, member.id],
        [ownerId, sourceId, targetId],
        operations,
      ),
    );
  }
  return [
    ...operations,
    ...include(document, profile, input.viewId, [key.id], [referenceId], operations),
  ];
}
