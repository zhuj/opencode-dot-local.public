import type { ModelDocument, Profile } from "../contracts.js";
export interface WorkingConnectionInput {
    edgeTypeId: string;
    sourceId: string;
    targetId: string;
    sourcePortId?: string;
    targetPortId?: string;
    /** Reconnection validates the replacement, excluding the current edge from graph limits. */
    relationshipId?: string;
    viewId?: string;
}
export interface WorkingConnectionResult {
    allowed: boolean;
    reason?: string;
}
/** Local, authoritative-rule guidance over the complete optimistic working graph. */
export declare function checkWorkingConnection(document: ModelDocument, profile: Profile, input: WorkingConnectionInput): WorkingConnectionResult;
