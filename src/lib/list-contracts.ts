import { Schema } from "effect";

const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export const ListCursorSchema = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160));
export const ListContinuationSchema = Schema.Struct({
  offset: count,
  cursor: Schema.optionalKey(ListCursorSchema),
});
export const ListObservationSchema = Schema.Struct({
  observedAt: Schema.String,
  includeBody: Schema.optionalKey(Schema.Boolean),
  consistency: Schema.Literal("non-transactional-source-observation"),
  reused: Schema.Boolean,
  retention: Schema.Literals(["retained", "not-needed", "item-limit", "byte-limit"]),
  snapshotId: Schema.optionalKey(Schema.String),
  expiresAt: Schema.optionalKey(Schema.String),
});
export const ListPageSchema = Schema.Struct({
  offset: count,
  limit: count,
  hasMore: Schema.Boolean,
});
