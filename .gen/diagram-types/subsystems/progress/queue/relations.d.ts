import type { ObjectMutationChange } from "../../../lib/mutation-types.ts";
import type { TaskWorkItem } from "./checklists.ts";
import type { TaskRelationRequest } from "./requests.ts";
export type OutgoingTaskRelation = Pick<TaskRelationRequest, "kind" | "targetId">;
export declare function markTaskRelationRemoval(change: ObjectMutationChange, removal: OutgoingTaskRelation): void;
export declare function taskRelationRemoval(change: ObjectMutationChange): OutgoingTaskRelation | undefined;
export declare function outgoingTaskTargets(item: TaskWorkItem, kind: OutgoingTaskRelation["kind"]): readonly string[];
export declare function withOutgoingTaskTargets(item: TaskWorkItem, kind: OutgoingTaskRelation["kind"], targets: readonly string[]): TaskWorkItem;
