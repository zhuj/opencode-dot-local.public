import { z } from "zod";
import { identifierSchema, scalarSchema } from "./profiles.js";
import { viewRecipeSchema } from "./view-evolution/schemas.js";

export const maximumViewSources = 32;
export const maximumViewFilters = 32;
export const maximumViewSourceExpression = 65_536;
const nestedFields = new Set(["properties", "metadata", "tags", "flex"]);
const numericOperators = new Set(["gt", "gte", "lt", "lte"]);
const absentOperators = new Set(["exists", "notExists"]);

export const viewFilterSchema = z
  .object({
    field: z.enum([
      "id",
      "type",
      "title",
      "text",
      "properties",
      "metadata",
      "tags",
      "flex",
      "expression",
    ]),
    path: z.array(z.string().max(256)).min(1).max(8).optional(),
    operator: z.enum([
      "equals",
      "notEquals",
      "contains",
      "notContains",
      "matches",
      "exists",
      "notExists",
      "gt",
      "gte",
      "lt",
      "lte",
    ]),
    value: scalarSchema.optional(),
    caseSensitive: z.boolean().optional(),
  })
  .strict()
  .superRefine((filter, context) => {
    if (filter.path && !nestedFields.has(filter.field)) {
      context.addIssue({
        code: "custom",
        path: ["path"],
        message: "Only properties, metadata, tags, and flex accept a field path",
      });
    }
    if (absentOperators.has(filter.operator)) {
      if (filter.value !== undefined)
        context.addIssue({
          code: "custom",
          path: ["value"],
          message: "Existence filters do not take a value",
        });
    } else if (filter.value === undefined) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "This filter requires a value",
      });
    }
    if (numericOperators.has(filter.operator) && typeof filter.value !== "number") {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Numeric comparisons require a number",
      });
    }
    if (
      filter.field === "expression" &&
      (filter.operator !== "matches" || typeof filter.value !== "string")
    ) {
      context.addIssue({
        code: "custom",
        path: ["operator"],
        message: "Expression filters use matches with a string expression",
      });
    }
    if (
      filter.operator === "matches" &&
      filter.field !== "expression" &&
      (typeof filter.value !== "string" || filter.value.length > 512)
    ) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "A regular expression must contain at most 512 characters",
      });
    }
  });

export const viewSourceSchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(120).optional(),
    viewTypeId: identifierSchema.optional(),
    enabled: z.boolean().optional(),
    nodeFilters: z.array(viewFilterSchema).max(maximumViewFilters).optional(),
    edgeFilters: z.array(viewFilterSchema).max(maximumViewFilters).optional(),
    expression: z
      .string()
      .min(1)
      .max(maximumViewSourceExpression)
      .refine((value) => value.trim().length > 0, "Enter a jq expression.")
      .optional(),
    recipe: viewRecipeSchema.optional(),
  })
  .strict();

export const viewSourcesSchema = z
  .array(viewSourceSchema)
  .max(maximumViewSources)
  .refine(
    (sources) => new Set(sources.map((source) => source.id)).size === sources.length,
    "Source IDs must be unique within a view",
  );
