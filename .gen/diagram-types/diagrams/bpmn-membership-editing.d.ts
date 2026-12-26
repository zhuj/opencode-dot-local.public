import { type PoolMembership } from "../subsystems/bpmn/membership.ts";
import { type ModelDocument, type Operation, type Profile } from "./contracts.js";
export interface PoolMembershipPlan {
    operations: Operation[];
    affectedIds: string[];
    memberships: PoolMembership[];
}
/** Build a single final-state edit. The normal model writer supplies revision/source guards. */
export declare function planPoolMembership(document: ModelDocument, profile: Profile, input: {
    memberIds: readonly string[];
    poolId: string | null;
}): PoolMembershipPlan;
