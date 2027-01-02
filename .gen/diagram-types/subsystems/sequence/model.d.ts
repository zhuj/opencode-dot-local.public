import { type ModelingContext, type ModelingDocument, type ModelingNode, type ModelingProfile } from "../data-type/modeling-context.ts";
export declare const SEQUENCE_OWNERSHIP: readonly ["sequence:has-lifeline", "sequence:contains", "sequence:has-operand"];
/** Scope is source ownership, never canvas position. All walks are bounded even for invalid input. */
export declare function sequenceScope(ctx: ModelingContext, id: string): {
    root?: ModelingNode;
    ancestors: ModelingNode[];
    cycle: boolean;
};
export declare function sequenceMessageEvents(ctx: ModelingContext, message: ModelingNode): {
    send: ModelingNode | undefined;
    receive: ModelingNode | undefined;
};
/** Returns the authored partial order plus message/execution causal constraints, not a total order. */
export declare function buildSequenceOrder(document: ModelingDocument, profile: ModelingProfile, interactionId?: string): {
    ranks: Map<string, number>;
    order: string[];
    cyclic: string[];
    events: ModelingNode[];
    links: {
        sourceId: string;
        targetId: string;
        reason: string;
        relationshipId?: string;
    }[];
};
