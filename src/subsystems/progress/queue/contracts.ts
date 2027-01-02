import { createHash } from "node:crypto";
import { Schema } from "effect";
import { idSchema } from "../../../base-schema.ts";
import { ObjectFieldTimestampSchema } from "../../../object-fields/schemas.ts";
import {
  ContentChecksumSchema,
  uniqueEntryIds,
  WorkflowEntryIDSchema,
  workflowText,
} from "../../workflows/contracts.ts";

export const TaskKindSchema = Schema.Literals([
  "task",
  "epic",
  "feature",
  "story",
  "bug",
  "issue",
  "improvement",
  "chore",
  "spike",
]);
export const TaskStageStatusSchema = Schema.Literals([
  "pending",
  "active",
  "blocked",
  "review",
  "done",
  "skipped",
]);
export const TaskRelationKindSchema = Schema.Literals([
  "is-blocked-by",
  "requires-to-finish",
  "relates",
]);

/** Evidence remains attached to the exact stage contract, including whether it is required. */
export function stageRevision(text: string, required: boolean): string {
  return createHash("sha256")
    .update(JSON.stringify([text, required]), "utf8")
    .digest("hex");
}

export const TaskStageSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  text: workflowText(2000),
  revision: ContentChecksumSchema,
  status: TaskStageStatusSchema,
  required: Schema.Boolean,
  note: Schema.optionalKey(workflowText(2000)),
  evidence: Schema.optionalKey(workflowText(4000)),
}).check(
  Schema.makeFilter((stage) => stage.revision === stageRevision(stage.text, stage.required), {
    message: "A stage revision must hash its exact text and required flag.",
  }),
  Schema.makeFilter((stage) => stage.status !== "done" || stage.evidence !== undefined, {
    message: "A done stage requires explicit evidence for the current revision.",
  }),
  Schema.makeFilter(
    (stage) => !["blocked", "skipped"].includes(stage.status) || stage.note !== undefined,
    { message: "Blocked or skipped stages require an explanatory note." },
  ),
);

const TaskReferenceSchema = idSchema("Canonical task identifier within work_item.");
const TaskReferencesSchema = Schema.Array(TaskReferenceSchema).check(
  Schema.isMaxLength(100),
  Schema.makeFilter((ids) => new Set(ids).size === ids.length, {
    message: "Task references must be unique.",
  }),
);

/** Optional work-item extension: no second task source or second acceptance ledger. */
export const TaskContractSchema = Schema.Struct({
  version: Schema.Literal(1),
  queueId: idSchema("Owning task queue identifier."),
  kind: TaskKindSchema,
  deadline: Schema.NullOr(ObjectFieldTimestampSchema),
  scheduledAt: Schema.NullOr(ObjectFieldTimestampSchema),
  startedAt: Schema.NullOr(ObjectFieldTimestampSchema),
  completedAt: Schema.NullOr(ObjectFieldTimestampSchema),
  stages: Schema.Array(TaskStageSchema).check(
    Schema.isMaxLength(100),
    Schema.makeFilter(uniqueEntryIds, { message: "Stage identifiers must be unique." }),
  ),
  requiresToFinish: TaskReferencesSchema,
  relatesTo: TaskReferencesSchema,
});
export const TaskFieldsSchema = TaskContractSchema;

export type TaskKind = typeof TaskKindSchema.Type;
export type TaskStageStatus = typeof TaskStageStatusSchema.Type;
export type TaskStage = typeof TaskStageSchema.Type;
export type TaskRelationKind = typeof TaskRelationKindSchema.Type;
export type TaskContract = typeof TaskContractSchema.Type;
