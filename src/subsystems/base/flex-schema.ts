import { Schema } from "effect";
import { ObjectFieldTimestampSchema } from "../../object-fields/schemas.ts";

const typeName = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(128),
  Schema.makeFilter(
    (value) => value === value.trim() && !["__proto__", "prototype", "constructor"].includes(value),
    {
      message:
        "Use a nonempty card type name without surrounding whitespace or a reserved object key.",
    },
  ),
);

/** Native cards follow their owning record; model registries validate their payloads. */
export const NativeFlexCardSchema = Schema.Struct({
  type: typeName,
  schemaVersion: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
  ),
  card: Schema.Record(Schema.String, Schema.Any).annotate({
    description: "Arbitrary JSON object validated against the named model-scoped card schema.",
  }),
  updatedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
});

export const NativeFlexCardsSchema = Schema.Array(NativeFlexCardSchema)
  .annotate({
    description:
      "Optional versioned JSON cards. Definitions are model-scoped; missing schemaVersion means version 1.",
  })
  .check(
    Schema.isMaxLength(64),
    Schema.makeFilter(
      (value) => {
        try {
          return new TextEncoder().encode(JSON.stringify(value)).byteLength <= 262_144;
        } catch {
          return false;
        }
      },
      { message: "Object cards may contain at most 262144 UTF-8 bytes." },
    ),
  );
