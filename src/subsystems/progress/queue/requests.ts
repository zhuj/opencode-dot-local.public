import { Schema } from "effect";
import { CreationNameSchema } from "../../../creation-name.ts";
import { ObjectFieldTimestampSchema } from "../../../object-fields/schemas.ts";
import { ProjectIDSchema } from "../../structree/schemas/project.ts";
import {
  AcceptanceItemInputSchema,
  ContentChecksumSchema,
  uniqueEntryIds,
  WorkflowEntryIDSchema,
  workflowText,
} from "../../workflows/contracts.ts";
import {
  TaskQueueIDSchema,
  WorkBlockersSchema,
  WorkItemIDSchema,
  WorkStatusSchema,
} from "../schemas.ts";
import { TaskKindSchema, TaskRelationKindSchema, TaskStageStatusSchema } from "./contracts.ts";
import { TASK_SCAN_MAX } from "./inventory.ts";

const boundedInteger = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const taskReferences = Schema.Array(WorkItemIDSchema).check(
  Schema.isMaxLength(100),
  Schema.makeFilter((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
    message: "Task references must be unique after canonicalizing their identifiers.",
  }),
);
const StageInputSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  text: workflowText(2000),
  required: Schema.optionalKey(Schema.Boolean),
});
const MutationFields = {
  requestId: WorkflowEntryIDSchema,
  id: WorkItemIDSchema,
  expectedChecksum: ContentChecksumSchema,
  note: workflowText(2000),
  claimToken: Schema.optionalKey(workflowText(200)),
};

export const TaskQueueCreateRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  projectId: ProjectIDSchema,
  name: Schema.optionalKey(CreationNameSchema),
  title: workflowText(200),
  description: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(4000))),
});
export const TaskQueueUpdateRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  id: TaskQueueIDSchema,
  expectedChecksum: ContentChecksumSchema,
  note: workflowText(2000),
  title: Schema.optionalKey(workflowText(200)),
  description: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(4000))),
  status: Schema.optionalKey(Schema.Literals(["active", "archived"])),
});
export const TaskCreateRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  queueId: TaskQueueIDSchema,
  name: Schema.optionalKey(CreationNameSchema),
  title: workflowText(200),
  description: workflowText(4000),
  kind: Schema.optionalKey(TaskKindSchema),
  parentId: Schema.optionalKey(WorkItemIDSchema),
  owner: Schema.optionalKey(workflowText(200)),
  nextAction: Schema.optionalKey(workflowText(4000)),
  body: Schema.optionalKey(Schema.String),
  deadline: Schema.optionalKey(Schema.NullOr(ObjectFieldTimestampSchema)),
  scheduledAt: Schema.optionalKey(Schema.NullOr(ObjectFieldTimestampSchema)),
  stages: Schema.optionalKey(
    Schema.Array(StageInputSchema).check(
      Schema.isMaxLength(100),
      Schema.makeFilter(uniqueEntryIds, { message: "Stage identifiers must be unique." }),
    ),
  ),
  dod: Schema.optionalKey(
    Schema.Array(AcceptanceItemInputSchema).check(
      Schema.isMaxLength(50),
      Schema.makeFilter(uniqueEntryIds, { message: "DoD criterion identifiers must be unique." }),
    ),
  ),
  dependencies: Schema.optionalKey(taskReferences),
  requiresToFinish: Schema.optionalKey(taskReferences),
  relatesTo: Schema.optionalKey(taskReferences),
});
export const TaskGetRequestSchema = Schema.Struct({
  id: WorkItemIDSchema,
  includeBody: Schema.optionalKey(Schema.Boolean),
});
export const TaskQueryRequestSchema = Schema.Struct({
  queueId: Schema.optionalKey(TaskQueueIDSchema),
  projectId: Schema.optionalKey(ProjectIDSchema),
  parentId: Schema.optionalKey(Schema.NullOr(WorkItemIDSchema)),
  status: Schema.optionalKey(WorkStatusSchema),
  kind: Schema.optionalKey(TaskKindSchema),
  owner: Schema.optionalKey(workflowText(200)),
  overdue: Schema.optionalKey(Schema.Boolean),
  limit: Schema.optionalKey(boundedInteger(1, 200)),
  offset: Schema.optionalKey(boundedInteger(0, TASK_SCAN_MAX)),
  maxScan: Schema.optionalKey(boundedInteger(1, TASK_SCAN_MAX)),
});
export const TaskTreeRequestSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIDSchema),
  queueId: Schema.optionalKey(TaskQueueIDSchema),
  id: Schema.optionalKey(WorkItemIDSchema),
  depth: Schema.optionalKey(boundedInteger(0, 20)),
  limit: Schema.optionalKey(boundedInteger(1, 2000)),
  maxScan: Schema.optionalKey(boundedInteger(1, TASK_SCAN_MAX)),
});
export const TaskReadyRequestSchema = Schema.Struct({
  id: WorkItemIDSchema,
  maxScan: Schema.optionalKey(boundedInteger(1, TASK_SCAN_MAX)),
});
export const TaskUpdateRequestSchema = Schema.Struct({
  ...MutationFields,
  title: Schema.optionalKey(workflowText(200)),
  description: Schema.optionalKey(workflowText(4000)),
  body: Schema.optionalKey(Schema.String),
  kind: Schema.optionalKey(TaskKindSchema),
  deadline: Schema.optionalKey(Schema.NullOr(ObjectFieldTimestampSchema)),
  scheduledAt: Schema.optionalKey(Schema.NullOr(ObjectFieldTimestampSchema)),
  owner: Schema.optionalKey(Schema.NullOr(workflowText(200))),
  parentId: Schema.optionalKey(Schema.NullOr(WorkItemIDSchema)),
  nextAction: Schema.optionalKey(workflowText(4000)),
});
export const TaskTransitionRequestSchema = Schema.Struct({
  ...MutationFields,
  status: WorkStatusSchema,
  blockers: Schema.optionalKey(WorkBlockersSchema),
  nextAction: Schema.optionalKey(workflowText(4000)),
});
export const TaskChecklistRequestSchema = Schema.Struct({
  ...MutationFields,
  list: Schema.Literals(["stages", "dod"]),
  action: Schema.Literals(["add", "revise", "remove", "reorder", "set-status"]),
  entryId: Schema.optionalKey(WorkflowEntryIDSchema),
  text: Schema.optionalKey(workflowText(2000)),
  required: Schema.optionalKey(Schema.Boolean),
  status: Schema.optionalKey(TaskStageStatusSchema),
  evidence: Schema.optionalKey(workflowText(4000)),
  order: Schema.optionalKey(
    Schema.Array(WorkflowEntryIDSchema).check(
      Schema.isMaxLength(100),
      Schema.makeFilter((ids) => new Set(ids).size === ids.length, {
        message: "An order must contain each entry identifier exactly once.",
      }),
    ),
  ),
});
export const TaskRelationRequestSchema = Schema.Struct({
  ...MutationFields,
  action: Schema.Literals(["add", "remove"]),
  kind: TaskRelationKindSchema,
  targetId: WorkItemIDSchema,
});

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
