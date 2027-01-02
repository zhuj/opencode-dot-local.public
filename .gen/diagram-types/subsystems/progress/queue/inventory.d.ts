import type { ObjectFacade } from "../../../lib/types.ts";
import { type Project } from "../../structree/schemas/project.ts";
import { type TaskQueue, type WorkItem } from "../schemas.ts";
import type { TaskContract } from "./contracts.ts";
import type { OutgoingTaskRelation } from "./relations.ts";
export declare const TASK_SCAN_MAX = 20000;
export interface TaskInventoryOptions {
    readonly maxScan?: number;
}
export interface TaskSource {
    readonly type: "work_item";
    readonly object: WorkItem & {
        readonly task: TaskContract;
    };
    readonly path: string;
    readonly checksum: string;
}
export interface TaskQueueSource {
    readonly type: "task_queue";
    readonly object: TaskQueue;
    readonly path: string;
    readonly checksum: string;
}
export interface TaskProjectSource {
    readonly type: "project";
    readonly object: Project;
    readonly path: string;
    readonly checksum: string;
}
export interface TaskRef {
    readonly type: "project" | "task_queue" | "work_item";
    readonly id: string;
}
export interface TaskEdge {
    readonly kind: "project-queue" | "queue-task" | "parent" | "is-blocked-by" | "requires-to-finish" | "relates";
    readonly source: TaskRef;
    readonly target: TaskRef;
}
export interface TaskInventoryIssue {
    readonly code: string;
    readonly message: string;
    readonly path?: string;
    readonly id?: string;
    readonly type?: string;
    /** An outgoing typed edge whose target was absent from reliably acquired sources. */
    readonly danglingRelation?: OutgoingTaskRelation;
}
/** One source observation. Maps never select an owner for an ambiguous identity. */
export interface TaskInventory {
    readonly tasks: ReadonlyMap<string, TaskSource>;
    readonly queues: ReadonlyMap<string, TaskQueueSource>;
    readonly projects: ReadonlyMap<string, TaskProjectSource>;
    readonly children: ReadonlyMap<string, readonly string[]>;
    /** Native work items remain independent; these links cannot silently disappear. */
    readonly legacyChildren: ReadonlyMap<string, readonly string[]>;
    readonly legacyDependents: ReadonlyMap<string, readonly string[]>;
    readonly tasksByQueue: ReadonlyMap<string, readonly string[]>;
    readonly queuesByProject: ReadonlyMap<string, readonly string[]>;
    readonly edges: readonly TaskEdge[];
    readonly outgoing: ReadonlyMap<string, readonly TaskEdge[]>;
    readonly incoming: ReadonlyMap<string, readonly TaskEdge[]>;
    /** True only with complete, readable, unambiguous task-relevant source observations. */
    readonly acquisitionComplete: boolean;
    /** Both source acquisition and task graph integrity are complete. */
    readonly complete: boolean;
    readonly issues: readonly TaskInventoryIssue[];
    readonly observedAt: string;
    readonly consistency: "non-transactional";
    readonly scanned: number;
    readonly observed: number;
    readonly maxScan: number;
}
export declare const taskRefKey: (ref: {
    readonly type: string;
    readonly id: string;
}) => string;
export declare const compareTaskIds: (left: string, right: string) => number;
/**
 * Project task semantics once from source headers. The generic progress registry and
 * library relation model remain independent of queue and task-specific edge types.
 */
export declare function loadTaskInventory(facade: ObjectFacade, options?: TaskInventoryOptions, signal?: AbortSignal): Promise<TaskInventory>;
