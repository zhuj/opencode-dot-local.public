import { Schema } from "effect";
import { ObjectFieldTimestampSchema } from "../../object-fields/schemas.ts";
import {
  AcceptanceItemInputSchema,
  ContentChecksumSchema,
  NativeIntentTargetSchema,
  uniqueEntryIds,
  WorkflowEntryIDSchema,
  WorkflowIDSchema,
  WorkIntentReferencesSchema,
  workflowText,
} from "./contracts.ts";

export const WorkflowObjectTypeSchema = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9_]{0,47}$/u),
);
export const WorkflowObjectReferenceSchema = Schema.Struct({
  type: WorkflowObjectTypeSchema,
  id: WorkflowIDSchema,
});
export const WorkflowSourceRevisionSchema = Schema.Struct({
  ...WorkflowObjectReferenceSchema.fields,
  checksum: ContentChecksumSchema,
  path: workflowText(2000),
});
export const WorkflowReceiptSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  payloadHash: ContentChecksumSchema,
  type: WorkflowObjectTypeSchema,
  id: WorkflowIDSchema,
  checksum: Schema.NullOr(ContentChecksumSchema),
  recordedAt: ObjectFieldTimestampSchema,
});

export const DiscoveryProvenanceSchema = Schema.Struct({
  kind: Schema.Literals(["user", "document", "tool", "agent"]),
  reference: workflowText(2000),
  checksum: Schema.optionalKey(ContentChecksumSchema),
  locator: Schema.optionalKey(workflowText(1000)),
});
export const DiscoveryEntryInputSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  revisionId: WorkflowEntryIDSchema,
  kind: Schema.Literals(["question", "answer", "assumption", "option", "issue", "conclusion"]),
  epistemic: Schema.Literals([
    "user-requirement",
    "observation",
    "hypothesis",
    "agent-proposal",
    "accepted-decision",
  ]),
  text: workflowText(12000),
  sources: Schema.Array(DiscoveryProvenanceSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(30),
  ),
  questionId: Schema.optionalKey(WorkflowEntryIDSchema),
  supersedes: Schema.optionalKey(WorkflowEntryIDSchema),
  contradicts: Schema.Array(WorkflowEntryIDSchema).check(Schema.isMaxLength(30)),
  resolution: Schema.Literals(["unresolved", "answered", "resolved"]),
});
export const DiscoveryEntrySchema = Schema.Struct({
  ...DiscoveryEntryInputSchema.fields,
  recordedAt: ObjectFieldTimestampSchema,
});

/** Target snapshots are decoded against the registered schema before capture and again at apply. */
export const WorkflowTargetChangeSchema = Schema.Struct({
  ...WorkflowObjectReferenceSchema.fields,
  mode: Schema.Literals(["create", "revise"]),
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  object: Schema.JsonObject,
  body: Schema.String.check(Schema.isMaxLength(200000)),
});
export const WorkflowReviewOutcomeSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  candidateId: WorkflowEntryIDSchema,
  target: WorkflowObjectReferenceSchema,
  sourceChecksum: Schema.optionalKey(ContentChecksumSchema),
  outcome: Schema.Literals(["confirmed", "revise", "dismissed", "deferred"]),
  note: workflowText(4000),
  recordedAt: ObjectFieldTimestampSchema,
});
export const PromotionSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  rationale: workflowText(4000),
  discoveryRevisionIds: Schema.Array(WorkflowEntryIDSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
  ),
  discoveryRevisions: Schema.Array(
    Schema.Struct({
      revisionId: WorkflowEntryIDSchema,
      checksum: ContentChecksumSchema,
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
  source: WorkflowSourceRevisionSchema,
  target: WorkflowTargetChangeSchema,
  createdAt: ObjectFieldTimestampSchema,
  status: Schema.Literals(["proposed", "applying", "partial", "applied", "rejected"]),
  receipt: Schema.optionalKey(WorkflowReceiptSchema),
  rejection: Schema.optionalKey(workflowText(4000)),
});

export const PlanTaskSchema = Schema.Struct({
  correlationId: WorkflowEntryIDSchema,
  id: WorkflowIDSchema,
  title: workflowText(200),
  outcome: workflowText(4000),
  outcomeKey: Schema.optionalKey(WorkflowEntryIDSchema),
  acceptance: Schema.Array(workflowText(2000)).check(Schema.isMinLength(1), Schema.isMaxLength(50)),
  acceptanceItems: Schema.optionalKey(
    Schema.Array(AcceptanceItemInputSchema).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(50),
      Schema.makeFilter(uniqueEntryIds, { message: "Acceptance item ids must be unique." }),
    ),
  ),
  verification: Schema.Array(workflowText(4000)).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(50),
  ),
  body: Schema.String.check(Schema.isMaxLength(100000)),
  owner: Schema.optionalKey(workflowText(200)),
  dependencies: Schema.Array(WorkflowEntryIDSchema).check(Schema.isMaxLength(100)),
  externalDependencies: Schema.Array(WorkflowIDSchema).check(Schema.isMaxLength(100)),
  intentRefs: Schema.optionalKey(WorkIntentReferencesSchema),
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  revisionNote: Schema.optionalKey(workflowText(2000)),
});
export const PlanContractSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  title: workflowText(200),
  baseline: workflowText(4000),
  tasks: Schema.Array(PlanTaskSchema).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
  requiredCriteria: Schema.Array(NativeIntentTargetSchema).check(Schema.isMaxLength(200)),
});
export const PublicationReceiptSchema = Schema.Struct({
  stepId: WorkflowEntryIDSchema,
  receipt: WorkflowReceiptSchema,
});
export const PublicationSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  fingerprint: ContentChecksumSchema,
  createdAt: ObjectFieldTimestampSchema,
  plan: PlanContractSchema,
  order: Schema.Array(WorkflowEntryIDSchema).check(Schema.isMaxLength(100)),
  state: Schema.Literals(["publishing", "partial", "published"]),
  receipts: Schema.Array(PublicationReceiptSchema).check(Schema.isMaxLength(100)),
});

export const WorkflowFindingSchema = Schema.Struct({
  code: workflowText(100),
  message: workflowText(4000),
  repairOwner: WorkflowObjectReferenceSchema,
  field: Schema.optionalKey(workflowText(200)),
  category: Schema.Literals(["structural", "candidate-semantic"]),
  severity: Schema.Literals(["error", "warning", "info"]),
});
export const ImpactCandidateSchema = Schema.Struct({
  ...WorkflowSourceRevisionSchema.fields,
  reasons: Schema.Array(workflowText(4000)).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
});
export const ChangeImpactSchema = Schema.Struct({
  observedAt: ObjectFieldTimestampSchema,
  roots: Schema.Array(WorkflowSourceRevisionSchema).check(Schema.isMaxLength(100)),
  affected: Schema.Array(ImpactCandidateSchema).check(Schema.isMaxLength(500)),
  findings: Schema.Array(WorkflowFindingSchema).check(Schema.isMaxLength(500)),
  depth: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 })),
  maxScan: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  complete: Schema.Boolean,
  truncated: Schema.Boolean,
  exhaustive: Schema.Literal(false),
  snapshot: Schema.Literal(false),
});
export const ChangeProposalSchema = Schema.Struct({
  id: WorkflowEntryIDSchema,
  rationale: workflowText(4000),
  createdAt: ObjectFieldTimestampSchema,
  changes: Schema.Array(WorkflowTargetChangeSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
  ),
  impact: ChangeImpactSchema,
  status: Schema.Literals(["proposed", "rejected", "applying", "partial", "applied"]),
  receipts: Schema.Array(WorkflowReceiptSchema).check(Schema.isMaxLength(100)),
  reviews: Schema.Array(WorkflowReviewOutcomeSchema),
  rejection: Schema.optionalKey(workflowText(4000)),
});

export const WorkflowRecordFields = {
  outcomeKey: Schema.optionalKey(WorkflowEntryIDSchema),
  discoveryEntries: Schema.optionalKey(Schema.Array(DiscoveryEntrySchema)),
  promotions: Schema.optionalKey(
    Schema.Array(PromotionSchema).check(
      Schema.makeFilter(uniqueEntryIds, { message: "Promotion ids must be unique." }),
    ),
  ),
  publications: Schema.optionalKey(
    Schema.Array(PublicationSchema).check(
      Schema.makeFilter(uniqueEntryIds, { message: "Publication ids must be unique." }),
    ),
  ),
  changeProposals: Schema.optionalKey(
    Schema.Array(ChangeProposalSchema).check(
      Schema.makeFilter(uniqueEntryIds, { message: "Change proposal ids must be unique." }),
    ),
  ),
};

export type DiscoveryEntryInput = typeof DiscoveryEntryInputSchema.Type;
export type DiscoveryEntry = typeof DiscoveryEntrySchema.Type;
export type WorkflowTargetChange = typeof WorkflowTargetChangeSchema.Type;
export type WorkflowSourceRevision = typeof WorkflowSourceRevisionSchema.Type;
export type WorkflowReceipt = typeof WorkflowReceiptSchema.Type;
export type Promotion = typeof PromotionSchema.Type;
export type PlanTask = typeof PlanTaskSchema.Type;
export type PlanContract = typeof PlanContractSchema.Type;
export type Publication = typeof PublicationSchema.Type;
export type WorkflowFinding = typeof WorkflowFindingSchema.Type;
export type ChangeImpact = typeof ChangeImpactSchema.Type;
export type ChangeProposal = typeof ChangeProposalSchema.Type;
export type ImpactCandidate = typeof ImpactCandidateSchema.Type;
