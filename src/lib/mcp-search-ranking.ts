import { Schema } from "effect";

export const RerankInput = Schema.optionalKey(Schema.Boolean).annotate({
  description:
    "Opt in to local cross-encoder scoring of a bounded eligible candidate pool before the final limit. Requires an operator-configured model; unavailable in strict read-only.",
});
export const RerankScoreOutput = Schema.optionalKey(Schema.Finite);
export const RerankingOutput = Schema.optionalKey(
  Schema.Struct({
    applied: Schema.Boolean,
    candidates: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
);
