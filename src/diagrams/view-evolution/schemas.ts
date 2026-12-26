import { z } from "zod";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "../model-limits.js";
import { boundedRecord, identifierSchema } from "../profiles.js";
import type { ViewGenerationState, ViewRecipeProvenance } from "./contracts.js";

export const viewUpdatePolicySchema = z.enum(["legacy-on-open", "manual", "review", "automatic"]);
export const viewPlacementPolicySchema = z.enum(["place-new", "review-affected", "review-full"]);
const ids = (maximum: number) =>
  z
    .array(identifierSchema)
    .max(maximum)
    .refine((values) => new Set(values).size === values.length, "Expected unique IDs");
export const viewRecipeSchema = z
  .object({
    id: identifierSchema,
    version: z.number().int().min(1).max(1_000_000),
    parameters: boundedRecord(
      z.union([z.string().max(4096), z.number().finite(), z.boolean(), ids(500), z.null()]),
      64,
    ),
    nodeTypeIds: ids(MAX_MODEL_ENTITIES),
    edgeTypeIds: ids(MAX_MODEL_RELATIONSHIPS),
    queryDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict() satisfies z.ZodType<ViewRecipeProvenance>;
export const viewMembershipDecisionSchema = z
  .object({
    keepEntityIds: ids(MAX_MODEL_ENTITIES).optional(),
    keepRelationshipIds: ids(MAX_MODEL_RELATIONSHIPS).optional(),
    excludeEntityIds: ids(MAX_MODEL_ENTITIES).optional(),
    excludeRelationshipIds: ids(MAX_MODEL_RELATIONSHIPS).optional(),
    unexcludeEntityIds: ids(MAX_MODEL_ENTITIES).optional(),
    unexcludeRelationshipIds: ids(MAX_MODEL_RELATIONSHIPS).optional(),
    removeIncidentManualEdges: z.boolean().optional(),
  })
  .strict();
const support = z
  .object({
    manual: z.boolean(),
    sourceIds: ids(32),
    requiredByManualEdgeIds: ids(MAX_MODEL_RELATIONSHIPS),
  })
  .strict();
export const viewSourceResultSchema = z
  .object({
    sourceId: identifierSchema,
    entityIds: ids(MAX_MODEL_ENTITIES),
    relationshipIds: ids(MAX_MODEL_RELATIONSHIPS),
    contextEntityIds: ids(MAX_MODEL_ENTITIES).optional(),
  })
  .strict();
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);

/** Reuses the existing strict occurrence/hint schemas without a runtime domain import cycle. */
export function createViewGenerationSchema(
  node: z.ZodType,
  edge: z.ZodType,
  hint: z.ZodType,
  sources: z.ZodType,
): z.ZodType<ViewGenerationState> {
  return z
    .object({
      version: z.literal(1),
      policy: viewUpdatePolicySchema,
      paused: z.boolean().optional(),
      placement: viewPlacementPolicySchema,
      overrides: z
        .object({
          excludedEntityIds: ids(MAX_MODEL_ENTITIES),
          excludedRelationshipIds: ids(MAX_MODEL_RELATIONSHIPS),
        })
        .strict(),
      support: z
        .object({
          nodes: boundedRecord(support, MAX_MODEL_ENTITIES),
          edges: boundedRecord(support, MAX_MODEL_RELATIONSHIPS),
        })
        .strict(),
      lastResult: z
        .array(viewSourceResultSchema)
        .max(32)
        .refine(
          (values) => new Set(values.map((value) => value.sourceId)).size === values.length,
          "Expected unique source results",
        ),
      retired: z
        .object({
          nodes: z
            .array(
              z
                .object({
                  occurrence: node,
                  hint: hint.optional(),
                  type: identifierSchema,
                  reason: z.enum(["unmatched", "excluded"]),
                })
                .strict(),
            )
            .max(128),
          edges: z
            .array(
              z
                .object({
                  occurrence: edge,
                  type: identifierSchema,
                  reason: z.enum(["unmatched", "excluded"]),
                })
                .strict(),
            )
            .max(256),
        })
        .strict(),
      fingerprints: z
        .object({
          semantic: fingerprint,
          profile: fingerprint,
          generation: fingerprint,
          membership: fingerprint,
        })
        .strict()
        .optional(),
      templates: sources.optional(),
    })
    .strict() as z.ZodType<ViewGenerationState>;
}

export function createViewReconciliationRequestSchema(sources: z.ZodType) {
  return z
    .object({
      viewIds: ids(64).min(1),
      expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
      expectedChecksum: fingerprint.optional(),
      mode: z.enum(["sync", "add-only"]).optional(),
      placement: z.enum(["place-new", "preserve", "arrange-affected", "rebuild"]).optional(),
      decisions: boundedRecord(viewMembershipDecisionSchema, 64).optional(),
      sources: boundedRecord(sources, 64).optional(),
    })
    .strict()
    .superRefine((value, context) => {
      if ((value.expectedRevision === undefined) !== (value.expectedChecksum === undefined))
        context.addIssue({
          code: "custom",
          message: "Provide both expectedRevision and expectedChecksum.",
        });
      for (const id of [...Object.keys(value.decisions ?? {}), ...Object.keys(value.sources ?? {})])
        if (!value.viewIds.includes(id))
          context.addIssue({
            code: "custom",
            message: `View ${id} is not in the requested batch.`,
          });
    });
}
export const viewReconciliationApplySchema = z
  .object({
    planId: z.string().uuid(),
    requestId: z
      .string()
      .min(1)
      .max(200)
      .refine((value) => !/[\u0000-\u001f\u007f]/u.test(value), "Use a printable request ID"),
    viewIds: ids(64).min(1).optional(),
  })
  .strict();
