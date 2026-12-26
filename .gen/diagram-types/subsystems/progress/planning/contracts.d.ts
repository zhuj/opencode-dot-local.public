import type { Properties, UniversalRelationshipKind } from "../../base/notation.ts";
import type { PlanningEdgeKind, PlanningNodeKind } from "./vocabulary.ts";
export interface PlanningTypeIdentity {
    id: string;
    systemId?: string;
    localTypeId?: string;
    sourceKind?: "dot-local";
    universalKind?: UniversalRelationshipKind;
}
export interface PlanningEntity {
    id: string;
    type: string;
    label: string;
    properties: Properties;
    metadata?: Record<string, unknown>;
}
export interface PlanningRelationship {
    id: string;
    type: string;
    sourceId: string;
    targetId: string;
    label?: string;
    properties: Properties;
    metadata?: Record<string, unknown>;
}
export interface PlanningDocument {
    id: string;
    name: string;
    revision: number;
    entities: Record<string, PlanningEntity>;
    relationships: Record<string, PlanningRelationship>;
}
export interface PlanningProfile {
    id: string;
    nodeTypes: readonly PlanningTypeIdentity[];
    edgeTypes: readonly PlanningTypeIdentity[];
}
export interface PlanningDiagnostic {
    code: string;
    severity: "error" | "warning" | "info";
    message: string;
    elementIds: string[];
}
export type PlanningRowKind = PlanningNodeKind | "task";
export type DependencyType = "FS" | "SS" | "FF" | "SF";
/** Native typed dependency carried on projected entity metadata (`planningDependencies`). */
export interface PlanningNativeDependency {
    targetType: string;
    targetId: string;
    type: string;
    lagDays: number;
}
/** Native readiness input carried on projected syncpoint metadata (`readinessInputs`). */
export interface PlanningReadinessInput {
    targetType: string;
    targetId: string;
    required: boolean;
    decision: string;
    evidence?: string;
    pinnedTarget?: Record<string, unknown>;
}
export type GatePolicy = "all" | "any" | "quorum";
export type GateDecision = "pending" | "accepted" | "rejected";
export interface PlanningTask {
    sourceId: string;
    queueId: string;
    owner: string | null;
    status: string | null;
    deadline: string | null;
    scheduledAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
}
export interface PlanningClause {
    relationshipId: string;
    targetId: string;
    label: string;
    required: boolean;
    state: GateDecision | "stale" | "unknown";
    evidence: string | null;
}
export interface PlanningGate {
    state: "satisfied" | "not-satisfied" | "indeterminate";
    policy: GatePolicy;
    threshold: number;
    required: number;
    accepted: number;
    rejected: number;
    unknown: number;
    clauses: PlanningClause[];
}
export interface PlanningRow {
    id: string;
    kind: PlanningRowKind;
    label: string;
    parentId: string | null;
    parentRelationshipId: string | null;
    depth: number;
    childIds: string[];
    order: number;
    properties: Properties;
    /** Calendar-date windows include both endpoints. A milestone/syncpoint is a zero-duration event. */
    startDate: string | null;
    finishDate: string | null;
    scheduleId: string | null;
    scheduleScopeId: string | null;
    summary: boolean;
    coverage: {
        scheduled: number;
        total: number;
    };
    task?: PlanningTask;
    gate?: PlanningGate;
}
export interface PlanningLink extends PlanningRelationship {
    kind: PlanningEdgeKind;
    /** General source relationship shown as context; it has no planning-domain effect. */
    informational?: boolean;
    dependency?: DependencyType;
    lagDays?: number;
    boundary: boolean;
}
export interface PlanningModel {
    schemaVersion: "planning.v1";
    modelId: string;
    revision: number;
    scopeId: string | null;
    calendar: "calendar-days";
    dateConvention: "inclusive";
    scopes: {
        id: string;
        label: string;
    }[];
    roots: string[];
    rows: PlanningRow[];
    links: PlanningLink[];
    boundaryNodes: PlanningEntity[];
    diagnostics: PlanningDiagnostic[];
    valid: boolean;
    summary: {
        tasks: number;
        milestones: number;
        syncpoints: number;
        scheduled: number;
        unscheduled: number;
        startDate: string | null;
        finishDate: string | null;
    };
}
