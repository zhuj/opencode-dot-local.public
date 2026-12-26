import { z } from "zod";
import { isDocumentationUrl, type Profile } from "../contracts.js";
import {
  identifierSchema,
  parseInput,
  portsSchema,
  propertySpecSchema,
  versionSchema,
  viewBehaviorShape,
} from "../profiles.js";

// Composed profiles carry origins, system pins and universal rules absent from raw pack schemas.
const name = z.string().min(1).max(512),
  description = z.string().max(4096),
  ids = z.array(identifierSchema).max(10000);
const docs = z
  .array(z.object({ label: name, url: z.string().max(2048).refine(isDocumentationUrl) }).strict())
  .max(32);
const properties = z.record(z.string(), propertySpecSchema);
const origin = {
  systemId: identifierSchema.optional(),
  systemLabel: name.optional(),
  localTypeId: identifierSchema.optional(),
  sourceKind: z.literal("dot-local").optional(),
};
const base = {
  id: identifierSchema,
  label: name,
  description: description.optional(),
  documentation: docs.optional(),
  ...origin,
};
const node = z
  .object({
    ...base,
    shape: z.enum([
      "rounded",
      "rect",
      "diamond",
      "ellipse",
      "hexagon",
      "octagon",
      "parallelogram",
      "cylinder",
      "document",
      "component",
      "event",
      "junction",
      "group",
    ]),
    color: z.string().regex(/^#[a-f\d]{3,8}$/i),
    fill: z.string().optional(),
    group: name.optional(),
    icon: z.string().optional(),
    special: z.enum(["view", "annotation"]).optional(),
    junction: z.enum(["and", "or"]).optional(),
    properties: properties.optional(),
    ports: portsSchema.optional(),
  })
  .strict();
const edge = z
  .object({
    ...base,
    sources: ids,
    targets: ids,
    connections: z
      .array(z.object({ source: identifierSchema, target: identifierSchema }).strict())
      .max(10000)
      .optional(),
    allowSelf: z.boolean().optional(),
    allowParallel: z.boolean().optional(),
    maxIncoming: z.number().int().nonnegative().optional(),
    maxOutgoing: z.number().int().nonnegative().optional(),
    singleOwner: z.boolean().optional(),
    color: z.string().optional(),
    group: name.optional(),
    lineStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
    sourceMarker: z.string().optional(),
    targetMarker: z.string().optional(),
    properties: properties.optional(),
    universalKind: z.string().optional(),
  })
  .strict();
const schema = z
  .object({
    id: identifierSchema,
    version: versionSchema,
    label: name,
    description,
    nodeReferences: ids.optional(),
    dependencies: z
      .array(z.object({ id: identifierSchema, version: versionSchema }).strict())
      .max(64)
      .optional(),
    nodeTypes: z.array(node).min(1).max(5000),
    edgeTypes: z.array(edge).max(10000),
    systems: z
      .array(z.object({ id: identifierSchema, version: versionSchema }).strict())
      .max(256)
      .optional(),
    constraints: z
      .array(z.object({ kind: z.enum(["acyclic", "forest"]), edgeTypes: ids }).strict())
      .max(1000),
    viewTypes: z
      .array(
        z
          .object({
            ...base,
            ...viewBehaviorShape,
            group: name.optional(),
            nodeTypes: ids.optional(),
            edgeTypes: ids.optional(),
          })
          .strict(),
      )
      .max(2000)
      .optional(),
  })
  .strict()
  .superRefine((profile, context) => {
    for (const key of ["nodeTypes", "edgeTypes", "viewTypes"] as const) {
      const entries = profile[key] ?? [];
      if (new Set(entries.map((type) => type.id)).size !== entries.length)
        context.addIssue({ code: "custom", path: [key], message: "Duplicate type IDs" });
    }
  });
export function validateCapturedProfile(input: unknown): Profile {
  return parseInput(
    schema,
    input,
    "EVOLUTION_PROFILE_INVALID",
    "The captured composed profile is invalid.",
  ) as Profile;
}
