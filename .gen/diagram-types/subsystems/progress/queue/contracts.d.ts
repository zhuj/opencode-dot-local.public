import { Schema } from "effect";
export declare const TaskKindSchema: Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>;
export declare const TaskStageStatusSchema: Schema.Literals<readonly ["pending", "active", "blocked", "review", "done", "skipped"]>;
export declare const TaskRelationKindSchema: Schema.Literals<readonly ["is-blocked-by", "requires-to-finish", "relates"]>;
/** Evidence remains attached to the exact stage contract, including whether it is required. */
export declare function stageRevision(text: string, required: boolean): string;
export declare const TaskStageSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly text: Schema.String;
    readonly revision: Schema.String;
    readonly status: Schema.Literals<readonly ["pending", "active", "blocked", "review", "done", "skipped"]>;
    readonly required: Schema.Boolean;
    readonly note: Schema.optionalKey<Schema.String>;
    readonly evidence: Schema.optionalKey<Schema.String>;
}>;
/** Optional work-item extension: no second task source or second acceptance ledger. */
export declare const TaskContractSchema: Schema.Struct<{
    readonly version: Schema.Literal<1>;
    readonly queueId: Schema.NonEmptyString;
    readonly kind: Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>;
    readonly deadline: Schema.NullOr<Schema.String>;
    readonly scheduledAt: Schema.NullOr<Schema.String>;
    readonly startedAt: Schema.NullOr<Schema.String>;
    readonly completedAt: Schema.NullOr<Schema.String>;
    readonly stages: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
        readonly status: Schema.Literals<readonly ["pending", "active", "blocked", "review", "done", "skipped"]>;
        readonly required: Schema.Boolean;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
    }>>;
    readonly requiresToFinish: Schema.$Array<Schema.NonEmptyString>;
    readonly relatesTo: Schema.$Array<Schema.NonEmptyString>;
}>;
export declare const TaskFieldsSchema: Schema.Struct<{
    readonly version: Schema.Literal<1>;
    readonly queueId: Schema.NonEmptyString;
    readonly kind: Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>;
    readonly deadline: Schema.NullOr<Schema.String>;
    readonly scheduledAt: Schema.NullOr<Schema.String>;
    readonly startedAt: Schema.NullOr<Schema.String>;
    readonly completedAt: Schema.NullOr<Schema.String>;
    readonly stages: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
        readonly status: Schema.Literals<readonly ["pending", "active", "blocked", "review", "done", "skipped"]>;
        readonly required: Schema.Boolean;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
    }>>;
    readonly requiresToFinish: Schema.$Array<Schema.NonEmptyString>;
    readonly relatesTo: Schema.$Array<Schema.NonEmptyString>;
}>;
export type TaskKind = typeof TaskKindSchema.Type;
export type TaskStageStatus = typeof TaskStageStatusSchema.Type;
export type TaskStage = typeof TaskStageSchema.Type;
export type TaskRelationKind = typeof TaskRelationKindSchema.Type;
export type TaskContract = typeof TaskContractSchema.Type;
