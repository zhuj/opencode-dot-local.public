import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
import { type PlanningSource, type SafeInventory, type SafeSource } from "./inventory.ts";
import { type SafeFinding, type SafeScope } from "./validation.ts";
export declare const SafeContextRequestSchema: Schema.Struct<{
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly projectId: Schema.NonEmptyString;
}>;
export declare const SafePiBoardRequestSchema: Schema.Struct<{
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly piId: Schema.NonEmptyString;
}>;
export declare const SafeOutcomeHistoryRequestSchema: Schema.Struct<{
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly objectiveId: Schema.NonEmptyString;
}>;
export declare const SafeWsjfRequestSchema: Schema.Struct<{
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly piId: Schema.NonEmptyString;
    readonly cohort: Schema.String;
}>;
export declare const SafeValidateRequestSchema: Schema.Struct<{
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly projectId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly piId: Schema.optionalKey<Schema.NonEmptyString>;
}>;
export type SafeContextRequest = typeof SafeContextRequestSchema.Type;
export type SafePiBoardRequest = typeof SafePiBoardRequestSchema.Type;
export type SafeOutcomeHistoryRequest = typeof SafeOutcomeHistoryRequestSchema.Type;
export type SafeWsjfRequest = typeof SafeWsjfRequestSchema.Type;
export type SafeValidateRequest = typeof SafeValidateRequestSchema.Type;
export declare function readSafeContext(facade: ObjectFacade, request: SafeContextRequest, signal?: AbortSignal): Promise<{
    complete: boolean;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
        complete: boolean;
    };
    relationshipInspection: {
        checked: number;
        maximum: number;
        complete: boolean;
    };
    sourceIssues: import("./inventory.ts").SafeIssue[];
    omittedSourceIssues: number;
    findingCount: number;
    findings: SafeFinding[];
    omittedFindings: number;
    project: {
        type: "project";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "project";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    };
    records: ({
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        kind: "development" | "operational";
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        startsOn: string;
        endsOn: string;
        mode: "ai-native" | "core" | "hybrid";
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        startsOn: string;
        endsOn: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        kind: "key-result" | "outcome" | "pi-objective";
        commitment: "committed" | "uncommitted" | undefined;
        plannedBusinessValue: number | undefined;
        actualBusinessValue: number | undefined;
        metric: {
            readonly unit: string;
            readonly target: number;
            readonly baseline?: number | undefined;
            readonly actual?: number | undefined;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        } | undefined;
        level: string;
        assessment: {
            by: string;
            observedAt?: string | undefined;
            note: string;
            noteTruncated: boolean;
        } | undefined;
        evidenceCount: number;
        reviewCount: number;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        author: string;
        observedAt: string;
        measuredValue: number;
        target: {
            readonly unit: string;
            readonly value: number;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        };
        evidenceCount: number;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        roam: "accepted" | "mitigated" | "owned" | "resolved" | "untriaged";
        owner: string | undefined;
        decision: string | undefined;
        mitigation: string | undefined;
        decisionTruncated: boolean;
        mitigationTruncated: boolean;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        estimate: {
            readonly value: number;
            readonly unit: string;
        } | undefined;
        wsjf: {
            readonly cohort: string;
            readonly businessValue?: number | undefined;
            readonly timeCriticality?: number | undefined;
            readonly riskReductionOpportunityEnablement?: number | undefined;
            readonly jobSize?: number | undefined;
        } | undefined;
        work: {
            type: "feature" | "work_item";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
            state: "observed";
        } | {
            type: "feature" | "work_item";
            id: string;
            state: "ambiguous" | "missing" | "partial" | "unobserved";
        } | {
            type: "feature" | "work_item";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
            state: "observed";
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
            kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task" | null;
            queueId: string | null;
            dependsOn: string[];
            dependsOnCount: number;
            requiresToFinish: string[];
            requiresToFinishCount: number;
        } | {
            type: "feature" | "work_item";
            id: string;
            state: "ambiguous" | "missing" | "partial" | "unobserved";
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
            kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task" | null;
            queueId: string | null;
            dependsOn: string[];
            dependsOnCount: number;
            requiresToFinish: string[];
            requiresToFinishCount: number;
        };
    })[];
    page: {
        offset: number;
        limit: number;
        observedCount: number;
        hasMore: boolean;
    };
}>;
/** Internal common observation for the MCP and editor board projections. */
export declare function observeSafePiBoard(facade: ObjectFacade, request: SafePiBoardRequest, signal?: AbortSignal): Promise<{
    view: {
        inventory: SafeInventory;
        scopes: {
            of: (source: PlanningSource) => SafeScope;
            pi: (id: string) => SafeScope;
        };
        validation: {
            findings: SafeFinding[];
            invalid: Set<string>;
            inspected: Set<string>;
            complete: boolean;
            checked: number;
        };
        page<T>(records: readonly T[]): {
            values: T[];
            page: {
                offset: number;
                limit: number;
                observedCount: number;
                hasMore: boolean;
            };
        };
    };
    id: string;
    pi: SafeSource<"safe_pi"> | undefined;
    scope: SafeScope;
    records: PlanningSource[];
    findings: SafeFinding[];
}>;
export declare function readSafePiBoard(facade: ObjectFacade, request: SafePiBoardRequest, signal?: AbortSignal): Promise<{
    complete: boolean;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
        complete: boolean;
    };
    relationshipInspection: {
        checked: number;
        maximum: number;
        complete: boolean;
    };
    sourceIssues: import("./inventory.ts").SafeIssue[];
    omittedSourceIssues: number;
    findingCount: number;
    findings: SafeFinding[];
    omittedFindings: number;
    pi: {
        type: "safe_pi";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "safe_pi";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        kind: "development" | "operational";
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        startsOn: string;
        endsOn: string;
        mode: "ai-native" | "core" | "hybrid";
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        startsOn: string;
        endsOn: string;
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        kind: "key-result" | "outcome" | "pi-objective";
        commitment: "committed" | "uncommitted" | undefined;
        plannedBusinessValue: number | undefined;
        actualBusinessValue: number | undefined;
        metric: {
            readonly unit: string;
            readonly target: number;
            readonly baseline?: number | undefined;
            readonly actual?: number | undefined;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        } | undefined;
        level: string;
        assessment: {
            by: string;
            observedAt?: string | undefined;
            note: string;
            noteTruncated: boolean;
        } | undefined;
        evidenceCount: number;
        reviewCount: number;
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        author: string;
        observedAt: string;
        measuredValue: number;
        target: {
            readonly unit: string;
            readonly value: number;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        };
        evidenceCount: number;
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        roam: "accepted" | "mitigated" | "owned" | "resolved" | "untriaged";
        owner: string | undefined;
        decision: string | undefined;
        mitigation: string | undefined;
        decisionTruncated: boolean;
        mitigationTruncated: boolean;
        state: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        estimate: {
            readonly value: number;
            readonly unit: string;
        } | undefined;
        wsjf: {
            readonly cohort: string;
            readonly businessValue?: number | undefined;
            readonly timeCriticality?: number | undefined;
            readonly riskReductionOpportunityEnablement?: number | undefined;
            readonly jobSize?: number | undefined;
        } | undefined;
        work: {
            type: "feature" | "work_item";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
            state: "observed";
        } | {
            type: "feature" | "work_item";
            id: string;
            state: "ambiguous" | "missing" | "partial" | "unobserved";
        } | {
            type: "feature" | "work_item";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
            state: "observed";
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
            kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task" | null;
            queueId: string | null;
            dependsOn: string[];
            dependsOnCount: number;
            requiresToFinish: string[];
            requiresToFinishCount: number;
        } | {
            type: "feature" | "work_item";
            id: string;
            state: "ambiguous" | "missing" | "partial" | "unobserved";
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
            kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task" | null;
            queueId: string | null;
            dependsOn: string[];
            dependsOnCount: number;
            requiresToFinish: string[];
            requiresToFinishCount: number;
        };
        state: string;
    };
    art: {
        type: "safe_art";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "safe_art";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    } | null;
    project: {
        type: "project";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "project";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    } | null;
    records: ({
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        kind: "development" | "operational";
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        startsOn: string;
        endsOn: string;
        mode: "ai-native" | "core" | "hybrid";
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        startsOn: string;
        endsOn: string;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        kind: "key-result" | "outcome" | "pi-objective";
        commitment: "committed" | "uncommitted" | undefined;
        plannedBusinessValue: number | undefined;
        actualBusinessValue: number | undefined;
        metric: {
            readonly unit: string;
            readonly target: number;
            readonly baseline?: number | undefined;
            readonly actual?: number | undefined;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        } | undefined;
        level: string;
        assessment: {
            by: string;
            observedAt?: string | undefined;
            note: string;
            noteTruncated: boolean;
        } | undefined;
        evidenceCount: number;
        reviewCount: number;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        author: string;
        observedAt: string;
        measuredValue: number;
        target: {
            readonly unit: string;
            readonly value: number;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        };
        evidenceCount: number;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        roam: "accepted" | "mitigated" | "owned" | "resolved" | "untriaged";
        owner: string | undefined;
        decision: string | undefined;
        mitigation: string | undefined;
        decisionTruncated: boolean;
        mitigationTruncated: boolean;
    } | {
        type: "safe_art" | "safe_assignment" | "safe_capability" | "safe_iteration" | "safe_objective" | "safe_observation" | "safe_pi" | "safe_portfolio" | "safe_risk" | "safe_team" | "safe_value_stream";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        scope: {
            portfolioId?: string;
            valueStreamId?: string;
            artId?: string;
            piId?: string;
            teamId?: string;
            projectIds: string[];
            projectCount: number;
        };
        references: import("../../lib/model/index.ts").SemanticReference[];
        referenceCount: number;
        hasFindings: boolean | null;
        estimate: {
            readonly value: number;
            readonly unit: string;
        } | undefined;
        wsjf: {
            readonly cohort: string;
            readonly businessValue?: number | undefined;
            readonly timeCriticality?: number | undefined;
            readonly riskReductionOpportunityEnablement?: number | undefined;
            readonly jobSize?: number | undefined;
        } | undefined;
        work: {
            type: "feature" | "work_item";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
            state: "observed";
        } | {
            type: "feature" | "work_item";
            id: string;
            state: "ambiguous" | "missing" | "partial" | "unobserved";
        } | {
            type: "feature" | "work_item";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
            state: "observed";
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
            kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task" | null;
            queueId: string | null;
            dependsOn: string[];
            dependsOnCount: number;
            requiresToFinish: string[];
            requiresToFinishCount: number;
        } | {
            type: "feature" | "work_item";
            id: string;
            state: "ambiguous" | "missing" | "partial" | "unobserved";
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
            kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task" | null;
            queueId: string | null;
            dependsOn: string[];
            dependsOnCount: number;
            requiresToFinish: string[];
            requiresToFinishCount: number;
        };
    })[];
    page: {
        offset: number;
        limit: number;
        observedCount: number;
        hasMore: boolean;
    };
}>;
export declare function readSafeOutcomeHistory(facade: ObjectFacade, request: SafeOutcomeHistoryRequest, signal?: AbortSignal): Promise<{
    complete: boolean;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
        complete: boolean;
    };
    relationshipInspection: {
        checked: number;
        maximum: number;
        complete: boolean;
    };
    sourceIssues: import("./inventory.ts").SafeIssue[];
    omittedSourceIssues: number;
    findingCount: number;
    findings: SafeFinding[];
    omittedFindings: number;
    objective: {
        type: "safe_objective";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "safe_objective";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    };
    metric: {
        readonly unit: string;
        readonly target: number;
        readonly baseline?: number | undefined;
        readonly actual?: number | undefined;
        readonly direction?: "at-least" | "at-most" | "equal" | undefined;
    } | null;
    legacyAssessment: {
        readonly by: string;
        readonly note: string;
        readonly observedAt?: string | undefined;
    } | null;
    records: {
        type: "safe_observation";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        author: string;
        observedAt: string;
        measuredValue: number;
        target: {
            readonly unit: string;
            readonly value: number;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        };
        objectiveChecksum: string;
        note: string | undefined;
        evidences: readonly {
            readonly kind: "documentation" | "owner-decision" | "source" | "test-result";
            readonly recordedAt?: string | undefined;
            readonly id: string;
            readonly source: {
                readonly root: "project";
                readonly path: string;
                readonly locator?: string | undefined;
            };
            readonly description: string;
        }[];
        followUpWorkItems: {
            type: "work_item";
            id: string;
            state: "observed" | ("ambiguous" | "missing" | "partial" | "unobserved");
            title: string | null;
            status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned" | null;
            retiredAt: string | null;
        }[];
    }[];
    page: {
        offset: number;
        limit: number;
        observedCount: number;
        hasMore: boolean;
    };
}>;
export declare function rankSafeWsjf(facade: ObjectFacade, request: SafeWsjfRequest, signal?: AbortSignal): Promise<{
    complete: boolean;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
        complete: boolean;
    };
    relationshipInspection: {
        checked: number;
        maximum: number;
        complete: boolean;
    };
    sourceIssues: import("./inventory.ts").SafeIssue[];
    omittedSourceIssues: number;
    findingCount: number;
    findings: SafeFinding[];
    omittedFindings: number;
    pi: {
        type: "safe_pi";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "safe_pi";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    };
    cohort: string;
    formula: string;
    provisional: boolean;
    records: {
        assignment: {
            type: "safe_assignment";
            id: string;
            title: string;
            retiredAt: string | null;
            path: string;
            checksum: string;
        };
        target: {
            type: "feature";
            id: string;
        } | {
            type: "work_item";
            id: string;
        };
        inputs: {
            readonly cohort: string;
            readonly businessValue?: number | undefined;
            readonly timeCriticality?: number | undefined;
            readonly riskReductionOpportunityEnablement?: number | undefined;
            readonly jobSize?: number | undefined;
        } | null | undefined;
        score: number | null;
        reason: "cohort-unspecified" | "inputs-incomplete" | "planning-findings" | "scope-unresolved" | "target-retired" | undefined;
        rank: number | null;
    }[];
    page: {
        offset: number;
        limit: number;
        observedCount: number;
        hasMore: boolean;
    };
}>;
export declare function validateSafe(facade: ObjectFacade, request: SafeValidateRequest, signal?: AbortSignal): Promise<{
    complete: boolean;
    observedAt: string;
    consistency: "non-transactional";
    scan: {
        inspected: number;
        observed: number;
        maximum: number;
        complete: boolean;
    };
    relationshipInspection: {
        checked: number;
        maximum: number;
        complete: boolean;
    };
    sourceIssues: import("./inventory.ts").SafeIssue[];
    omittedSourceIssues: number;
    findingCount: number;
    root: {
        type: "project";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "safe_pi";
        id: string;
        title: string;
        retiredAt: string | null;
        path: string;
        checksum: string;
        state: "observed";
    } | {
        type: "project";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    } | {
        type: "safe_pi";
        id: string;
        state: "ambiguous" | "missing" | "partial" | "unobserved";
    } | null;
    valid: boolean | null;
    errors: number;
    unknown: number;
    findings: SafeFinding[];
    page: {
        offset: number;
        limit: number;
        observedCount: number;
        hasMore: boolean;
    };
}>;
