import { Schema } from "effect";
export declare const TaskQueueCreateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly projectId: Schema.NonEmptyString;
    readonly name: Schema.optionalKey<Schema.String>;
    readonly title: Schema.String;
    readonly description: Schema.optionalKey<Schema.String>;
}>;
export declare const TaskQueueUpdateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.String;
    readonly note: Schema.String;
    readonly title: Schema.optionalKey<Schema.String>;
    readonly description: Schema.optionalKey<Schema.String>;
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["active", "archived"]>>;
}>;
export declare const TaskCreateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly queueId: Schema.NonEmptyString;
    readonly name: Schema.optionalKey<Schema.String>;
    readonly title: Schema.String;
    readonly description: Schema.String;
    readonly kind: Schema.optionalKey<Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>>;
    readonly parentId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.optionalKey<Schema.String>;
    readonly body: Schema.optionalKey<Schema.String>;
    readonly deadline: Schema.optionalKey<Schema.NullOr<Schema.String>>;
    readonly scheduledAt: Schema.optionalKey<Schema.NullOr<Schema.String>>;
    readonly stages: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly required: Schema.optionalKey<Schema.Boolean>;
    }>>>;
    readonly dod: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
    }>>>;
    readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    readonly requiresToFinish: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    readonly relatesTo: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
}>;
export declare const TaskGetRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly includeBody: Schema.optionalKey<Schema.Boolean>;
}>;
export declare const TaskQueryRequestSchema: Schema.Struct<{
    readonly queueId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly projectId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly parentId: Schema.optionalKey<Schema.NullOr<Schema.NonEmptyString>>;
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>>;
    readonly kind: Schema.optionalKey<Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly overdue: Schema.optionalKey<Schema.Boolean>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const TaskTreeRequestSchema: Schema.Struct<{
    readonly projectId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly queueId: Schema.optionalKey<Schema.NonEmptyString>;
    readonly id: Schema.optionalKey<Schema.NonEmptyString>;
    readonly depth: Schema.optionalKey<Schema.Int>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const TaskReadyRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const TaskUpdateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.String;
    readonly note: Schema.String;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly title: Schema.optionalKey<Schema.String>;
    readonly description: Schema.optionalKey<Schema.String>;
    readonly body: Schema.optionalKey<Schema.String>;
    readonly kind: Schema.optionalKey<Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>>;
    readonly deadline: Schema.optionalKey<Schema.NullOr<Schema.String>>;
    readonly scheduledAt: Schema.optionalKey<Schema.NullOr<Schema.String>>;
    readonly owner: Schema.optionalKey<Schema.NullOr<Schema.String>>;
    readonly parentId: Schema.optionalKey<Schema.NullOr<Schema.NonEmptyString>>;
    readonly nextAction: Schema.optionalKey<Schema.String>;
}>;
export declare const TaskTransitionRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.String;
    readonly note: Schema.String;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly blockers: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly nextAction: Schema.optionalKey<Schema.String>;
}>;
export declare const TaskChecklistRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.String;
    readonly note: Schema.String;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly list: Schema.Literals<readonly ["stages", "dod"]>;
    readonly action: Schema.Literals<readonly ["add", "revise", "remove", "reorder", "set-status"]>;
    readonly entryId: Schema.optionalKey<Schema.String>;
    readonly text: Schema.optionalKey<Schema.String>;
    readonly required: Schema.optionalKey<Schema.Boolean>;
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["pending", "active", "blocked", "review", "done", "skipped"]>>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly order: Schema.optionalKey<Schema.$Array<Schema.String>>;
}>;
export declare const TaskRelationRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.String;
    readonly note: Schema.String;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly action: Schema.Literals<readonly ["add", "remove"]>;
    readonly kind: Schema.Literals<readonly ["is-blocked-by", "requires-to-finish", "relates"]>;
    readonly targetId: Schema.NonEmptyString;
}>;
export type TaskQueueCreateRequest = typeof TaskQueueCreateRequestSchema.Type;
export type TaskQueueUpdateRequest = typeof TaskQueueUpdateRequestSchema.Type;
export type TaskCreateRequest = typeof TaskCreateRequestSchema.Type;
export type TaskGetRequest = typeof TaskGetRequestSchema.Type;
export type TaskQueryRequest = typeof TaskQueryRequestSchema.Type;
export type TaskTreeRequest = typeof TaskTreeRequestSchema.Type;
export type TaskReadyRequest = typeof TaskReadyRequestSchema.Type;
export type TaskUpdateRequest = typeof TaskUpdateRequestSchema.Type;
export type TaskTransitionRequest = typeof TaskTransitionRequestSchema.Type;
export type TaskChecklistRequest = typeof TaskChecklistRequestSchema.Type;
export type TaskRelationRequest = typeof TaskRelationRequestSchema.Type;
