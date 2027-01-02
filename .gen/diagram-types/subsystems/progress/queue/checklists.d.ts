import type { WorkItem } from "../schemas.ts";
import { type TaskContract } from "./contracts.ts";
import type { TaskChecklistRequest } from "./requests.ts";
export type TaskWorkItem = WorkItem & {
    readonly task: TaskContract;
};
/** Validate action-specific arguments so an LLM's extra fields are never silently ignored. */
export declare function validateChecklistAction(request: TaskChecklistRequest): void;
/** Stages and DoD share editing mechanics, while DoD keeps the existing verification ledger. */
export declare function withTaskChecklist(item: TaskWorkItem, request: TaskChecklistRequest): TaskWorkItem;
