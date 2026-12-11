import { Schema, type SchemaAST } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { OBJECT_LIFECYCLE_FIELDS } from "../../lib/object-visibility.ts";
import type { ObjectDefinition, StoredObject } from "../../lib/types.ts";

export const LIFECYCLE_ACTIONS = ["archive", "unarchive", "delete", "undelete"] as const;
export type ObjectLifecycleAction = (typeof LIFECYCLE_ACTIONS)[number];
const support = new WeakMap<ObjectDefinition["schema"], boolean>();

function containsLifecycleFields(ast: SchemaAST.AST): boolean {
  if (ast._tag === "Union") return ast.types.every(containsLifecycleFields);
  if (ast._tag !== "Objects") return false;
  return OBJECT_LIFECYCLE_FIELDS.every((field) =>
    ast.propertySignatures.some((signature) => signature.name === field),
  );
}

export function supportsObjectLifecycle(definition: ObjectDefinition): boolean {
  const known = support.get(definition.schema);
  if (known !== undefined) return known;
  const supported = containsLifecycleFields(Schema.toType(definition.schema).ast);
  support.set(definition.schema, supported);
  return supported;
}

export function assertNoLifecycleValues(object: unknown): void {
  if (
    object !== null &&
    typeof object === "object" &&
    OBJECT_LIFECYCLE_FIELDS.some((field) => {
      const value = Reflect.get(object, field);
      return value !== null && value !== undefined;
    })
  )
    throw new FrameworkError(
      "LIFECYCLE_PROTOCOL",
      "Use the archive, delete or restore tools to change lifecycle timestamps.",
    );
}

export function changeObjectLifecycle(
  current: StoredObject,
  action: ObjectLifecycleAction,
  now: Date,
) {
  const archived = Reflect.get(current.object, "archivedAt") instanceof Date;
  const deleted = Reflect.get(current.object, "deletedAt") instanceof Date;
  if (deleted && action !== "undelete")
    throw new FrameworkError("LIFECYCLE_CONFLICT", "Undelete the object before changing it.");
  if ((action === "archive" && archived) || (action === "unarchive" && !archived))
    throw new FrameworkError(
      "LIFECYCLE_CONFLICT",
      archived ? "The object is already archived." : "The object is not archived.",
    );
  if (action === "undelete" && !deleted)
    throw new FrameworkError("LIFECYCLE_CONFLICT", "The object is not deleted.");
  const field = action === "archive" || action === "unarchive" ? "archivedAt" : "deletedAt";
  return {
    object: {
      ...current.object,
      [field]: action === "archive" || action === "delete" ? now : null,
      updatedAt: now,
    },
    body: current.body,
  };
}
