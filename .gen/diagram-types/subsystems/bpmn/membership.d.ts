import { type ModelDocument, type Profile } from "./model-context.ts";
export interface PoolMembership {
    memberId: string;
    poolId?: string;
    processId?: string;
    basis: "direct" | "lane" | "activity" | "process" | "unassigned" | "ambiguous";
    sourceFields: {
        entityId: string;
        field: string;
        targetId: string;
    }[];
}
/** A read projection of the owner's references, never an independently authored edge. */
export declare function poolMemberships(document: ModelDocument, profile: Profile): PoolMembership[];
