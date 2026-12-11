import { type ObjectFacade } from "../../lib/types.ts";
import type { TaskQueue, WorkItem } from "../progress/schemas.ts";
import type { ADR } from "../structree/schemas/adr.ts";
import type { Feature } from "../structree/schemas/feature.ts";
import type { Project, ProjectGoal } from "../structree/schemas/project.ts";
import type { AcceptanceTest, ScenarioTest, UnitTest } from "../structree/schemas/test-objects.ts";
import { type SafeType, safeDefinitions } from "./registry.ts";
export declare const SAFE_SCAN_MAX = 20000;
export declare const SAFE_PAGE_MAX = 100;
export declare const SAFE_ISSUE_MAX = 100;
type PlanningObjects = {
    [D in (typeof safeDefinitions)[number] as D["name"]]: D["schema"]["Type"];
};
type SourceObjects = PlanningObjects & {
    project: Project;
    project_goal: ProjectGoal;
    feature: Feature;
    work_item: WorkItem;
    task_queue: TaskQueue;
    adr: ADR;
    unit_test: UnitTest;
    scenario_test: ScenarioTest;
    acceptance_test: AcceptanceTest;
};
export type SourceType = keyof SourceObjects;
export interface SafeRef {
    readonly type: SourceType;
    readonly id: string;
}
export interface SafeSource<T extends SourceType> {
    readonly type: T;
    readonly id: string;
    readonly object: SourceObjects[T];
    readonly path: string;
    readonly checksum: string;
}
export type PlanningSource = {
    [T in SafeType]: SafeSource<T>;
}[SafeType];
type UnresolvedState = "partial" | "ambiguous" | "missing" | "unobserved";
export interface SafeIssue {
    readonly code: string;
    readonly message: string;
    readonly source?: SafeRef;
    readonly field?: string;
    readonly target?: SafeRef;
    readonly path?: string;
}
export interface SafeInventory {
    readonly planning: readonly PlanningSource[];
    readonly workItems: readonly SafeSource<"work_item">[];
    readonly complete: boolean;
    readonly issues: readonly SafeIssue[];
    readonly scan: {
        readonly inspected: number;
        readonly observed: number;
        readonly maximum: number;
    };
    readonly observedAt: string;
    get<T extends SourceType>(type: T, id: string): SafeSource<T> | undefined;
    unresolved(type: SourceType, id: string): UnresolvedState;
    otherTypes(type: SourceType, id: string): readonly SourceType[];
}
export declare const safeKey: (type: string, id: string) => string;
export declare const compareSafeIds: (left: string, right: string) => number;
export declare function loadSafeInventory(facade: ObjectFacade, maxScan?: number, signal?: AbortSignal): Promise<SafeInventory>;
export {};
