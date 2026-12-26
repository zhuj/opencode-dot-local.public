import { Schema } from "effect";
/** Typed dependency inputs; `type` defaults to FS and `lagDays` to 0 at the mutation boundary. */
export declare const DependencyInputsSchema: Schema.$Array<Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly type: Schema.optionalKey<Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>>;
    readonly lagDays: Schema.optionalKey<Schema.Int>;
}>>;
export declare const ProgressPlanRequestSchema: Schema.Struct<{
    readonly requestId: Schema.optionalKey<Schema.String>;
    readonly name: Schema.optionalKey<Schema.String>;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.optionalKey<Schema.String>;
    readonly parentId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly type: Schema.optionalKey<Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>>;
        readonly lagDays: Schema.optionalKey<Schema.Int>;
    }>>>;
}>;
export declare const ProgressUpdateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.NonEmptyString;
    readonly title: Schema.optionalKey<Schema.String>;
    readonly outcome: Schema.optionalKey<Schema.String>;
    readonly acceptance: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly body: Schema.optionalKey<Schema.String>;
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>>;
    readonly nextAction: Schema.optionalKey<Schema.String>;
    readonly blockers: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly parentId: Schema.optionalKey<Schema.NullOr<Schema.NonEmptyString>>;
    readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly type: Schema.optionalKey<Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>>;
        readonly lagDays: Schema.optionalKey<Schema.Int>;
    }>>>;
    readonly checkpoint: Schema.optionalKey<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly verification: Schema.optionalKey<Schema.Struct<{
        state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        note: Schema.optionalKey<Schema.String>;
        evidence: Schema.optionalKey<Schema.String>;
        testResult: Schema.optionalKey<Schema.String>;
    }>>;
}>;
export declare const ProgressResumeRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
}>;
export declare const ProgressReviewRequestSchema: Schema.Struct<{
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly cursor: Schema.optionalKey<Schema.String>;
}>;
export declare const PlanningNodeTypeSchema: Schema.Literals<readonly ["planning_scope", "planning_phase", "planning_milestone", "planning_sync_point"]>;
export type PlanningNodeNativeType = typeof PlanningNodeTypeSchema.Type;
/**
 * Retry-safe native planning creation. `name` is the reserved slug the
 * client preview identity is derived from; when omitted the server derives
 * a deterministic id from the requestId fingerprint.
 */
export declare const PlanningNodeCreateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly type: Schema.Literals<readonly ["planning_scope", "planning_phase", "planning_milestone", "planning_sync_point"]>;
    readonly name: Schema.optionalKey<Schema.String>;
    readonly title: Schema.String;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly description: Schema.optionalKey<Schema.String>;
    readonly body: Schema.optionalKey<Schema.String>;
    readonly horizonStart: Schema.optionalKey<Schema.String>;
    readonly horizonFinish: Schema.optionalKey<Schema.String>;
    readonly statusDate: Schema.optionalKey<Schema.String>;
    readonly date: Schema.optionalKey<Schema.String>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly policy: Schema.optionalKey<Schema.Literals<readonly ["all", "any", "quorum"]>>;
    readonly quorum: Schema.optionalKey<Schema.Int>;
    readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly type: Schema.optionalKey<Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>>;
        readonly lagDays: Schema.optionalKey<Schema.Int>;
    }>>>;
    readonly readinessInputs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly required: Schema.Boolean;
        readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
}>;
export type PlanningNodeCreateRequest = typeof PlanningNodeCreateRequestSchema.Type;
export declare const PlanningRelationsSourceTypeSchema: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
export type PlanningRelationsSourceType = typeof PlanningRelationsSourceTypeSchema.Type;
/**
 * Replace-set native relations write. Exactly the supplied arrays replace the
 * stored ones; omitted arrays are preserved. Retry-safe via requestId +
 * expectedChecksum through the durable workflow mutation protocol.
 */
/**
 * R3-C5b: transient expected target checksum for decided readiness
 * transfers. Internal to the guarded write: validated against the
 * target's current checksum under the same mutation guard and NEVER
 * persisted (pinReadinessInputs strips it). Mismatch demotes the
 * decision to pending rather than approving against a moved target.
 */
export declare const PlanningRelationsReadinessInputSchema: Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly required: Schema.Boolean;
    readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
    readonly recordedAt: Schema.optionalKey<Schema.String>;
    readonly expectedTargetChecksum: Schema.optionalKey<Schema.NonEmptyString>;
}>;
export declare const PlanningRelationsReadinessInputsSchema: Schema.$Array<Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly required: Schema.Boolean;
    readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
    readonly recordedAt: Schema.optionalKey<Schema.String>;
    readonly expectedTargetChecksum: Schema.optionalKey<Schema.NonEmptyString>;
}>>;
export declare const PlanningRelationsUpdateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly sourceType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
    readonly sourceId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly expectedChecksum: Schema.NonEmptyString;
    readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly type: Schema.optionalKey<Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>>;
        readonly lagDays: Schema.optionalKey<Schema.Int>;
    }>>>;
    readonly readinessInputs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly required: Schema.Boolean;
        readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
        readonly expectedTargetChecksum: Schema.optionalKey<Schema.NonEmptyString>;
    }>>>;
}>;
export type PlanningRelationsUpdateRequest = typeof PlanningRelationsUpdateRequestSchema.Type;
export type ProgressPlanRequest = typeof ProgressPlanRequestSchema.Type;
export type ProgressUpdateRequest = typeof ProgressUpdateRequestSchema.Type;
export type ProgressResumeRequest = typeof ProgressResumeRequestSchema.Type;
export type ProgressReviewRequest = typeof ProgressReviewRequestSchema.Type;
