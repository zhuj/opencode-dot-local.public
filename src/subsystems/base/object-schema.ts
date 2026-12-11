import { Schema } from "effect";
import { KnowledgeGraphSchema } from "../../knowledge-graph-schema.ts";
import { BaseObjectSchema as LibraryBaseObjectSchema } from "../../lib/base-schema.ts";
import { ObjectFieldsSchema } from "../../object-fields/schemas.ts";
import { NativeFlexCardsSchema } from "./flex-schema.ts";

/** Shared application fields; the reusable library knows only its generic base object. */
export const BaseObjectSchema = Schema.Struct({
  ...LibraryBaseObjectSchema.fields,
  ...ObjectFieldsSchema.fields,
  knowledgeGraph: Schema.optionalKey(KnowledgeGraphSchema),
  flex: Schema.optionalKey(NativeFlexCardsSchema),
});
