import type { PlanningDiagnostic, PlanningDocument, PlanningEntity, PlanningGate, PlanningModel, PlanningNativeDependency, PlanningProfile, PlanningReadinessInput, PlanningRelationship, PlanningRow } from "./contracts.ts";
export type * from "./contracts.ts";
export * from "./vocabulary.ts";
export declare function isPlanningDate(value: unknown): value is string;
export declare const planningDay: (value: unknown) => number | null;
export declare function shiftPlanningDate(date: string, days: number): string;
export declare const inclusiveDateDuration: (start: string, finish: string) => number;
/** Retained evidence binds exact source bytes or milestone fields; it is not an execution authorization. */
export declare function planningTargetBinding(entity: PlanningEntity): Record<string, unknown>;
/** Index projected entities by native source identity (`sourceType`/`sourceId` properties). */
export declare function planningSourceIndex(document: PlanningDocument): ReadonlyMap<string, PlanningEntity>;
export declare function resolvePlanningSourceEntity(document: PlanningDocument, targetType: string, targetId: string): PlanningEntity | undefined;
export declare function planningNativeDependenciesOf(entity: PlanningEntity): readonly PlanningNativeDependency[];
export declare function planningReadinessInputsOf(entity: PlanningEntity): readonly PlanningReadinessInput[];
/**
 * Evaluate a syncpoint gate over its native readiness inputs. `resolveTarget`
 * rebinds each input to the current projected entity; a decision is pinned
 * only when its recorded `pinnedTarget` still stabilizes equal to the current
 * target binding, exactly as the legacy edge-metadata semantics behaved.
 */
export declare function evaluatePlanningGate(node: PlanningEntity, inputs: readonly PlanningReadinessInput[], resolveTarget: (targetType: string, targetId: string) => PlanningEntity | undefined): PlanningGate;
export interface NativeDependencyLinkResult {
    readonly links: readonly (PlanningRelationship & {
        kind: "precedes";
    })[];
    readonly missing: readonly {
        readonly ownerId: string;
        readonly linkId: string;
        readonly targetType: string;
        readonly targetId: string;
    }[];
}
/**
 * Synthesize planning precedes links from native metadata dependencies.
 * Storage direction is dependent -> prerequisite; planning links run
 * predecessor -> dependent. Shape-invalid entries are skipped here and
 * reported by validatePlanning; unresolved targets produce no link.
 */
export declare function synthesizeNativeDependencyLinks(document: PlanningDocument): NativeDependencyLinkResult;
/** Shared validation also runs for generic graph edits, source observations and MCP mutations. */
export declare function validatePlanning(document: PlanningDocument, profile: PlanningProfile): PlanningDiagnostic[];
export declare function buildPlanningModel(document: PlanningDocument, profile: PlanningProfile, options?: {
    scopeId?: string;
}): PlanningModel;
export declare function buildPlanningExport(snapshot: {
    document: PlanningDocument;
    checksum: string;
}, profile: PlanningProfile, options?: {
    scopeId?: string;
}): {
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
    links: import("./contracts.ts").PlanningLink[];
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
    model: {
        id: string;
        name: string;
        revision: number;
        checksum: string;
    };
    semantics: {
        taskIdentity: string;
        dateUnit: string;
        plannedFinish: string;
        taskWorkflow: string;
        storyPointTimeConversion: string;
        gatePurpose: string;
    };
    nodes: PlanningEntity[];
    edges: {
        id: string;
        type: string;
        sourceId: string;
        targetId: string;
        label?: string;
        properties: import("../../base/notation.ts").Properties;
        metadata?: Record<string, unknown>;
    }[];
};
