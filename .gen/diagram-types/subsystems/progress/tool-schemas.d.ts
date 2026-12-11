import { Schema } from "effect";
export declare const ProgressSummarySchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly verificationGaps: Schema.$Array<Schema.String>;
    readonly acceptanceEstablished: Schema.Literal<false>;
    readonly checkpointCount: Schema.Int;
    readonly recentCheckpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly relations: Schema.Struct<{
        readonly parent: Schema.NullOr<Schema.NonEmptyString>;
        readonly dependencies: Schema.$Array<Schema.Struct<{
            readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
            readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
            readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
            readonly lagDays: Schema.Int;
        }>>;
    }>;
    readonly checksum: Schema.String;
    readonly path: Schema.String;
    readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly receipt: Schema.optionalKey<Schema.Struct<{
        readonly requestId: Schema.String;
        readonly payloadHash: Schema.String;
        readonly type: Schema.String;
        readonly id: Schema.String;
        readonly checksum: Schema.NullOr<Schema.String>;
        readonly recordedAt: Schema.String;
    }>>;
}>;
export declare const ProgressResumeOutputSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly verificationGaps: Schema.$Array<Schema.String>;
    readonly acceptanceEstablished: Schema.Literal<false>;
    readonly checkpointCount: Schema.Int;
    readonly recentCheckpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly relations: Schema.Struct<{
        readonly parent: Schema.NullOr<Schema.NonEmptyString>;
        readonly dependencies: Schema.$Array<Schema.Struct<{
            readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
            readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
            readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
            readonly lagDays: Schema.Int;
        }>>;
    }>;
    readonly checksum: Schema.String;
    readonly path: Schema.String;
    readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly receipt: Schema.optionalKey<Schema.Struct<{
        readonly requestId: Schema.String;
        readonly payloadHash: Schema.String;
        readonly type: Schema.String;
        readonly id: Schema.String;
        readonly checksum: Schema.NullOr<Schema.String>;
        readonly recordedAt: Schema.String;
    }>>;
    readonly dependencies: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly dependencyType: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
        readonly lagDays: Schema.Int;
        readonly state: Schema.Literals<readonly ["ready", "waiting", "verification-pending", "missing", "partial", "unverified"]>;
        readonly status: Schema.optionalKey<Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>>;
        readonly verificationState: Schema.optionalKey<Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>>;
    }>>;
    readonly dependencyReadiness: Schema.Literals<readonly ["ready", "not-ready", "unknown"]>;
    readonly graphComplete: Schema.Boolean;
    readonly findings: Schema.$Array<Schema.Struct<{
        readonly code: Schema.Literals<readonly ["CYCLE", "MISSING_TARGET", "PARTIAL_TARGET", "UNVERIFIED_TARGET", "GRAPH_LIMIT"]>;
        readonly ids: Schema.$Array<Schema.String>;
        readonly message: Schema.String;
    }>>;
}>;
export declare const ProgressConvertPreviewInputSchema: Schema.Struct<{}>;
export declare const ProgressConvertApplyInputSchema: Schema.Struct<{
    readonly select: Schema.$Array<Schema.String>;
    readonly preimages: Schema.optionalKey<Schema.$Record<Schema.String, Schema.String>>;
}>;
export declare const ProgressConvertCandidateSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly kind: Schema.Literal<"native-work-item-dependencies">;
    readonly type: Schema.Literal<"work_item">;
    readonly recordId: Schema.String;
    readonly path: Schema.String;
    readonly checksum: Schema.String;
    readonly dependencyCount: Schema.Int;
    readonly targetIds: Schema.$Array<Schema.String>;
}>;
export declare const ProgressConvertPreviewOutputSchema: Schema.Struct<{
    readonly schema: Schema.Literal<"progress-dependency-conversion-plan/v1">;
    readonly candidates: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literal<"native-work-item-dependencies">;
        readonly type: Schema.Literal<"work_item">;
        readonly recordId: Schema.String;
        readonly path: Schema.String;
        readonly checksum: Schema.String;
        readonly dependencyCount: Schema.Int;
        readonly targetIds: Schema.$Array<Schema.String>;
    }>>;
    readonly invalid: Schema.$Array<Schema.Struct<{
        readonly recordId: Schema.String;
        readonly path: Schema.String;
        readonly reason: Schema.String;
    }>>;
    readonly preimage: Schema.String;
}>;
export declare const ProgressConvertApplyOutputSchema: Schema.Struct<{
    readonly schema: Schema.Literal<"progress-dependency-conversion-result/v1">;
    readonly results: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly recordId: Schema.String;
        readonly path: Schema.String;
        readonly state: Schema.Literals<readonly ["applied", "already-applied", "failed"]>;
        readonly reason: Schema.optionalKey<Schema.String>;
        readonly guidance: Schema.optionalKey<Schema.String>;
    }>>;
    readonly remaining: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literal<"native-work-item-dependencies">;
        readonly type: Schema.Literal<"work_item">;
        readonly recordId: Schema.String;
        readonly path: Schema.String;
        readonly checksum: Schema.String;
        readonly dependencyCount: Schema.Int;
        readonly targetIds: Schema.$Array<Schema.String>;
    }>>;
    readonly rePreviewRequired: Schema.optionalKey<Schema.Boolean>;
}>;
export declare const ProgressReviewOutputSchema: Schema.Struct<{
    readonly items: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly title: Schema.String;
        readonly outcome: Schema.String;
        readonly acceptance: Schema.$Array<Schema.String>;
        readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
        readonly owner: Schema.optionalKey<Schema.String>;
        readonly nextAction: Schema.String;
        readonly blockers: Schema.$Array<Schema.String>;
        readonly verification: Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>;
        readonly verificationGaps: Schema.$Array<Schema.String>;
        readonly acceptanceEstablished: Schema.Literal<false>;
        readonly checkpointCount: Schema.Int;
        readonly recentCheckpoints: Schema.$Array<Schema.Struct<{
            readonly id: Schema.optionalKey<Schema.String>;
            readonly note: Schema.String;
            readonly recordedAt: Schema.String;
            readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly verification: Schema.optionalKey<Schema.Struct<{
                readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
                readonly note: Schema.optionalKey<Schema.String>;
                readonly evidence: Schema.optionalKey<Schema.String>;
                readonly testResult: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
            }>>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
        }>>;
        readonly relations: Schema.Struct<{
            readonly parent: Schema.NullOr<Schema.NonEmptyString>;
            readonly dependencies: Schema.$Array<Schema.Struct<{
                readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
                readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
                readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
                readonly lagDays: Schema.Int;
            }>>;
        }>;
        readonly checksum: Schema.String;
        readonly path: Schema.String;
        readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
        readonly receipt: Schema.optionalKey<Schema.Struct<{
            readonly requestId: Schema.String;
            readonly payloadHash: Schema.String;
            readonly type: Schema.String;
            readonly id: Schema.String;
            readonly checksum: Schema.NullOr<Schema.String>;
            readonly recordedAt: Schema.String;
        }>>;
    }>>;
    readonly diagnostics: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly source: Schema.Struct<{
        readonly offset: Schema.Int;
        readonly limit: Schema.Int;
        readonly scanned: Schema.Int;
        readonly total: Schema.NullOr<Schema.Int>;
        readonly complete: Schema.Boolean;
        readonly observedCount: Schema.optionalKey<Schema.Int>;
        readonly continuation: Schema.NullOr<Schema.Struct<{
            readonly offset: Schema.Int;
            readonly cursor: Schema.optionalKey<Schema.String>;
        }>>;
        readonly issues: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
        readonly observation: Schema.optionalKey<Schema.Struct<{
            readonly observedAt: Schema.String;
            readonly includeBody: Schema.optionalKey<Schema.Boolean>;
            readonly consistency: Schema.Literal<"non-transactional-source-observation">;
            readonly reused: Schema.Boolean;
            readonly retention: Schema.Literals<readonly ["retained", "not-needed", "item-limit", "byte-limit"]>;
            readonly snapshotId: Schema.optionalKey<Schema.String>;
            readonly expiresAt: Schema.optionalKey<Schema.String>;
        }>>;
    }>;
    readonly matchedCount: Schema.Int;
    readonly hasMore: Schema.Boolean;
    readonly nonExhaustiveReasons: Schema.$Array<Schema.Literals<readonly ["source-incomplete", "later-page", "more-source-pages", "unverified-records", "source-issues"]>>;
    readonly matchingTotal: Schema.Null;
    readonly exhaustive: Schema.Boolean;
}>;
