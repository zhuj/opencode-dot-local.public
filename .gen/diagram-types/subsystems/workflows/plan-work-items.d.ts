import type { SourceGraphIssue } from "../../lib/source-graph.ts";
import { type ObjectFacade } from "../../lib/types.ts";
import { type WorkItem } from "../progress/schemas.ts";
import type { WorkflowSourceRevision } from "./workflow-record-schemas.ts";
export interface PlanWorkItem {
    readonly object: WorkItem;
    readonly revision: WorkflowSourceRevision;
}
export interface PlanWorkItemInventory {
    readonly get: (id: string) => PlanWorkItem | undefined;
    readonly scanIssue: SourceGraphIssue | undefined;
}
/** Native gets scan the type on each call; cursor pages reuse a single work-item observation. */
export declare function loadPlanWorkItems(facade: ObjectFacade, signal?: AbortSignal): Promise<PlanWorkItemInventory>;
