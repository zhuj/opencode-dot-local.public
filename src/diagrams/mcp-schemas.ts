import { Schema } from "effect";
import type { ModelSnapshot } from "./contracts.js";
import { ALL_VIEW_ID } from "./projections.js";

export const identifier = Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/));
export const viewId = Schema.Union([Schema.Literal(ALL_VIEW_ID), identifier]);
export const typeId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256));
export const text = Schema.String.check(Schema.isMaxLength(200));
export const model = { modelId: identifier };
export const empty = Schema.Record(Schema.String, Schema.Never);
export const checksum = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const nonnegative = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export const revision = {
  ...model,
  revision: nonnegative,
  checksum,
};
export const expectedRevision = {
  expectedRevision: nonnegative
    .check(Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER))
    .annotate({
      description: "Revision from the original model snapshot.",
    }),
  expectedChecksum: checksum.annotate({
    description: "SHA-256 checksum from that same original snapshot.",
  }),
};
const pageLimit = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 }));
const pageOffset = (maximum: number) => Schema.Int.check(Schema.isBetween({ minimum: 0, maximum }));
export const paging = (maximum = 1_000_000) => ({
  offset: Schema.optionalKey(pageOffset(maximum)).annotate({
    description: "Zero-based offset; defaults to 0.",
  }),
  limit: Schema.optionalKey(pageLimit).annotate({
    description: "Maximum results; defaults to 50.",
  }),
});
export const pagination = {
  offset: nonnegative,
  limit: pageLimit,
  total: nonnegative,
  nextOffset: Schema.NullOr(nonnegative),
};
export const record = Schema.Record(Schema.String, Schema.Unknown);
export const records = Schema.Array(record);
export const diagnostics = Schema.Array(
  Schema.Struct({
    code: Schema.String,
    message: Schema.String,
    severity: Schema.Literals(["error", "warning", "info"]),
    elementIds: Schema.Array(Schema.String),
  }),
);
export const snapshot = Schema.Struct({
  document: record,
  checksum,
  projectionEpoch: Schema.optionalKey(Schema.String),
  projectionGeneration: Schema.optionalKey(
    nonnegative.check(Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER)),
  ),
  persistence: Schema.optionalKey(
    Schema.Struct({
      source: Schema.Literal("committed"),
      index: Schema.Literals(["fresh", "pending"]),
      error: Schema.optionalKey(Schema.String),
    }),
  ),
});

export function revisionOf({ document, checksum }: ModelSnapshot) {
  return { modelId: document.id, revision: document.revision, checksum };
}

export function pageInfo(total: number, offset: number, limit: number) {
  return { offset, limit, total, nextOffset: offset + limit < total ? offset + limit : null };
}
