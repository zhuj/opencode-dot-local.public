import type { ReadObject, StoredObject } from "../../lib/types.ts";
import { type WorkItem } from "./schemas.ts";
export type CompleteWorkItem = StoredObject<WorkItem> & Pick<ReadObject, "assurance">;
export declare function completeWorkItem(stored: ReadObject): CompleteWorkItem;
export declare function workItemDiagnostic(stored: ReadObject): {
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
} | undefined;
export declare function summarizeProgress(stored: CompleteWorkItem): {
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
};
