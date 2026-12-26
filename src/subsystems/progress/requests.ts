import { Schema } from "effect";
import { CreationNameSchema } from "../../creation-name.ts";
import { ListCursorSchema } from "../../lib/list-contracts.ts";
import { WorkflowEntryIDSchema, workflowText } from "../workflows/contracts.ts";
import {
  DependencyInputSchema,
  PlanningDateSchema,
  PlanningGatePolicySchema,
  PlanningMilestoneIDSchema,
  PlanningSyncPointIDSchema,
  ProgressVerificationFields,
  progressText,
  ReadinessInputSchema,
  ReadinessInputsSchema,
  WorkAcceptanceSchema,
  WorkBlockersSchema,
  WorkItemIDSchema,
  WorkStatusSchema,
} from "./schemas.ts";

/** Typed dependency inputs; `type` defaults to FS and `lagDays` to 0 at the mutation boundary. */
export const DependencyInputsSchema = Schema.Array(DependencyInputSchema).check(
  Schema.isMaxLength(100),
);

export const ProgressPlanRequestSchema = Schema.Struct({
  requestId: Schema.optionalKey(WorkflowEntryIDSchema),
  name: Schema.optionalKey(CreationNameSchema),
  title: progressText(200),
  outcome: progressText(4000),
  acceptance: Schema.optionalKey(WorkAcceptanceSchema),
  owner: Schema.optionalKey(progressText(200)),
  nextAction: Schema.optionalKey(progressText(4000)),
  parentId: Schema.optionalKey(WorkItemIDSchema),
  dependencies: Schema.optionalKey(DependencyInputsSchema),
});
export const ProgressUpdateRequestSchema = Schema.Struct({
  requestId: Schema.optionalKey(WorkflowEntryIDSchema),
  claimToken: Schema.optionalKey(workflowText(200)),
  id: WorkItemIDSchema,
  expectedChecksum: Schema.NonEmptyString,
  title: Schema.optionalKey(progressText(200)),
  outcome: Schema.optionalKey(progressText(4000)),
  acceptance: Schema.optionalKey(WorkAcceptanceSchema),
  body: Schema.optionalKey(Schema.String),
  status: Schema.optionalKey(WorkStatusSchema),
  nextAction: Schema.optionalKey(progressText(4000)),
  blockers: Schema.optionalKey(WorkBlockersSchema),
  owner: Schema.optionalKey(progressText(200)),
  parentId: Schema.optionalKey(Schema.NullOr(WorkItemIDSchema)),
  dependencies: Schema.optionalKey(DependencyInputsSchema),
  checkpoint: Schema.optionalKey(
    Schema.Struct({
      id: Schema.optionalKey(WorkflowEntryIDSchema),
      note: progressText(2000),
      evidence: Schema.optionalKey(progressText(4000)),
      testResult: Schema.optionalKey(progressText(2000)),
    }),
  ),
  verification: Schema.optionalKey(Schema.Struct(ProgressVerificationFields)),
});
export const ProgressResumeRequestSchema = Schema.Struct({ id: WorkItemIDSchema });
export const ProgressReviewRequestSchema = Schema.Struct({
  status: Schema.optionalKey(WorkStatusSchema),
  owner: Schema.optionalKey(progressText(200)),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  cursor: Schema.optionalKey(ListCursorSchema),
});

export const PlanningNodeTypeSchema = Schema.Literals([
  "planning_scope",
  "planning_phase",
  "planning_milestone",
  "planning_sync_point",
]);
export type PlanningNodeNativeType = typeof PlanningNodeTypeSchema.Type;

/**
 * Retry-safe native planning creation. `name` is the reserved slug the
 * client preview identity is derived from; when omitted the server derives
 * a deterministic id from the requestId fingerprint.
 */
export const PlanningNodeCreateRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  type: PlanningNodeTypeSchema,
  name: Schema.optionalKey(CreationNameSchema),
  title: progressText(200),
  owner: Schema.optionalKey(progressText(200)),
  description: Schema.optionalKey(progressText(4000)),
  body: Schema.optionalKey(Schema.String),
  horizonStart: Schema.optionalKey(PlanningDateSchema),
  horizonFinish: Schema.optionalKey(PlanningDateSchema),
  statusDate: Schema.optionalKey(PlanningDateSchema),
  date: Schema.optionalKey(PlanningDateSchema),
  evidence: Schema.optionalKey(progressText(4000)),
  policy: Schema.optionalKey(PlanningGatePolicySchema),
  quorum: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10000 }))),
  dependencies: Schema.optionalKey(DependencyInputsSchema),
  readinessInputs: Schema.optionalKey(ReadinessInputsSchema),
}).check(
  Schema.makeFilter(
    (request) =>
      request.type === "planning_milestone" ||
      request.type === "planning_sync_point" ||
      request.dependencies === undefined,
    { message: "Only planning_milestone and planning_sync_point records carry dependencies." },
  ),
  Schema.makeFilter(
    (request) => request.type === "planning_sync_point" || request.readinessInputs === undefined,
    { message: "Only planning_sync_point records carry readinessInputs." },
  ),
  Schema.makeFilter(
    (request) =>
      request.horizonStart === undefined ||
      request.horizonFinish === undefined ||
      request.horizonStart <= request.horizonFinish,
    { message: "The planning horizon start must not be after its finish." },
  ),
  Schema.makeFilter((request) => request.policy !== "quorum" || request.quorum !== undefined, {
    message: "A quorum readiness policy requires an explicit quorum.",
  }),
);
export type PlanningNodeCreateRequest = typeof PlanningNodeCreateRequestSchema.Type;

export const PlanningRelationsSourceTypeSchema = Schema.Literals([
  "work_item",
  "planning_milestone",
  "planning_sync_point",
]);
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
export const PlanningRelationsReadinessInputSchema = Schema.Struct({
  ...ReadinessInputSchema.fields,
  expectedTargetChecksum: Schema.optionalKey(Schema.NonEmptyString),
}).check(
  Schema.makeFilter(
    (input) =>
      Schema.is(input.targetType === "work_item" ? WorkItemIDSchema : PlanningMilestoneIDSchema)(
        input.targetId,
      ) &&
      (input.decision === "pending" || input.evidence !== undefined),
    {
      message:
        "A readiness input targetId must match its targetType, and accepted or rejected decisions require evidence.",
    },
  ),
);
export const PlanningRelationsReadinessInputsSchema = Schema.Array(
  PlanningRelationsReadinessInputSchema,
).check(
  Schema.isMaxLength(50),
  Schema.makeFilter(
    (inputs) =>
      new Set(inputs.map((input) => `${input.targetType}:${input.targetId.toLowerCase()}`)).size ===
      inputs.length,
    {
      message:
        "Readiness inputs must be unique per (targetType, targetId); a target cannot be counted twice.",
    },
  ),
);

export const PlanningRelationsUpdateRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  sourceType: PlanningRelationsSourceTypeSchema,
  sourceId: Schema.Union([WorkItemIDSchema, PlanningMilestoneIDSchema, PlanningSyncPointIDSchema]),
  expectedChecksum: Schema.NonEmptyString,
  dependencies: Schema.optionalKey(DependencyInputsSchema),
  readinessInputs: Schema.optionalKey(PlanningRelationsReadinessInputsSchema),
}).check(
  Schema.makeFilter(
    (request) => request.dependencies !== undefined || request.readinessInputs !== undefined,
    { message: "Supply dependencies and/or readinessInputs to replace." },
  ),
  Schema.makeFilter(
    (request) =>
      request.sourceType === "planning_sync_point" || request.readinessInputs === undefined,
    { message: "Only planning_sync_point records carry readinessInputs." },
  ),
);
export type PlanningRelationsUpdateRequest = typeof PlanningRelationsUpdateRequestSchema.Type;

export type ProgressPlanRequest = typeof ProgressPlanRequestSchema.Type;
export type ProgressUpdateRequest = typeof ProgressUpdateRequestSchema.Type;
export type ProgressResumeRequest = typeof ProgressResumeRequestSchema.Type;
export type ProgressReviewRequest = typeof ProgressReviewRequestSchema.Type;
