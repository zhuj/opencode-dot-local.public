import type { WorkItem } from "../progress/schemas.ts";
import type { PlanWorkItem, PlanWorkItemInventory } from "./plan-work-items.ts";
type Relations = WorkItem["relations"];
interface PlanRelationStep {
    readonly id: string;
    readonly correlationId: string;
    readonly relations: Relations;
    readonly creates: boolean;
}
interface PlanRelations {
    readonly steps: readonly PlanRelationStep[];
    readonly inventory: PlanWorkItemInventory;
}
export declare function inspectPlanRelations(input: PlanRelations, signal?: AbortSignal): {
    findings: {
        readonly code: string;
        readonly message: string;
        readonly repairOwner: {
            readonly type: string;
            readonly id: string;
        };
        readonly field?: string | undefined;
        readonly category: "candidate-semantic" | "structural";
        readonly severity: "error" | "info" | "warning";
    }[];
    observed: MapIterator<PlanWorkItem>;
};
export {};
