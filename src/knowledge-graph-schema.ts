import { Schema } from "effect";
import { idSchema, isValidId } from "./lib/base-schema.ts";

const text = (maximum: number) =>
  Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(maximum),
    Schema.makeFilter((value) => value.trim().length > 0, {
      message: "Supply nonblank text.",
    }),
  );

export const KnowledgeObservationSchema = Schema.String.check(Schema.isMaxLength(4000));

export const KnowledgeTargetSchema = Schema.Struct({
  type: text(100),
  id: idSchema("The canonical target object's portable identifier.").check(
    Schema.makeFilter(isValidId, { message: "Stored target identifiers must be lowercase." }),
  ),
  instance: Schema.optionalKey(text(100)),
});

export const KnowledgeRelationSchema = Schema.Struct({
  target: KnowledgeTargetSchema,
  relationType: text(200).check(
    Schema.makeFilter((value) => !value.startsWith("native:"), {
      message: "The native: prefix is reserved for the source's declared typed relations.",
    }),
  ),
});

export const KnowledgeEntityIdentitySchema = Schema.Struct({
  name: text(200).check(
    Schema.makeFilter((value) => !value.startsWith("dot-local:"), {
      message: "The dot-local: prefix is reserved for canonical source identities.",
    }),
  ),
  entityType: text(100),
  instance: text(100),
});

/** Authored graph context; canonical domain fields and opaque metadata retain their owners. */
export const KnowledgeGraphSchema = Schema.Struct({
  observations: Schema.optionalKey(
    Schema.Array(KnowledgeObservationSchema).check(Schema.isMaxLength(2000)),
  ),
  relations: Schema.optionalKey(
    Schema.Array(KnowledgeRelationSchema).check(Schema.isMaxLength(1000)),
  ),
  entity: Schema.optionalKey(KnowledgeEntityIdentitySchema),
});

export type KnowledgeGraph = typeof KnowledgeGraphSchema.Type;
export type KnowledgeTarget = typeof KnowledgeTargetSchema.Type;
export type KnowledgeRelation = typeof KnowledgeRelationSchema.Type;
