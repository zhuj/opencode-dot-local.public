import type { ObjectFacade } from "../../../lib/types.ts";
import { type ReadinessReason } from "../../workflows/readiness.ts";
import { type TaskEdge, type TaskInventory, type TaskRef } from "./inventory.ts";
import type { TaskGetRequest, TaskQueryRequest, TaskReadyRequest, TaskTreeRequest } from "./requests.ts";
export declare const TASK_QUERY_LIMIT_DEFAULT = 50;
export declare const TASK_QUERY_LIMIT_MAX = 200;
export declare const TASK_TREE_DEPTH_DEFAULT = 5;
export declare const TASK_TREE_DEPTH_MAX = 20;
export declare const TASK_TREE_LIMIT_DEFAULT = 200;
export declare const TASK_TREE_LIMIT_MAX = 2000;
export interface TaskReadOptions {
    readonly projectRoot?: string;
    readonly now?: Date;
    readonly inventory?: TaskInventory;
}
export declare function getTask(facade: ObjectFacade, request: TaskGetRequest, options?: TaskReadOptions, signal?: AbortSignal): Promise<{
    complete: boolean;
    issues: {
        code: string;
        path?: string;
        id?: string;
        type?: string;
        danglingRelation?: import("./relations.ts").OutgoingTaskRelation;
        message: string;
    }[];
    omittedIssues: number;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
    };
    type: "work_item";
    id: string;
    title: string;
    kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task";
    status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
    queueId: string;
    projectId: string | null;
    parentId: string | null;
    owner?: string | undefined;
    createdAt: string;
    updatedAt: string;
    retiredAt: string | null;
    deadline: string | null;
    scheduledAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
    overdue: boolean;
    stages: {
        total: number;
        done: number;
        required: number;
        requiredDone: number;
    };
    dod: {
        total: number;
        support: "not-assessed";
    };
    childCount: number;
    legacyChildCount: number;
    path: string;
    checksum: string;
    description: {
        text: string;
        omittedCharacters: number;
    };
    outcome: {
        text: string;
        omittedCharacters: number;
    };
    nextAction: {
        text: string;
        omittedCharacters: number;
    };
    blockers: {
        text: string;
        omittedCharacters: number;
    }[];
    checklists: {
        stages: {
            id: string;
            revision: string;
            status: "active" | "blocked" | "done" | "pending" | "review" | "skipped";
            required: boolean;
            content: {
                text: string;
                omittedCharacters: number;
            };
            note?: {
                text: string;
                omittedCharacters: number;
            } | undefined;
            evidence?: {
                text: string;
                omittedCharacters: number;
            } | undefined;
        }[];
        dod: {
            id: string;
            revision: string;
            content: {
                text: string;
                omittedCharacters: number;
            };
        }[];
        dodSupport: string;
    };
    relations: {
        parent: string | null;
        "is-blocked-by": string[];
        "requires-to-finish": readonly string[];
        relates: readonly string[];
    };
    children: {
        ids: string[];
        total: number;
        omitted: number;
    };
    legacyChildren: {
        ids: string[];
        total: number;
        omitted: number;
        editableThroughTasks: false;
    };
    context: {
        queue: {
            id: string;
            title: string;
            status: "active" | "archived";
            path: string;
            checksum: string;
        } | null;
        project: {
            id: string;
            title: string;
            path: string;
            checksum: string;
        } | null;
    };
    claim: {
        owner: string;
        expiresAt: string;
        fence: number;
    } | null;
    body?: {
        text: string;
        omittedCharacters: number;
    } | undefined;
    content: {
        maximumCharacters: number;
        omittedCharacters: number;
        fullSource: string;
    };
}>;
export declare function queryTasks(facade: ObjectFacade, request: TaskQueryRequest, options?: TaskReadOptions, signal?: AbortSignal): Promise<{
    complete: boolean;
    issues: {
        code: string;
        path?: string;
        id?: string;
        type?: string;
        danglingRelation?: import("./relations.ts").OutgoingTaskRelation;
        message: string;
    }[];
    omittedIssues: number;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
    };
    tasks: {
        type: "work_item";
        id: string;
        title: string;
        kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task";
        status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        queueId: string;
        projectId: string | null;
        parentId: string | null;
        owner?: string | undefined;
        createdAt: string;
        updatedAt: string;
        retiredAt: string | null;
        deadline: string | null;
        scheduledAt: string | null;
        startedAt: string | null;
        completedAt: string | null;
        overdue: boolean;
        stages: {
            total: number;
            done: number;
            required: number;
            requiredDone: number;
        };
        dod: {
            total: number;
            support: "not-assessed";
        };
        childCount: number;
        legacyChildCount: number;
        path: string;
        checksum: string;
    }[];
    total: number | null;
    observedMatches: number;
    page: {
        offset: number;
        limit: number;
        hasMore: boolean;
        nextOffset: number | null;
    };
    order: "id-ascending";
    pagination: string;
}>;
export declare function taskTree(facade: ObjectFacade, request: TaskTreeRequest, options?: TaskReadOptions, signal?: AbortSignal): Promise<{
    issues: {
        code: string;
        path?: string;
        id?: string;
        type?: string;
        danglingRelation?: import("./relations.ts").OutgoingTaskRelation;
        message: string;
    }[];
    omittedIssues: number;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
    };
    nodes: ({
        type: "work_item";
        id: string;
        title: string;
        kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task";
        status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        queueId: string;
        projectId: string | null;
        parentId: string | null;
        owner?: string | undefined;
        createdAt: string;
        updatedAt: string;
        retiredAt: string | null;
        deadline: string | null;
        scheduledAt: string | null;
        startedAt: string | null;
        completedAt: string | null;
        overdue: boolean;
        stages: {
            total: number;
            done: number;
            required: number;
            requiredDone: number;
        };
        dod: {
            total: number;
            support: "not-assessed";
        };
        childCount: number;
        legacyChildCount: number;
        path: string;
        checksum: string;
        depth: number;
        context: boolean;
    } | {
        type: "project" | "task_queue" | "work_item";
        id: string;
        title: string;
        status?: "active" | "archived" | undefined;
        path: string;
        checksum: string;
        depth: number;
        context: boolean;
    })[];
    edges: TaskEdge[];
    roots: TaskRef[];
    omittedRoots: number;
    truncated: boolean;
    limits: {
        nodes: number;
        depth: number;
        edges: number;
    };
    omissions: {
        nodeLimitReached: boolean;
        depthLimitReached: boolean;
        edges: number;
    };
    sourceComplete: boolean;
    complete: boolean;
}>;
type TaskReadinessState = "ready" | "blocked" | "indeterminate";
export declare function inspectTaskReadiness(facade: ObjectFacade, request: TaskReadyRequest, options?: TaskReadOptions, signal?: AbortSignal): Promise<{
    issues: {
        code: string;
        path?: string;
        id?: string;
        type?: string;
        danglingRelation?: import("./relations.ts").OutgoingTaskRelation;
        message: string;
    }[];
    omittedIssues: number;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
    };
    id: string;
    path: string;
    checksum: string;
    start: {
        state: TaskReadinessState;
        unknown: boolean;
        reasons: (ReadinessReason & {
            message: string;
            omittedCharacters?: number | undefined;
        })[];
        omittedReasons: number;
        dependencies: {
            id: string;
            state: "ready" | "blocked" | "indeterminate";
            checksum?: string;
            reasons: readonly ReadinessReason[];
        }[];
        omittedDependencies: number;
    };
    finish: {
        state: TaskReadinessState;
        unknown: boolean;
        reasons: (ReadinessReason & {
            message: string;
            omittedCharacters?: number | undefined;
        })[];
        omittedReasons: number;
        stages: {
            required: number;
            incomplete: {
                id: string;
                status: "active" | "blocked" | "done" | "pending" | "review" | "skipped";
            }[];
        };
        children: {
            total: number;
            closed: number;
            open: {
                id: string;
                status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
                path: string;
                checksum: string;
            }[];
            omitted: number;
        };
        dependencies: {
            id: string;
            state: TaskReadinessState;
            path?: string;
            checksum?: string;
        }[];
        dod: {
            currentPassingSupport: boolean;
            criteria: {
                type: "scenario_acceptance_criteria" | "work_acceptance";
                id: string;
                revision: string | null;
                freshness: import("../../workflows/verification.ts").VerificationFreshness;
                state: string;
                observationId?: string | undefined;
                source?: {
                    readonly path: string;
                    readonly checksum: string;
                } | undefined;
                reasons: (import("../../workflows/verification.ts").VerificationReason & {
                    message: string;
                    omittedCharacters?: number | undefined;
                })[];
                omittedReasons: number;
            }[];
            omittedCriteria: number;
            diagnostics: import("../../workflows/verification.ts").VerificationReason[];
            history: {
                total: number;
                inspected: number;
                omitted: number;
                offset: number;
                fullSource: string;
            };
            policy: string;
        } | null;
    };
    sourceComplete: boolean;
    complete: boolean;
    checkedAt: string;
    authorizationEstablished: false;
    acceptanceEstablished: false;
    limitations: string[];
}>;
export {};
