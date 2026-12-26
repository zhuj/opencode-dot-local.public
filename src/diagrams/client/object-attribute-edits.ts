import { z } from "zod";
import {
  DomainError,
  type ModelDocument,
  type ObjectAttributes,
  type Operation,
  type Profile,
} from "../contracts.js";
import {
  changedFlexCardTypeDiagnostics,
  changedNativeFlexCardDiagnostics,
  flexCardDiagnostics,
  flexCardsSchema,
  flexCardTypesSchema,
} from "../flex-cards.js";
import { objectMetadataSchema, objectTagsSchema } from "../object-attributes.js";

export interface AttributeTarget {
  kind: "entity" | "relationship";
  id: string;
}
/** Omitted fields are preserved; null deliberately clears only the named field. */
export type ObjectAttributePatch = {
  [Key in keyof ObjectAttributes]?: Exclude<ObjectAttributes[Key], undefined> | null;
};
const attributesSchema = z
  .object({
    metadata: objectMetadataSchema.nullable().optional(),
    tags: objectTagsSchema.nullable().optional(),
    flex: flexCardsSchema.nullable().optional(),
  })
  .strict();
const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new DomainError(
      "invalid_attributes",
      result.error.issues
        .slice(0, 8)
        .map((issue) => `${issue.path.join(".") || "Value"}: ${issue.message}`)
        .join("\n"),
    );
  return result.data;
}

export function parseObjectAttributePatch(input: unknown): ObjectAttributePatch {
  const attributes = parsed(attributesSchema, input);
  for (const key of ["metadata", "tags", "flex"] as const) {
    if (Object.hasOwn(attributes, key) && attributes[key] === undefined)
      throw new DomainError(
        "invalid_attributes",
        `${key}: Omit unchanged fields or use null to clear them; explicit undefined is not a value.`,
      );
  }
  return attributes;
}

function requireValidCards(document: ModelDocument, profile: Profile): void {
  const diagnostics = flexCardDiagnostics(document, profile).filter(
    (issue) => issue.severity === "error",
  );
  if (diagnostics.length)
    throw new DomainError(
      "invalid_flex_cards",
      diagnostics.map((issue) => issue.message).join("\n"),
      diagnostics,
    );
}

/** Replace explicitly supplied fields against the dialog's captured, guarded snapshot. */
export function objectAttributeOperations(
  document: ModelDocument,
  profile: Profile,
  target: AttributeTarget,
  input: unknown,
): Operation[] {
  const attributes = parseObjectAttributePatch(input);
  const collection = target.kind === "entity" ? document.entities : document.relationships;
  const object = Object.hasOwn(collection, target.id) ? collection[target.id] : undefined;
  if (!object) throw new DomainError("not_found", "The selected object is no longer available.");
  const proposed = structuredClone(document);
  const updated =
    target.kind === "entity" ? proposed.entities[target.id] : proposed.relationships[target.id];
  const changes: {
    metadata?: ObjectAttributes["metadata"] | null;
    tags?: ObjectAttributes["tags"] | null;
    flex?: ObjectAttributes["flex"] | null;
  } = {};
  for (const key of ["metadata", "tags", "flex"] as const) {
    const value = attributes[key];
    if (!Object.hasOwn(attributes, key) || equal(object[key], value === null ? undefined : value))
      continue;
    if (value === null) {
      delete updated[key];
      Object.assign(changes, { [key]: null });
    } else {
      Object.assign(updated, { [key]: structuredClone(value) });
      Object.assign(changes, { [key]: value });
    }
  }
  if (
    target.kind === "entity" &&
    profile.nodeTypes.some((type) => type.id === object.type && type.sourceKind === "dot-local")
  ) {
    const diagnostics = changedNativeFlexCardDiagnostics(object, updated, proposed.flexCardTypes);
    if (diagnostics.length)
      throw new DomainError(
        "invalid_flex_cards",
        diagnostics.map((issue) => issue.message).join("\n"),
        diagnostics,
      );
  }
  requireValidCards(proposed, profile);
  if (!Object.keys(changes).length) return [];
  return [
    target.kind === "entity"
      ? { kind: "updateEntity", entityId: target.id, ...changes }
      : { kind: "updateRelationship", relationshipId: target.id, ...changes },
  ];
}

/** Registry edits preserve every existing card; incompatible schema changes are rejected. */
export function flexCardTypeOperations(
  document: ModelDocument,
  profile: Profile,
  input: unknown,
): Operation[] {
  const registry = parsed(flexCardTypesSchema, input);
  const proposed = { ...document, flexCardTypes: registry };
  const diagnostics = changedFlexCardTypeDiagnostics(document, proposed);
  if (diagnostics.length)
    throw new DomainError(
      "invalid_flex_cards",
      diagnostics.map((issue) => issue.message).join("\n"),
      diagnostics,
    );
  requireValidCards(proposed, profile);
  const operations: Operation[] = [];
  const before = document.flexCardTypes ?? {};
  for (const name of new Set([...Object.keys(before), ...Object.keys(registry)])) {
    const previous = Object.hasOwn(before, name) ? before[name] : undefined;
    const next = Object.hasOwn(registry, name) ? registry[name] : undefined;
    if (equal(previous, next)) continue;
    operations.push(
      next
        ? { kind: "setFlexCardType", typeName: name, definition: next }
        : { kind: "removeFlexCardType", typeName: name },
    );
  }
  return operations;
}
