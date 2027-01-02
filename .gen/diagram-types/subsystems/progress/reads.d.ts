import type { ObjectFacade } from "../../lib/types.ts";
import type { ProgressResumeRequest, ProgressReviewRequest } from "./requests.ts";
/** A targeted source-only read. Application composition may add memory context without coupling domains. */
export declare function resumeProgress(facade: ObjectFacade, request: ProgressResumeRequest, signal?: AbortSignal): Promise<{
    id: string;
    title: string;
    outcome: string;
    acceptance: readonly string[];
    status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
    owner?: string | undefined;
    nextAction: string;
    blockers: readonly string[];
    verification: {
        readonly state: "failed" | "not-run" | "passed" | "pending";
        readonly note?: string | undefined;
        readonly evidence?: string | undefined;
        readonly testResult?: string | undefined;
        readonly recordedAt?: string | undefined;
    };
    verificationGaps: string[];
    acceptanceEstablished: boolean;
    checkpointCount: number;
    recentCheckpoints: {
        readonly id?: string | undefined;
        readonly note: string;
        readonly recordedAt: string;
        readonly verificationState: "failed" | "not-run" | "passed" | "pending";
        readonly verification?: {
            readonly state: "failed" | "not-run" | "passed" | "pending";
            readonly note?: string | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
            readonly recordedAt?: string | undefined;
        } | undefined;
        readonly evidence?: string | undefined;
        readonly testResult?: string | undefined;
    }[];
    relations: {
        readonly parent: string | null;
        readonly dependencies: readonly {
            readonly targetType: "planning_milestone" | "planning_sync_point" | "work_item";
            readonly targetId: string;
            readonly type: "FF" | "FS" | "SF" | "SS";
            readonly lagDays: number;
        }[];
    };
    checksum: string;
    path: string;
    assurance?: import("../../lib/types.ts").SourceIdentityAssurance | undefined;
    dependencies: import("./dependencies.ts").DependencyState[];
    dependencyReadiness: string;
    findings: import("./dependencies.ts").ProgressFinding[];
    graphComplete: boolean;
}>;
/** Filters apply to the source page; continuation counts candidates, never matching items. */
export declare function reviewProgress(facade: ObjectFacade, request?: ProgressReviewRequest, signal?: AbortSignal): Promise<{
    items: {
        id: string;
        title: string;
        outcome: string;
        acceptance: readonly string[];
        status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        owner?: string | undefined;
        nextAction: string;
        blockers: readonly string[];
        verification: {
            readonly state: "failed" | "not-run" | "passed" | "pending";
            readonly note?: string | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
            readonly recordedAt?: string | undefined;
        };
        verificationGaps: string[];
        acceptanceEstablished: boolean;
        checkpointCount: number;
        recentCheckpoints: {
            readonly id?: string | undefined;
            readonly note: string;
            readonly recordedAt: string;
            readonly verificationState: "failed" | "not-run" | "passed" | "pending";
            readonly verification?: {
                readonly state: "failed" | "not-run" | "passed" | "pending";
                readonly note?: string | undefined;
                readonly evidence?: string | undefined;
                readonly testResult?: string | undefined;
                readonly recordedAt?: string | undefined;
            } | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
        }[];
        relations: {
            readonly parent: string | null;
            readonly dependencies: readonly {
                readonly targetType: "planning_milestone" | "planning_sync_point" | "work_item";
                readonly targetId: string;
                readonly type: "FF" | "FS" | "SF" | "SS";
                readonly lagDays: number;
            }[];
        };
        checksum: string;
        path: string;
        assurance?: import("../../lib/types.ts").SourceIdentityAssurance | undefined;
    }[];
    diagnostics: NonNullable<{
        kind: "partial";
        id: string;
        path: string;
        checksum: string;
        partial: boolean;
        issues: readonly import("../../lib/vault/read-data.ts").DocumentIssue[];
        assurance?: import("../../lib/types.ts").SourceIdentityAssurance | undefined;
    } | {
        kind: "unverified";
        id: string;
        path: string;
        checksum: string;
        partial: boolean;
        issues: readonly import("../../lib/types.ts").SyncIssue[];
        assurance: import("../../lib/types.ts").SourceIdentityAssurance;
    } | undefined>[];
    source: {
        offset: number;
        limit: number;
        scanned: number;
        total: number | null;
        complete: boolean;
        observedCount?: number | undefined;
        continuation: import("../../lib/types.ts").ObjectListContinuation | null;
        issues: readonly import("../../lib/types.ts").SyncIssue[];
        observation?: import("../../lib/types.ts").ObjectListObservation | undefined;
    };
    matchedCount: number;
    hasMore: boolean;
    nonExhaustiveReasons: string[];
    matchingTotal: null;
    exhaustive: boolean;
}>;
