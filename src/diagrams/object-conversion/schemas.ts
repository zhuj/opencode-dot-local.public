import { z } from "zod";
import { objectMergeMemberIdSchema } from "../object-merge/requests.js";
import { identifierSchema, nameSchema, propertiesSchema } from "../profiles.js";
import type { ObjectConversionRequest } from "./contracts.js";

const id = objectMergeMemberIdSchema;
const boundedMap = <T extends z.ZodType>(value: T) =>
  z
    .record(id, value)
    .refine(
      (entries) => Object.keys(entries).length <= 10_000,
      "At most 10000 overrides are supported",
    );
export const objectConversionRequestSchema: z.ZodType<ObjectConversionRequest> = z
  .object({
    expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    expectedChecksum: z.string().min(1).max(256),
    mode: z.enum(["equivalent-concept", "in-place", "related"]),
    entityIds: z
      .array(id)
      .min(1)
      .max(256)
      .refine((ids) => new Set(ids).size === ids.length, "Choose each object once"),
    targetTypeId: identifierSchema.optional(),
    nodeOverrides: boundedMap(
      z.object({ label: nameSchema.optional(), properties: propertiesSchema.optional() }).strict(),
    ).optional(),
    relationshipMappings: boundedMap(
      z
        .object({
          typeId: identifierSchema,
          properties: propertiesSchema.optional(),
          sourcePortId: identifierSchema.nullable().optional(),
          targetPortId: identifierSchema.nullable().optional(),
        })
        .strict(),
    ).optional(),
    includeRelationships: z.boolean().optional(),
    viewId: z.union([identifierSchema, z.literal("@all")]).optional(),
  })
  .strict();
