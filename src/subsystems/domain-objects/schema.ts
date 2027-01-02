import { z } from "zod";
import { propertyValueSchema } from "../base/property-schema.ts";
import { assertionAnnotationSchema } from "../semantics/schemas.ts";
import {
  canonicalObjectType,
  type ObjectSourceKind,
  type SourceTypeProfile,
  sourceTypeDefinition,
} from "./storage.ts";

const identifier = z
  .string()
  .min(1)
  .max(96)
  .regex(/^[A-Za-z][A-Za-z0-9_.:-]*$/)
  .refine(
    (value) => value !== "prototype" && !Object.hasOwn(Object.prototype, value),
    "Reserved identifier",
  );
const jsonObject = z.record(z.string(), z.json());
const maximumFlexBytes = 262_144;
const forbiddenCardNames = new Set(["__proto__", "prototype", "constructor"]);
const flexCardTypeName = z
  .string()
  .min(1)
  .max(128)
  .regex(/^\S(?:[\s\S]*\S)?$/, "Use a card type name without surrounding whitespace")
  .refine((value) => !forbiddenCardNames.has(value), "Reserved card type name")
  .meta({ not: { enum: [...forbiddenCardNames] } });
// A qualified identity can include two individually bounded 96-character type IDs.
const relationshipType = z
  .string()
  .max(193)
  .regex(/^[A-Za-z][A-Za-z0-9_.:-]*:[A-Za-z][A-Za-z0-9_.:-]*$/)
  .describe("Canonical system:type relationship identity.");
const attributes = {
  metadata: jsonObject.optional(),
  tags: z.record(z.string(), z.string()).optional(),
  flex: z
    .array(
      z
        .object({
          type: flexCardTypeName,
          card: jsonObject,
          schemaVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
          updatedAt: z.iso.datetime({ offset: true }).optional(),
        })
        .strict(),
    )
    .max(64)
    .refine(
      (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength <= maximumFlexBytes,
      `Object cards may contain at most ${maximumFlexBytes} UTF-8 bytes`,
    )
    .optional(),
};
const portFields = {
  id: identifier,
  label: z.string().max(256).regex(/\S/, "Expected a port name"),
  direction: z.enum(["in", "out", "both"]),
  property: identifier.optional(),
  edgeTypes: z
    .array(relationshipType)
    .max(128)
    .refine((values) => new Set(values).size === values.length, "Expected unique edge types")
    .meta({ uniqueItems: true })
    .optional(),
};
const portSchema = (legacy: boolean) =>
  z
    .array(
      z
        .object(
          legacy
            ? {
                ...portFields,
                side: z.enum(["left", "right", "top", "bottom"]).optional(),
                offset: z.number().min(0).max(1).optional(),
              }
            : portFields,
        )
        .strict(),
    )
    .max(64)
    .refine(
      (values) => new Set(values.map((port) => port.id)).size === values.length,
      "Expected unique port IDs",
    );
const schemas = new WeakMap<SourceTypeProfile, Map<string, z.ZodType>>();

export interface DomainObjectValidationOptions {
  /** Read compatibility only. New source schemas never advertise presentation fields. */
  readonly allowLegacyPresentation?: boolean;
  /** Preserve historical port presentation on read or an unchanged legacy field. */
  readonly allowLegacyPortPresentation?: boolean;
  /** Storage writers bind a legacy local view reference before it becomes shared. */
  readonly defaultModelId?: string;
}

/** Closed object and property envelopes, derived from the authored domain vocabulary. */
export function domainObjectSchema(
  kind: ObjectSourceKind,
  type: string,
  profile: SourceTypeProfile,
  options: DomainObjectValidationOptions = {},
): z.ZodType {
  const canonical = canonicalObjectType(kind, { type }, profile);
  const key = `${kind}:${canonical}:${options.allowLegacyPresentation === true}:${options.allowLegacyPortPresentation === true}`;
  let cached = schemas.get(profile);
  const existing = cached?.get(key);
  if (existing) return existing;
  const definition = sourceTypeDefinition(kind, type, profile);
  if (!definition) throw new Error(`Unknown canonical ${kind} type: ${canonical}`);
  const properties = Object.fromEntries(
    Object.entries(definition.properties ?? {}).map(([name, spec]) => [
      name,
      propertyValueSchema(spec),
    ]),
  );
  if (kind === "entity" && canonical === "universal:view") {
    // Shared references are always explicit; legacy local shorthand is bound by the writer.
    properties.modelId = identifier;
    properties.viewId = z.union([identifier, z.literal("@all")]);
  }
  if (options.allowLegacyPresentation && kind === "entity" && canonical.startsWith("estimation:"))
    properties.side = z.enum(["auto", "left", "right"]).optional();
  const common = {
    id: identifier,
    type: z.literal(canonical),
    properties: z.object(properties).strict(),
    ...attributes,
  };
  const schema =
    kind === "entity"
      ? z
          .object({
            ...common,
            label: z.string().max(256),
            ports: portSchema(options.allowLegacyPortPresentation === true).optional(),
          })
          .strict()
      : z
          .object({
            ...common,
            sourceId: identifier,
            targetId: identifier,
            label: z.string().max(256).optional(),
            sourcePortId: identifier.optional(),
            targetPortId: identifier.optional(),
            assertion: assertionAnnotationSchema.optional(),
          })
          .strict();
  if (!cached) {
    cached = new Map();
    schemas.set(profile, cached);
  }
  cached.set(key, schema);
  return schema;
}

export function domainObjectJsonSchema(
  kind: ObjectSourceKind,
  type: string,
  profile: SourceTypeProfile,
): Record<string, unknown> {
  return z.toJSONSchema(domainObjectSchema(kind, type, profile));
}

/** Validate without changing authored metadata keys or introducing schema defaults. */
export function validateDomainObject<T extends { readonly type: string }>(
  kind: ObjectSourceKind,
  object: T,
  profile: SourceTypeProfile,
  options: DomainObjectValidationOptions = {},
): T {
  const normalized = {
    ...structuredClone(object),
    type: canonicalObjectType(kind, object, profile),
  };
  if (kind === "entity") {
    const ports: unknown = Reflect.get(normalized, "ports");
    if (Array.isArray(ports))
      for (const port of ports) {
        if (!port || typeof port !== "object" || Array.isArray(port)) continue;
        const edgeTypes: unknown = Reflect.get(port, "edgeTypes");
        if (Array.isArray(edgeTypes))
          Reflect.set(
            port,
            "edgeTypes",
            edgeTypes.map((type) =>
              typeof type === "string"
                ? canonicalObjectType("relationship", { type }, profile)
                : type,
            ),
          );
      }
  }
  if (
    kind === "entity" &&
    normalized.type === "universal:view" &&
    options.defaultModelId !== undefined
  ) {
    const properties: unknown = Reflect.get(normalized, "properties");
    if (
      properties &&
      typeof properties === "object" &&
      !Array.isArray(properties) &&
      Reflect.get(properties, "modelId") === undefined
    )
      Reflect.set(properties, "modelId", options.defaultModelId);
  }
  domainObjectSchema(kind, normalized.type, profile, options).parse(normalized);
  return normalized;
}

/** Persist semantic ports; geometry belongs to occurrence hints in the view.
 * Historical source fields survive an unchanged edit until explicitly removed.
 */
export function prepareDomainObject<T extends { readonly type: string }>(
  kind: ObjectSourceKind,
  object: T,
  profile: SourceTypeProfile,
  options: DomainObjectValidationOptions = {},
  previous?: unknown,
): T {
  if (kind === "entity" && canonicalObjectType(kind, object, profile) === "universal:relation")
    throw new Error(
      "Relationship objects are derived from their canonical edge source; do not create a second node source.",
    );
  const value = structuredClone(object);
  let legacyPorts = false;
  if (kind === "entity") {
    const ports: unknown = Reflect.get(value, "ports");
    const before: unknown =
      previous && typeof previous === "object" ? Reflect.get(previous, "ports") : undefined;
    if (Array.isArray(ports))
      for (const port of ports) {
        if (!port || typeof port !== "object" || Array.isArray(port)) continue;
        const old = Array.isArray(before)
          ? before.find(
              (candidate) => candidate && typeof candidate === "object" && candidate.id === port.id,
            )
          : undefined;
        for (const field of ["side", "offset"] as const) {
          if (old && old[field] !== undefined && old[field] === port[field]) legacyPorts = true;
          else delete port[field];
        }
      }
  }
  return validateDomainObject(kind, value, profile, {
    ...options,
    allowLegacyPortPresentation: legacyPorts,
  });
}
