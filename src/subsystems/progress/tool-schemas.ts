import { Schema } from "effect";
import { ListContinuationSchema, ListObservationSchema } from "../../lib/list-contracts.ts";
import {
  DependencyTargetTypeSchema,
  DependencyTypeSchema,
  ProgressCheckpointSchema,
  ProgressVerificationSchema,
  VerificationStateSchema,
  WorkItemRelationsSchema,
  WorkStatusSchema,
} from "./schemas.ts";

const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export const ProgressSummarySchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  outcome: Schema.String,
  acceptance: Schema.Array(Schema.String),
  status: WorkStatusSchema,
  owner: Schema.optionalKey(Schema.String),
  nextAction: Schema.String,
  blockers: Schema.Array(Schema.String),
  verification: ProgressVerificationSchema,
  verificationGaps: Schema.Array(Schema.String),
  acceptanceEstablished: Schema.Literal(false),
  checkpointCount: count,
  recentCheckpoints: Schema.Array(ProgressCheckpointSchema),
  relations: WorkItemRelationsSchema,
  checksum: Schema.String,
  path: Schema.String,
  assurance: Schema.optionalKey(Schema.JsonObject),
  receipt: Schema.optionalKey(
    Schema.Struct({
      requestId: Schema.String,
      payloadHash: Schema.String,
      type: Schema.String,
      id: Schema.String,
      checksum: Schema.NullOr(Schema.String),
      recordedAt: Schema.String,
    }),
  ),
});
export const ProgressResumeOutputSchema = Schema.Struct({
  ...ProgressSummarySchema.fields,
  dependencies: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      targetType: DependencyTargetTypeSchema,
      dependencyType: DependencyTypeSchema,
      lagDays: Schema.Int,
      state: Schema.Literals([
        "ready",
        "waiting",
        "verification-pending",
        "missing",
        "partial",
        "unverified",
      ]),
      status: Schema.optionalKey(WorkStatusSchema),
      verificationState: Schema.optionalKey(VerificationStateSchema),
    }),
  ),
  dependencyReadiness: Schema.Literals(["ready", "not-ready", "unknown"]),
  graphComplete: Schema.Boolean,
  findings: Schema.Array(
    Schema.Struct({
      code: Schema.Literals([
        "CYCLE",
        "MISSING_TARGET",
        "PARTIAL_TARGET",
        "UNVERIFIED_TARGET",
        "GRAPH_LIMIT",
      ]),
      ids: Schema.Array(Schema.String),
      message: Schema.String,
    }),
  ),
});
export const ProgressConvertPreviewInputSchema = Schema.Struct({});
export const ProgressConvertApplyInputSchema = Schema.Struct({
  select: Schema.Array(Schema.String).check(Schema.isMaxLength(500)),
  preimages: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
export const ProgressConvertCandidateSchema = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literal("native-work-item-dependencies"),
  type: Schema.Literal("work_item"),
  recordId: Schema.String,
  path: Schema.String,
  checksum: Schema.String,
  dependencyCount: Schema.Int,
  targetIds: Schema.Array(Schema.String),
});
export const ProgressConvertPreviewOutputSchema = Schema.Struct({
  schema: Schema.Literal("progress-dependency-conversion-plan/v1"),
  candidates: Schema.Array(ProgressConvertCandidateSchema),
  invalid: Schema.Array(
    Schema.Struct({ recordId: Schema.String, path: Schema.String, reason: Schema.String }),
  ),
  preimage: Schema.String,
});
export const ProgressConvertApplyOutputSchema = Schema.Struct({
  schema: Schema.Literal("progress-dependency-conversion-result/v1"),
  results: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      recordId: Schema.String,
      path: Schema.String,
      state: Schema.Literals(["applied", "already-applied", "failed"]),
      reason: Schema.optionalKey(Schema.String),
      guidance: Schema.optionalKey(Schema.String),
    }),
  ),
  remaining: Schema.Array(ProgressConvertCandidateSchema),
  rePreviewRequired: Schema.optionalKey(Schema.Boolean),
});

export const ProgressReviewOutputSchema = Schema.Struct({
  items: Schema.Array(ProgressSummarySchema),
  diagnostics: Schema.Array(Schema.JsonObject),
  source: Schema.Struct({
    offset: count,
    limit: count,
    scanned: count,
    total: Schema.NullOr(count),
    complete: Schema.Boolean,
    observedCount: Schema.optionalKey(count),
    continuation: Schema.NullOr(ListContinuationSchema),
    issues: Schema.Array(Schema.JsonObject),
    observation: Schema.optionalKey(ListObservationSchema),
  }),
  matchedCount: count,
  hasMore: Schema.Boolean,
  nonExhaustiveReasons: Schema.Array(
    Schema.Literals([
      "source-incomplete",
      "later-page",
      "more-source-pages",
      "unverified-records",
      "source-issues",
    ]),
  ),
  matchingTotal: Schema.Null,
  exhaustive: Schema.Boolean,
});
