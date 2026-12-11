import type { SemanticReference } from "../../lib/model/index.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { type PlanningSource, type SafeInventory, type SafeIssue } from "./inventory.ts";
import { type SafeType } from "./registry.ts";
import type { SafeAssignment } from "./schemas.ts";
export interface SafeScope {
    readonly projectIds: readonly string[];
    readonly portfolioId?: string;
    readonly valueStreamId?: string;
    readonly artId?: string;
    readonly piId?: string;
    readonly teamId?: string;
}
export interface SafeFinding extends SafeIssue {
    readonly source: {
        readonly type: SafeType;
        readonly id: string;
    };
    readonly severity: "error" | "unknown";
}
/** All SAFe relation fields are single-segment paths and schema-validated before projection. */
export declare function planningReferences(source: PlanningSource): SemanticReference[];
export declare function safeScopes(inventory: SafeInventory): {
    of: (source: PlanningSource) => SafeScope;
    pi: (id: string) => SafeScope;
};
/** Queued tasks use queue ownership. A legacy item can expose scope through existing intent links. */
export declare function workProject(inventory: SafeInventory, work: WorkItem): string | undefined;
export declare const SAFE_RELATION_CHECK_MAX = 100000;
type Scopes = ReturnType<typeof safeScopes>;
export declare function assignmentTarget(assignment: SafeAssignment): {
    type: "feature";
    id: string;
} | {
    type: "work_item";
    id: string;
};
export declare function inspectSafeRelations(inventory: SafeInventory, scopes: Scopes, signal?: AbortSignal): {
    findings: SafeFinding[];
    invalid: Set<string>;
    inspected: Set<string>;
    complete: boolean;
    checked: number;
};
export {};
