import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { type AcceptanceItemInput, type VerificationCriterion, type VerificationObservation } from "./contracts.ts";
export type VerificationFreshness = "current" | "stale" | "unknown";
export interface VerificationReason {
    readonly code: string;
    readonly message: string;
    readonly path?: string;
    readonly criterion?: {
        readonly type: VerificationCriterion["type"];
        readonly id: string;
    };
}
export interface CurrentCriterion {
    readonly type: VerificationCriterion["type"];
    readonly id: string;
    readonly revision: string | null;
    readonly state: "current" | "retired" | "unknown";
    readonly reasons: readonly VerificationReason[];
    readonly source?: {
        readonly path: string;
        readonly checksum: string;
    };
}
export interface VerificationFileState {
    readonly state: "read" | "missing" | "unreadable" | "unconfigured" | "omitted" | "changed";
    readonly checksum?: string;
}
export interface VerificationEvaluationContext {
    readonly criteria: readonly CurrentCriterion[];
    readonly files: ReadonlyMap<string, VerificationFileState>;
}
export interface ObservationCriterionAssessment {
    readonly type: VerificationCriterion["type"];
    readonly id: string;
    readonly revision: string;
    readonly freshness: VerificationFreshness;
    readonly reasons: readonly VerificationReason[];
}
export interface VerificationObservationAssessment {
    readonly id: string;
    readonly kind: VerificationObservation["kind"];
    readonly state: VerificationObservation["state"];
    readonly recordedAt: string;
    readonly freshness: VerificationFreshness;
    readonly reasons: readonly VerificationReason[];
    readonly criteria: readonly ObservationCriterionAssessment[];
}
/** Evidence/review append operations and bookkeeping timestamps do not alter a criterion's contract. */
export declare function criterionContractRevision(stored: StoredObject): string;
export declare function withAcceptanceItems(item: WorkItem, items: readonly AcceptanceItemInput[], mode?: "convert" | "revise"): WorkItem;
/** Existing observations remain historical records; a correction uses a distinct entry ID. */
export declare function appendVerificationObservation(item: WorkItem, input: VerificationObservation): WorkItem;
export declare function guardVerificationCriteria(facade: ObjectFacade, item: WorkItem, observation: VerificationObservation, signal?: AbortSignal): Promise<void>;
/** The policy compares declared content, never timestamps or a commit name alone. */
export declare function evaluateVerificationObservation(observation: VerificationObservation, context: VerificationEvaluationContext): VerificationObservationAssessment;
export interface VerificationAssessmentOptions {
    readonly projectRoot?: string;
    readonly observationLimit?: number;
    readonly maxFiles?: number;
}
export declare function assessVerification(facade: ObjectFacade, id: string, options?: VerificationAssessmentOptions, signal?: AbortSignal): Promise<{
    id: string;
    path: string;
    checksum: string;
    policy: string;
    criteria: {
        type: "scenario_acceptance_criteria" | "work_acceptance";
        id: string;
        revision: string | null;
        freshness: VerificationFreshness;
        state: string;
        observationId?: string | undefined;
        source?: {
            readonly path: string;
            readonly checksum: string;
        } | undefined;
        reasons: VerificationReason[];
    }[];
    observations: VerificationObservationAssessment[];
    diagnostics: VerificationReason[];
    currentPassingSupport: boolean;
    acceptanceEstablished: false;
    executionIndependentlyVerified: false;
    history: {
        total: number;
        inspected: number;
        omitted: number;
        offset: number;
        fullSource: string;
    };
    fileScope: {
        total: number;
        read: number;
        maximum: number;
    };
    consistency: string;
    limitations: string[];
}>;
