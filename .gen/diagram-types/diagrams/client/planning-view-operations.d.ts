import type { PlanningRow } from "../../subsystems/progress/planning/contracts.ts";
import type { ModelDocument, Operation } from "../contracts.js";
/** Hidden group occurrences cannot keep their still-included descendants collapsed. */
export declare function planningRowsInView(rows: readonly PlanningRow[], included: ReadonlySet<string>, collapsed: ReadonlySet<string>): PlanningRow[];
export type PlanningSortMode = "manual" | "name" | "date" | "deadline" | "status";
export type PlanningSortDirection = "asc" | "desc";
/**
 * View-only hierarchical sibling sort. The forest is rebuilt from `parentId`
 * (rows whose parent is absent from `rows` are roots), each sibling group is
 * sorted by `mode`/`direction`, and the result is flattened depth-first, so a
 * row never leaves its parent group. Input array and row objects are untouched.
 */
export declare function sortPlanningRows(rows: readonly PlanningRow[], mode: PlanningSortMode, direction: PlanningSortDirection): PlanningRow[];
/** A Gantt row aggregates every occurrence of its canonical object in this view. */
export declare function planningRemoveViewObjectsOperations(document: ModelDocument, viewId: string, selection: {
    entityIds?: readonly string[];
    relationshipIds?: readonly string[];
    occurrenceIds?: readonly string[];
}): Operation[];
