import { format, type Schema, Validator } from "@cfworker/json-schema";
import { z } from "zod";
import type {
  Diagnostic,
  Entity,
  FlexCard,
  FlexCardType,
  JsonValue,
  ModelDocument,
  ObjectMetadata,
  Profile,
} from "./contracts.js";
import { draft7MetaSchema } from "./flex-card-metaschema.js";
import { cloneJsonValue } from "./json-values.js";
import { objectMetadataSchema } from "./object-attributes.js";
import { identifierSchema } from "./profiles.js";

export const FLEX_CARD_SCHEMA_DRAFT = "http://json-schema.org/draft-07/schema#";
export const MAX_FLEX_CARD_TYPES = 128;
export const MAX_FLEX_CARDS = 64;
export const MAX_FLEX_SCHEMA_BYTES = 65_536;
export const MAX_FLEX_BYTES = 262_144;
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
const forbiddenNames = new Set(["__proto__", "prototype", "constructor"]);
export const flexCardTypeNameSchema = z
  .string()
  .min(1)
  .max(128)
  .refine(
    (value) => value === value.trim() && !forbiddenNames.has(value),
    "Use a nonempty card type name without surrounding whitespace or a reserved object key",
  );

/** Keep the interpreter's private annotations and reference base out of authored data. */
function validationCopy(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(validationCopy);
  if (value && typeof value === "object") {
    const result: Record<string, JsonValue> = Object.create(null);
    for (const [key, item] of Object.entries(value)) result[key] = validationCopy(item);
    return result;
  }
  return value;
}
const schemaMeta = new Validator(
  validationCopy(draft7MetaSchema as unknown as JsonValue) as never,
  "7",
);
const keywords = new Set(Object.keys(draft7MetaSchema.properties));
const schemaMapKeys = new Set(["properties", "patternProperties", "definitions"]);
const schemaKeys = new Set([
  "additionalItems",
  "additionalProperties",
  "contains",
  "propertyNames",
  "not",
  "if",
  "then",
  "else",
]);
const schemaArrayKeys = new Set(["allOf", "anyOf", "oneOf"]);
const validators = new Map<string, Validator>();

/** Draft-07 cards use local, acyclic references. Format checks use the pinned interpreter. */
function cardValidator(schema: ObjectMetadata): Validator {
  const serialized = JSON.stringify(schema);
  const cached = validators.get(serialized);
  if (cached) return cached;
  if (bytes(schema) > MAX_FLEX_SCHEMA_BYTES)
    throw new Error(`A card schema may contain at most ${MAX_FLEX_SCHEMA_BYTES} UTF-8 bytes.`);
  const candidate = validationCopy(cloneJsonValue(schema)) as Schema;
  const shape = schemaMeta.validate(candidate);
  if (!shape.valid) {
    const error = shape.errors.at(-1)!;
    throw new Error(`${error.instanceLocation || "/"}: ${error.error}`);
  }
  const schemas = new Map<string, Schema | boolean>();
  const links = new Map<string, string[]>();
  let count = 0;
  const pointer = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");
  const visit = (value: Schema | boolean, path: string): void => {
    if (++count > 2_048) throw new Error("A card schema may contain at most 2048 schema nodes.");
    schemas.set(path, value);
    links.set(path, []);
    if (typeof value === "boolean") return;
    const child = (item: Schema | boolean, suffix: string): void => {
      const next = `${path}/${suffix}`;
      links.get(path)!.push(next);
      visit(item, next);
    };
    for (const [key, item] of Object.entries(value)) {
      if (!keywords.has(key))
        throw new Error(
          `${path || "/"}: Unsupported schema keyword "${key}". Card schemas use JSON Schema draft-07.`,
        );
      if (
        key === "$schema" &&
        ![FLEX_CARD_SCHEMA_DRAFT, "https://json-schema.org/draft-07/schema#"].includes(
          item as string,
        )
      )
        throw new Error("Card schemas support JSON Schema draft-07 only.");
      if (path && key === "$id")
        throw new Error(
          "Nested schema identifiers are unsupported; use local definitions and JSON Pointer references.",
        );
      if (key === "contentEncoding" || key === "contentMediaType")
        throw new Error(`The ${key} keyword is unsupported for card validation.`);
      if (key === "format" && !Object.hasOwn(format, item as string))
        throw new Error(`Unsupported card format "${String(item)}".`);
      if (schemaMapKeys.has(key)) {
        for (const [name, nested] of Object.entries(item as Record<string, Schema | boolean>))
          child(nested, `${key}/${pointer(name)}`);
      } else if (schemaKeys.has(key)) child(item as Schema | boolean, key);
      else if (schemaArrayKeys.has(key))
        (item as (Schema | boolean)[]).forEach((nested, index) => child(nested, `${key}/${index}`));
      else if (key === "items") {
        if (Array.isArray(item)) item.forEach((nested, index) => child(nested, `items/${index}`));
        else child(item as Schema | boolean, "items");
      } else if (key === "dependencies") {
        for (const [name, nested] of Object.entries(
          item as Record<string, Schema | boolean | string[]>,
        ))
          if (!Array.isArray(nested)) child(nested, `dependencies/${pointer(name)}`);
      }
    }
  };
  visit(candidate, "");
  for (const [path, value] of schemas) {
    if (typeof value === "boolean" || value.$ref === undefined) continue;
    if (!value.$ref.startsWith("#"))
      throw new Error(
        "Card schemas cannot load remote references. Use local #/definitions references.",
      );
    let target: string;
    try {
      target = decodeURIComponent(value.$ref.slice(1));
    } catch {
      throw new Error(`Invalid local schema reference "${value.$ref}".`);
    }
    if (!schemas.has(target))
      throw new Error(`Local schema reference "${value.$ref}" does not identify a schema.`);
    links.get(path)!.push(target);
  }
  const active = new Set<string>();
  const done = new Set<string>();
  const acyclic = (path: string): void => {
    if (active.has(path))
      throw new Error("Recursive card schemas are unsupported. Use an acyclic local schema.");
    if (done.has(path)) return;
    active.add(path);
    for (const next of links.get(path) ?? []) acyclic(next);
    active.delete(path);
    done.add(path);
  };
  acyclic("");
  candidate.$id = "https://dot-local.invalid/flex-card";
  const validator = new Validator(candidate, "7");
  if (validators.size >= MAX_FLEX_CARD_TYPES) validators.delete(validators.keys().next().value!);
  validators.set(serialized, validator);
  return validator;
}

export const flexCardSchema = z
  .object({
    type: flexCardTypeNameSchema,
    schemaVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    card: objectMetadataSchema,
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();
export const flexCardsSchema = z
  .array(flexCardSchema)
  .max(MAX_FLEX_CARDS)
  .refine(
    (value) => bytes(value) <= MAX_FLEX_BYTES,
    `Object cards may contain at most ${MAX_FLEX_BYTES} UTF-8 bytes`,
  );
export const flexCardTypeSchema = z
  .object({
    name: z.string().trim().min(1).max(256).optional(),
    version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    nodeTypes: z
      .array(identifierSchema)
      .max(256)
      .refine((value) => new Set(value).size === value.length, "Expected unique node types")
      .optional(),
    edgeTypes: z
      .array(identifierSchema)
      .max(256)
      .refine((value) => new Set(value).size === value.length, "Expected unique edge types")
      .optional(),
    schema: objectMetadataSchema,
  })
  .strict()
  .superRefine((value, context) => {
    try {
      cardValidator(value.schema);
    } catch (error) {
      context.addIssue({
        code: "custom",
        path: ["schema"],
        message: error instanceof Error ? error.message.slice(0, 1000) : "Invalid card schema",
      });
    }
  });
export const flexCardTypesSchema = z
  .unknown()
  .transform((value, context): Record<string, FlexCardType> => {
    const record = objectMetadataSchema.safeParse(value);
    if (!record.success || Object.keys(record.data).length > MAX_FLEX_CARD_TYPES) {
      context.addIssue({
        code: "custom",
        message: `Expected a map of at most ${MAX_FLEX_CARD_TYPES} named card schemas`,
      });
      return z.NEVER;
    }
    const result: [string, FlexCardType][] = [];
    for (const [name, definition] of Object.entries(record.data)) {
      const key = flexCardTypeNameSchema.safeParse(name);
      const parsed = flexCardTypeSchema.safeParse(definition);
      if (!key.success || !parsed.success) {
        for (const issue of !key.success
          ? key.error.issues
          : !parsed.success
            ? parsed.error.issues
            : [])
          context.addIssue({ code: "custom", path: [name, ...issue.path], message: issue.message });
      } else result.push([name, parsed.data]);
    }
    return Object.fromEntries(result);
  })
  .meta({ type: "object", additionalProperties: true });

export function flexCardAllowed(
  definition: FlexCardType,
  kind: "node" | "edge",
  type: string,
): boolean {
  return (
    (definition.nodeTypes === undefined && definition.edgeTypes === undefined) ||
    (kind === "node" ? definition.nodeTypes : definition.edgeTypes)?.includes(type) === true
  );
}

export function validateFlexCard(card: FlexCard, definition: FlexCardType): string[] {
  if ((card.schemaVersion ?? 1) !== (definition.version ?? 1))
    return [
      `Card schema version ${card.schemaVersion ?? 1} does not match definition version ${definition.version ?? 1}.`,
    ];
  try {
    const result = cardValidator(definition.schema).validate(validationCopy(card.card));
    return result.valid
      ? []
      : result.errors
          .slice(-8)
          .map((error) => `${error.instanceLocation || "/"}: ${error.error}`.slice(0, 1000));
  } catch (error) {
    return [error instanceof Error ? error.message.slice(0, 1000) : "Card validation failed."];
  }
}

const fingerprint = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );

function cardDiagnostics(
  object: Pick<Entity, "id" | "type">,
  card: FlexCard,
  kind: "node" | "edge",
  definitions: Record<string, FlexCardType>,
): Diagnostic[] {
  const definition = Object.hasOwn(definitions, card.type) ? definitions[card.type] : undefined;
  const issue = (code: string, message: string): Diagnostic => ({
    code,
    message,
    severity: "error",
    elementIds: [object.id],
  });
  if (!definition)
    return [
      issue("unknown_flex_type", `Card on "${object.id}" uses unregistered type "${card.type}".`),
    ];
  if (!flexCardAllowed(definition, kind, object.type))
    return [
      issue(
        "flex_type_binding",
        `Card type "${card.type}" does not apply to ${kind} type "${object.type}".`,
      ),
    ];
  return validateFlexCard(card, definition).map((message) =>
    issue("invalid_flex_card", `Card "${card.type}" on "${object.id}": ${message}`),
  );
}

/** Source edits validate only new/changed cards; unrelated edits and removals retain foreign cards. */
export function changedNativeFlexCardDiagnostics(
  before: Pick<Entity, "id" | "type" | "flex"> | undefined,
  after: Pick<Entity, "id" | "type" | "flex">,
  definitions: Record<string, FlexCardType> = {},
  kind: "node" | "edge" = "node",
): Diagnostic[] {
  const untouched = new Map<string, number>();
  for (const card of before?.flex ?? []) {
    const key = fingerprint(card);
    untouched.set(key, (untouched.get(key) ?? 0) + 1);
  }
  const diagnostics: Diagnostic[] = [];
  for (const card of after.flex ?? []) {
    const key = fingerprint(card);
    const count = untouched.get(key) ?? 0;
    if (count && before?.type === after.type) {
      untouched.set(key, count - 1);
      continue;
    }
    diagnostics.push(...cardDiagnostics(after, card, kind, definitions));
    if (diagnostics.length >= 100) break;
  }
  return diagnostics.slice(0, 100);
}

/** Explicit registry edits must validate affected cards, including native cards visible here. */
export function changedFlexCardTypeDiagnostics(
  before: ModelDocument,
  after: ModelDocument,
): Diagnostic[] {
  const previous = before.flexCardTypes ?? {};
  const next = after.flexCardTypes ?? {};
  const changed = new Set(
    [...new Set([...Object.keys(previous), ...Object.keys(next)])].filter(
      (name) => fingerprint(previous[name]) !== fingerprint(next[name]),
    ),
  );
  const diagnostics: Diagnostic[] = [];
  for (const [kind, objects] of [
    ["node", after.entities],
    ["edge", after.relationships],
  ] as const)
    for (const object of Object.values(objects))
      for (const card of object.flex ?? [])
        if (changed.has(card.type)) {
          diagnostics.push(...cardDiagnostics(object, card, kind, next));
          if (diagnostics.length >= 100) return diagnostics.slice(0, 100);
        }
  return diagnostics;
}

export function flexCardDiagnostics(document: ModelDocument, profile: Profile): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const report = (code: string, message: string, ...elementIds: string[]) => {
    if (diagnostics.length < 100)
      diagnostics.push({ code, message, severity: "error", elementIds });
  };
  const definitions = document.flexCardTypes ?? {};
  for (const [name, definition] of Object.entries(definitions)) {
    for (const [field, types] of [
      ["nodeTypes", profile.nodeTypes],
      ["edgeTypes", profile.edgeTypes],
    ] as const)
      for (const id of definition[field] ?? [])
        if (!types.some((type) => type.id === id))
          report(
            "unknown_flex_binding",
            `Card type "${name}" refers to unavailable ${field === "nodeTypes" ? "node" : "edge"} type "${id}".`,
            name,
          );
  }
  for (const [kind, objects] of [
    ["node", document.entities],
    ["edge", document.relationships],
  ] as const) {
    for (const object of Object.values(objects))
      for (const card of object.flex ?? []) {
        const native = (kind === "node" ? profile.nodeTypes : profile.edgeTypes).some(
          (type) => type.id === object.type && type.sourceKind === "dot-local",
        );
        for (const diagnostic of cardDiagnostics(object, card, kind, definitions))
          if (diagnostics.length < 100)
            diagnostics.push(
              native
                ? {
                    ...diagnostic,
                    code: "unvalidated_native_flex_card",
                    severity: "warning",
                    message: `Native card is retained but unvalidated in this model. ${diagnostic.message}`,
                  }
                : diagnostic,
            );
      }
  }
  return diagnostics;
}
