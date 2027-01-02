import { z } from "zod";
import { operationSchema } from "./domain.js";
import { boundedRecord, identifierSchema } from "./profiles.js";

export const evolutionArtifactIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const guard = { expectedRevision: revision, expectedChecksum: checksum };
const artifactName = z.string().trim().min(1).max(200);
export const evolutionChangeRequestSchema = z
  .object({
    ...guard,
    recipeId: identifierSchema,
    version: z.number().int().positive().max(1_000_000).optional(),
    values: boundedRecord(z.unknown(), 64),
  })
  .strict();
export const evolutionOperationRequestSchema = z
  .object({ ...guard, operations: z.array(operationSchema).min(1).max(256) })
  .strict();
export const evolutionApplyRequestSchema = z
  .object({ ...guard, previewId: evolutionArtifactIdSchema })
  .strict();
export const evolutionCaptureRequestSchema = z
  .object({
    ...guard,
    name: artifactName,
    note: z.string().max(4000).optional(),
    scope: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("model") }).strict(),
      z
        .object({ kind: z.literal("view"), viewId: z.union([identifierSchema, z.literal("@all")]) })
        .strict(),
    ]),
  })
  .strict();
export const evolutionScenarioCreateSchema = z.object({ name: artifactName }).strict();
const state = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("live"), modelId: identifierSchema }).strict(),
  z.object({ kind: z.literal("snapshot"), snapshotId: evolutionArtifactIdSchema }).strict(),
  z.object({ kind: z.literal("scenario"), scenarioId: evolutionArtifactIdSchema }).strict(),
]);
export const evolutionCompareRequestSchema = z.object({ before: state, after: state }).strict();
const resolution = z.union([
  z.object({ choice: z.enum(["current", "scenario", "baseline"]) }).strict(),
  z
    .object({
      choice: z.literal("custom"),
      value: z.unknown().optional(),
      delete: z.boolean().optional(),
    })
    .strict(),
]);
export const evolutionMergeRequestSchema = z
  .object({
    resolutions: z
      .record(z.string().max(256), resolution)
      .refine(
        (values) => Object.keys(values).length <= 1000,
        "Resolve at most 1000 conflicts per preview.",
      )
      .optional(),
    expectedRevision: revision.optional(),
    expectedChecksum: checksum.optional(),
    expectedScenarioRevision: revision.optional(),
    expectedScenarioChecksum: checksum.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    for (const [number, digest] of [
      [value.expectedRevision, value.expectedChecksum],
      [value.expectedScenarioRevision, value.expectedScenarioChecksum],
    ])
      if ((number === undefined) !== (digest === undefined))
        context.addIssue({ code: "custom", message: "Provide each revision with its checksum." });
  });
export const evolutionMergeApplySchema = evolutionApplyRequestSchema.extend({
  expectedScenarioRevision: revision,
  expectedScenarioChecksum: checksum,
});
