import type { ModelSnapshot } from "../contracts.js";
import type { ViewMembershipDecision, ViewReconciliationPlan } from "../view-evolution/contracts.js";
/** A review includes placement as well as membership; unrelated view edits do not invalidate it. */
export declare function viewReviewFingerprint(snapshot: ModelSnapshot, viewIds: readonly string[]): string;
/** Optimistic edits can share a confirmed checksum; compare the server's actual reviewed inputs too. */
export declare function viewReviewMatchesPlan(snapshot: ModelSnapshot, plan: ViewReconciliationPlan): boolean;
export type MembershipChoice = "source" | "keep" | "exclude" | "unexclude";
export declare function withMembershipChoice(previous: ViewMembershipDecision, kind: "node" | "edge", objectId: string, choice: MembershipChoice): ViewMembershipDecision;
export declare function membershipChoice(value: ViewMembershipDecision, kind: "node" | "edge", objectId: string): MembershipChoice;
