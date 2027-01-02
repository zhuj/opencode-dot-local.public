import { Schema } from "effect";
import { semanticAssertionsSchema } from "./schemas.ts";

// Structural codecs keep native schema/form generation lossless. The shared semantic
// validator supplies cross-field invariants also used by modeled relationships.
const text = (maximum: number) => Schema.String.check(Schema.isMaxLength(maximum));
const nonempty = (maximum: number) => text(maximum).check(Schema.isMinLength(1));
const value = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("reference"), reference: nonempty(4096) }),
  Schema.Struct({
    kind: Schema.Literal("literal"),
    value: Schema.Union([text(4096), Schema.Number, Schema.Boolean]),
    datatype: Schema.optionalKey(nonempty(2048)),
    language: Schema.optionalKey(nonempty(64)),
    unit: Schema.optionalKey(nonempty(64)),
  }),
  Schema.Struct({ kind: Schema.Literal("unknown") }),
  Schema.Struct({ kind: Schema.Literal("none") }),
]).annotate({ identifier: "DotLocalAssertionValueV1" });
const annotation = Schema.Struct({
  origin: Schema.optionalKey(Schema.Literals(["authored", "imported", "inferred"])),
  reviewState: Schema.optionalKey(
    Schema.Literals(["proposed", "accepted", "disputed", "superseded", "retracted"]),
  ),
  qualifiers: Schema.optionalKey(
    Schema.Array(Schema.Struct({ predicate: nonempty(2048), value })).check(Schema.isMaxLength(32)),
  ),
  evidence: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        reference: nonempty(4096),
        locator: Schema.optionalKey(text(1024)),
        checksum: Schema.optionalKey(nonempty(256)),
      }),
    ).check(Schema.isMaxLength(32)),
  ),
  validFrom: Schema.optionalKey(nonempty(64)),
  validUntil: Schema.optionalKey(nonempty(64)),
  recordedAt: Schema.optionalKey(nonempty(64)),
  attributedTo: Schema.optionalKey(nonempty(512)),
  derivedFrom: Schema.optionalKey(Schema.Array(nonempty(4096)).check(Schema.isMaxLength(32))),
  rule: Schema.optionalKey(Schema.Struct({ id: nonempty(2048), version: nonempty(96) })),
  reason: Schema.optionalKey(text(4096)),
}).annotate({ identifier: "DotLocalAssertionAnnotationV1" });
export const SemanticAssertionsSchema = Schema.Array(
  Schema.Struct({
    id: nonempty(96),
    subject: nonempty(4096),
    predicate: nonempty(2048),
    object: value,
    annotation: Schema.optionalKey(annotation),
  }),
)
  .check(
    Schema.isMaxLength(32),
    Schema.makeFilter((values) => semanticAssertionsSchema.safeParse(values).success, {
      message:
        "Assertions require canonical identities, typed values, unique IDs, valid temporal/evidence metadata, and at most 65536 UTF-8 bytes.",
    }),
  )
  .annotate({
    identifier: "DotLocalSemanticAssertionsV1",
    description:
      "Authored subject–predicate–object claims with stable local IDs, qualifiers, provenance and explicit review state. References use canonical dot-local URIs. Retraction retains the assertion and requires a reason.",
  });
