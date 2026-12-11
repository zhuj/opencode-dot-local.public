import type { ObjectMutationResult } from "../../../lib/mutation-types.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { type TaskChecklistRequest, type TaskCreateRequest, type TaskQueueCreateRequest, type TaskQueueUpdateRequest, type TaskRelationRequest, type TaskTransitionRequest, type TaskUpdateRequest } from "./requests.ts";
/** Optional host preflight, run only for a new durable task mutation. */
export type TaskCreationGuard = (candidate: {
    readonly object: unknown;
    readonly body: string;
}) => void | Promise<void>;
export declare function createTaskQueue(facade: ObjectFacade, request: TaskQueueCreateRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function updateTaskQueue(facade: ObjectFacade, request: TaskQueueUpdateRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function createTask(facade: ObjectFacade, request: TaskCreateRequest, signal?: AbortSignal, beforeCreate?: TaskCreationGuard): Promise<ObjectMutationResult>;
export declare function updateTask(facade: ObjectFacade, request: TaskUpdateRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function transitionTask(facade: ObjectFacade, request: TaskTransitionRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function mutateTaskChecklist(facade: ObjectFacade, request: TaskChecklistRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function mutateTaskRelation(facade: ObjectFacade, request: TaskRelationRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
