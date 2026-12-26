import type { ObjectMutationResult } from "../../lib/mutation-types.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { type PlanningNodeCreateRequest, type PlanningRelationsUpdateRequest, type ProgressPlanRequest, type ProgressUpdateRequest } from "./requests.ts";
export declare function planProgress(facade: ObjectFacade, request: ProgressPlanRequest, signal?: AbortSignal): Promise<{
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
} | {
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
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
}>;
/** Optional host preflight, run only for a new durable planning-node mutation. */
export type PlanningNodeCreationGuard = (candidate: {
    readonly object: unknown;
    readonly body: string;
}) => void | Promise<void>;
/**
 * Create one native planning record with the same durable requestId protocol
 * as queued tasks. Diagram placement stays a separate guarded graph edit.
 */
export declare function createPlanningNode(facade: ObjectFacade, request: PlanningNodeCreateRequest, signal?: AbortSignal, beforeCreate?: PlanningNodeCreationGuard): Promise<ObjectMutationResult>;
/** Optional host preflight for a native relations write, mirroring PlanningNodeCreationGuard. */
export type PlanningRelationsWriteGuard = (candidate: {
    readonly object: unknown;
    readonly body: string;
}) => void | Promise<void>;
/**
 * Replace-set native relations write (dependencies and/or readinessInputs)
 * on one work item, milestone or sync point. Checksum-guarded and retry-safe
 * through the same durable requestId protocol as createPlanningNode; a
 * committed retry returns its historical receipt without re-validating a
 * graph that may have changed since.
 */
export declare function updatePlanningRelations(facade: ObjectFacade, request: PlanningRelationsUpdateRequest, signal?: AbortSignal, beforeWrite?: PlanningRelationsWriteGuard): Promise<ObjectMutationResult>;
export declare function updateProgress(facade: ObjectFacade, request: ProgressUpdateRequest, signal?: AbortSignal): Promise<{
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
} | {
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
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
}>;
