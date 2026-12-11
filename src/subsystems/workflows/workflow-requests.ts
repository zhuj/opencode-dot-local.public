import { Schema } from "effect";
import { MemoryDateSchema } from "../memory/schemas/base.ts";
import {
  ContentChecksumSchema,
  NativeIntentTargetSchema,
  WorkflowEntryIDSchema,
  WorkflowIDSchema,
  workflowText,
} from "./contracts.ts";
import {
  DiscoveryEntryInputSchema,
  PlanContractSchema,
  WorkflowObjectReferenceSchema,
  WorkflowTargetChangeSchema,
} from "./workflow-record-schemas.ts";

export const OwnerReadFields = { ownerId: WorkflowIDSchema };
export const OwnerMutationFields = {
  ...OwnerReadFields,
  requestId: WorkflowEntryIDSchema,
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  claimToken: Schema.optionalKey(workflowText(200)),
};
export const TargetClaimsSchema = Schema.Array(
  Schema.Struct({
    ...WorkflowObjectReferenceSchema.fields,
    claimToken: workflowText(200),
  }),
).check(Schema.isMaxLength(100));

export const DISCOVERY_CAPTURE_MAX_ENTRIES = 50;
export const DISCOVERY_CAPTURE_MAX_BYTES = 128 * 1024;
export const DiscoveryCaptureRequestSchema = Schema.Union([
  Schema.Struct({ ...OwnerMutationFields, entry: DiscoveryEntryInputSchema }),
  Schema.Struct({
    ...OwnerMutationFields,
    entries: Schema.Array(DiscoveryEntryInputSchema).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(DISCOVERY_CAPTURE_MAX_ENTRIES),
    ),
  }),
]);
export const DiscoveryReadRequestSchema = Schema.Struct({
  ...OwnerReadFields,
  includeHistory: Schema.optionalKey(Schema.Boolean),
});
export const PromotionPreviewRequestSchema = Schema.Struct({
  ...OwnerReadFields,
  id: WorkflowEntryIDSchema,
  discoveryRevisionIds: Schema.Array(WorkflowEntryIDSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
  ),
  rationale: workflowText(4000),
  target: WorkflowTargetChangeSchema,
});
export const PromotionProposeRequestSchema = Schema.Struct({
  ...PromotionPreviewRequestSchema.fields,
  ...OwnerMutationFields,
});
export const PromotionApplyRequestSchema = Schema.Struct({
  ...OwnerMutationFields,
  id: WorkflowEntryIDSchema,
});
export const PromotionRejectRequestSchema = Schema.Struct({
  ...OwnerMutationFields,
  id: WorkflowEntryIDSchema,
  reason: workflowText(4000),
});

export const PlanPreviewRequestSchema = Schema.Struct({
  ...OwnerReadFields,
  plan: PlanContractSchema,
});
export const PlanPublishRequestSchema = Schema.Struct({
  ...PlanPreviewRequestSchema.fields,
  ...OwnerMutationFields,
  targetClaims: Schema.optionalKey(TargetClaimsSchema),
});
export const PlanResumeRequestSchema = Schema.Struct({
  ...OwnerMutationFields,
  id: WorkflowEntryIDSchema,
  targetClaims: Schema.optionalKey(TargetClaimsSchema),
});
export const CandidateContradictionSchema = Schema.Struct({
  description: workflowText(4000),
  repairOwner: WorkflowObjectReferenceSchema,
  field: Schema.optionalKey(workflowText(200)),
});
export const PlanAuditRequestSchema = Schema.Struct({
  ...OwnerReadFields,
  id: Schema.optionalKey(WorkflowEntryIDSchema),
  requiredCriteria: Schema.optionalKey(
    Schema.Array(NativeIntentTargetSchema).check(Schema.isMaxLength(200)),
  ),
  maxScan: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
  candidateContradictions: Schema.optionalKey(
    Schema.Array(CandidateContradictionSchema).check(Schema.isMaxLength(100)),
  ),
});

export const ChangePreviewRequestSchema = Schema.Struct({
  ...OwnerReadFields,
  id: WorkflowEntryIDSchema,
  rationale: workflowText(4000),
  changes: Schema.Array(WorkflowTargetChangeSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
  ),
  depth: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }))),
  maxScan: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
});
export const ChangeProposeRequestSchema = Schema.Struct({
  ...ChangePreviewRequestSchema.fields,
  ...OwnerMutationFields,
});
export const ChangeApplyRequestSchema = Schema.Struct({
  ...OwnerMutationFields,
  id: WorkflowEntryIDSchema,
  targetClaims: Schema.optionalKey(TargetClaimsSchema),
});
export const ChangeRejectRequestSchema = Schema.Struct({
  ...OwnerMutationFields,
  id: WorkflowEntryIDSchema,
  reason: workflowText(4000),
});
export const ChangeReviewQueueRequestSchema = Schema.Struct({
  ...OwnerReadFields,
  id: WorkflowEntryIDSchema,
  asOf: Schema.optionalKey(MemoryDateSchema),
  maxScan: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
});
export const ChangeReviewRecordRequestSchema = Schema.Struct({
  ...OwnerMutationFields,
  id: WorkflowEntryIDSchema,
  asOf: Schema.optionalKey(MemoryDateSchema),
  maxScan: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
  review: Schema.Struct({
    id: WorkflowEntryIDSchema,
    candidateId: WorkflowEntryIDSchema,
    target: WorkflowObjectReferenceSchema,
    sourceChecksum: Schema.optionalKey(ContentChecksumSchema),
    outcome: Schema.Literals(["confirmed", "revise", "dismissed", "deferred"]),
    note: workflowText(4000),
  }),
});

export type DiscoveryCaptureRequest = typeof DiscoveryCaptureRequestSchema.Type;
export type PromotionPreviewRequest = typeof PromotionPreviewRequestSchema.Type;
export type PromotionProposeRequest = typeof PromotionProposeRequestSchema.Type;
export type PromotionApplyRequest = typeof PromotionApplyRequestSchema.Type;
export type PlanPreviewRequest = typeof PlanPreviewRequestSchema.Type;
export type PlanPublishRequest = typeof PlanPublishRequestSchema.Type;
export type PlanResumeRequest = typeof PlanResumeRequestSchema.Type;
export type PlanAuditRequest = typeof PlanAuditRequestSchema.Type;
export type ChangePreviewRequest = typeof ChangePreviewRequestSchema.Type;
export type ChangeProposeRequest = typeof ChangeProposeRequestSchema.Type;
export type ChangeApplyRequest = typeof ChangeApplyRequestSchema.Type;
export type TargetClaim = (typeof TargetClaimsSchema.Type)[number];
