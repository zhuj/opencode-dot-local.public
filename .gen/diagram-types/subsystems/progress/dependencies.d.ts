import type { ObjectFacade, ReadObject, StoredObject } from "../../lib/types.ts";
import { type Dependency, type DependencyInput, type PlanningMilestone, type PlanningSyncPoint, type ReadinessInput, type WorkItem } from "./schemas.ts";
import type { CompleteWorkItem } from "./source.ts";
export interface ProgressFinding {
    readonly code: "CYCLE" | "MISSING_TARGET" | "PARTIAL_TARGET" | "UNVERIFIED_TARGET" | "GRAPH_LIMIT";
    readonly ids: readonly string[];
    readonly message: string;
}
export interface DependencyState {
    readonly id: string;
    readonly targetType: Dependency["targetType"];
    readonly dependencyType: Dependency["type"];
    readonly lagDays: number;
    readonly state: "ready" | "waiting" | "verification-pending" | "missing" | "partial" | "unverified";
    readonly status?: WorkItem["status"];
    readonly verificationState?: WorkItem["verification"]["state"];
}
export type ProgressDependencyRecord = WorkItem | PlanningMilestone | PlanningSyncPoint;
export type CompleteProgressRecord = StoredObject<ProgressDependencyRecord> & Pick<ReadObject, "assurance">;
/** All typed dependency target ids, in stored order. */
export declare function dependencyTargetIds(dependencies: readonly Dependency[]): string[];
/** FS dependencies are the blocking kind; SS/FF/SF never block readiness. */
export declare function blockingDependencies(dependencies: readonly Dependency[]): Dependency[];
export declare function blockingDependencyIds(dependencies: readonly Dependency[]): string[];
/** Blocking dependency ids that name work items (the historical task/workflow blocker shape). */
export declare function blockingWorkItemDependencyIds(dependencies: readonly Dependency[]): string[];
/**
 * Normalize request-side dependency inputs at a write boundary: canonicalize
 * ids, default type/lag, drop exact duplicate triples (the historical
 * forgiving writer behavior), and hard-reject self-dependencies and
 * out-of-endpoint owners/targets. Stored records still reject duplicate
 * triples through DependenciesSchema.
 */
export declare function normalizeDependencies(ownerType: string, ownerId: string, inputs: readonly (DependencyInput | Dependency)[]): Dependency[];
/**
 * Readiness inputs live only on sync points, and their targets are work
 * items or milestones (enforced by ReadinessInputSchema's targetType, which
 * cannot name a sync point, so a self-input is unrepresentable). Normalize ids.
 */
export declare function normalizeReadinessInputs(ownerType: string, _ownerId: string, inputs: readonly ReadinessInput[]): ReadinessInput[];
/** The bound limits source reads, not claims of graph completeness. Missing/partial targets stay unknown. */
export declare function inspectProgressGraph(facade: ObjectFacade, root: CompleteProgressRecord, signal?: AbortSignal): Promise<{
    dependencies: DependencyState[];
    dependencyReadiness: string;
    findings: ProgressFinding[];
    graphComplete: boolean;
}>;
export declare function guardProgressDependencies(facade: ObjectFacade, candidate: CompleteProgressRecord, signal?: AbortSignal): Promise<void>;
export declare function guardProgressRelations(facade: ObjectFacade, candidate: CompleteWorkItem, signal?: AbortSignal): Promise<void>;
