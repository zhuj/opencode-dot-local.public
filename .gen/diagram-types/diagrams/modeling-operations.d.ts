import { type ModelingSystem } from "../subsystems/data-type/modeling-context.ts";
import { type ModelDocument, type Operation, type Profile, type Properties } from "./contracts.js";
export declare const modelingOwnerEdges: Readonly<Record<string, string>>;
export declare const modelingTypeSlots: Readonly<Record<string, string>>;
export declare function modelingNodeType(profile: Profile, canonical: string): string;
export declare function modelingEdgeType(profile: Profile, canonical: string): string;
export declare function modelingReference(profile: Profile, item: {
    id: string;
    type: string;
    properties?: Readonly<Properties>;
}, edge?: boolean): string;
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
export declare function modelingAddNodeOperations(document: ModelDocument, profile: Profile, input: ModelingAddNodeInput): Operation[];
export declare function modelingLinkOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    type: string;
    sourceId: string;
    targetId: string;
    properties?: Properties;
    label?: string;
    viewId?: string;
}): Operation[];
export declare function modelingUpdateLinkOperations(document: ModelDocument, profile: Profile, input: Omit<Extract<Operation, {
    kind: "updateRelationship";
}>, "kind"> & {
    viewId?: string;
}): Operation[];
export declare function modelingSetSlotOperations(document: ModelDocument, profile: Profile, input: {
    sourceId: string;
    type: string;
    targetId?: string;
    relationshipId: string;
    viewId?: string;
}): Operation[];
export declare function modelingReorderMembersOperations(document: ModelDocument, profile: Profile, input: {
    ownerId: string;
    relation: string;
    memberIds: readonly string[];
}): Operation[];
export declare function modelingIncludeScopeOperations(document: ModelDocument, profile: Profile, ownerId: string, viewId: string): Operation[];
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
export declare function sequenceCreateMessageOperations(document: ModelDocument, profile: Profile, input: SequenceMessageInput): Operation[];
export declare function sequenceCreateFragmentOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    label: string;
    ownerId: string;
    operator: "alt" | "opt" | "loop" | "par" | "critical" | "ref";
    referencedInteractionId?: string;
    viewId?: string;
}): Operation[];
export declare function sequenceOrderMessagesOperations(document: ModelDocument, profile: Profile, input: {
    beforeId: string;
    afterId: string;
    relationshipId: string;
    viewId?: string;
}): Operation[];
export declare function erCreateKeyOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    label: string;
    ownerId: string;
    attributeIds: readonly string[];
    kind?: "candidate" | "primary" | "unique";
    viewId?: string;
}): Operation[];
export declare function erCreateForeignKeyOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    label: string;
    ownerId: string;
    targetKeyId: string;
    sourceAttributeIds: readonly string[];
    viewId?: string;
}): Operation[];
