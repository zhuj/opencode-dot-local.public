import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
export declare const ProgressProjectionRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly observedAt: Schema.optionalKey<Schema.String>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly requiredReviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly workId: Schema.NonEmptyString;
        readonly ids: Schema.$Array<Schema.String>;
    }>>>;
}>;
export type ProgressProjectionRequest = typeof ProgressProjectionRequestSchema.Type;
export interface ProjectionOptions {
    readonly projectRoot?: string;
}
export declare const CHECKLIST_MARKERS: {
    readonly " ": "Pending";
    readonly x: "Done and verified";
    readonly "•": "In progress";
    readonly "!": "Blocked";
    readonly "-": "Not applicable";
    readonly "?": "Needs clarification";
    readonly ">": "Deferred";
    readonly "#": "Priority";
    readonly "+": "Added";
    readonly r: "Needs review or verification";
    readonly d: "Delegated";
    readonly w: "Waiting externally";
    readonly c: "Cancelled";
};
export type ChecklistMarker = keyof typeof CHECKLIST_MARKERS;
interface ProjectionFinding {
    readonly code: string;
    readonly workId: string;
    readonly message: string;
}
/** Parent gates and direct-child report indexes are projections of their original owners. */
export declare function projectProgress(facade: ObjectFacade, request: ProgressProjectionRequest, options?: ProjectionOptions, signal?: AbortSignal): Promise<{
    version: number;
    observedAt: string;
    derived: boolean;
    parent: {
        id: string;
        title: string;
        status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        marker: " " | "!" | "#" | "+" | "-" | ">" | "?" | "c" | "d" | "r" | "w" | "x" | "•";
        label: "Added" | "Blocked" | "Cancelled" | "Deferred" | "Delegated" | "Done and verified" | "In progress" | "Needs clarification" | "Needs review or verification" | "Not applicable" | "Pending" | "Priority" | "Waiting externally";
        note: string;
        owner: string | null;
        nextAction: string;
        blockers: readonly string[];
        source: {
            type: string;
            id: string;
            path: string;
            checksum: string;
        };
        verification: {
            currentPassingSupport: boolean;
            criteria: {
                type: "scenario_acceptance_criteria" | "work_acceptance";
                id: string;
                revision: string | null;
                freshness: import("./verification.ts").VerificationFreshness;
                state: string;
                observationId?: string | undefined;
                source?: {
                    readonly path: string;
                    readonly checksum: string;
                } | undefined;
                reasons: import("./verification.ts").VerificationReason[];
            }[];
            diagnostics: import("./verification.ts").VerificationReason[];
            historyOmitted: number | null;
            executionIndependentlyVerified: boolean;
        };
        requiredReviews: {
            id: string;
            state: string;
            scope?: readonly string[] | undefined;
            limitations?: readonly string[] | undefined;
            reviewedAt?: string | undefined;
        }[];
        claim: {
            owner: string;
            expiresAt: string;
            fence: number;
            active: boolean;
        } | null;
        acceptanceEstablished: boolean;
        findings: ProjectionFinding[];
    };
    children: {
        id: string;
        title: string;
        status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        marker: " " | "!" | "#" | "+" | "-" | ">" | "?" | "c" | "d" | "r" | "w" | "x" | "•";
        label: "Added" | "Blocked" | "Cancelled" | "Deferred" | "Delegated" | "Done and verified" | "In progress" | "Needs clarification" | "Needs review or verification" | "Not applicable" | "Pending" | "Priority" | "Waiting externally";
        note: string;
        owner: string | null;
        nextAction: string;
        blockers: readonly string[];
        source: {
            type: string;
            id: string;
            path: string;
            checksum: string;
        };
        verification: {
            currentPassingSupport: boolean;
            criteria: {
                type: "scenario_acceptance_criteria" | "work_acceptance";
                id: string;
                revision: string | null;
                freshness: import("./verification.ts").VerificationFreshness;
                state: string;
                observationId?: string | undefined;
                source?: {
                    readonly path: string;
                    readonly checksum: string;
                } | undefined;
                reasons: import("./verification.ts").VerificationReason[];
            }[];
            diagnostics: import("./verification.ts").VerificationReason[];
            historyOmitted: number | null;
            executionIndependentlyVerified: boolean;
        };
        requiredReviews: {
            id: string;
            state: string;
            scope?: readonly string[] | undefined;
            limitations?: readonly string[] | undefined;
            reviewedAt?: string | undefined;
        }[];
        claim: {
            owner: string;
            expiresAt: string;
            fence: number;
            active: boolean;
        } | null;
        acceptanceEstablished: boolean;
        findings: ProjectionFinding[];
    }[];
    summary: {
        scope: string;
        ids: string[];
        total: number;
        done: number;
        counts: Record<string, number>;
    };
    source: {
        offset: number;
        limit: number;
        scanned: number;
        total: number | null;
        complete: boolean;
        continuation: {
            offset: number;
        } | null;
        issues: readonly import("../../lib/types.ts").SyncIssue[];
    };
    diagnostics: Record<string, unknown>[];
    legend: {
        marker: " " | "!" | "#" | "+" | "-" | ">" | "?" | "c" | "d" | "r" | "w" | "x" | "•";
        meaning: "Added" | "Blocked" | "Cancelled" | "Deferred" | "Delegated" | "Done and verified" | "In progress" | "Needs clarification" | "Needs review or verification" | "Not applicable" | "Pending" | "Priority" | "Waiting externally";
    }[];
    markdown: string;
    limitations: string[];
}>;
export {};
