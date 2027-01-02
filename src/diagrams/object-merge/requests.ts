import { z } from "zod";

export const objectMergePlanIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
export const objectMergeRequestIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/);
export const objectMergeMemberIdSchema = z
  .string()
  .min(1)
  .max(193)
  .regex(/^[A-Za-z][A-Za-z0-9_.:-]*$/)
  .refine(
    (value) => value !== "prototype" && !Object.hasOwn(Object.prototype, value),
    "Reserved identifier",
  );
export const objectMergeApplyRequestSchema = z
  .object({ planId: objectMergePlanIdSchema, requestId: objectMergeRequestIdSchema })
  .strict();
export const equivalenceListRequestSchema = z
  .object({
    includeSingletons: z.boolean().optional(),
    offset: z.number().int().nonnegative().max(1_000_000).default(0),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const objectMergePlanPageSchema = z
  .object({
    section: z
      .enum([
        "summary",
        "conflicts",
        "changes",
        "nativeChanges",
        "retainedViewChanges",
        "peerChanges",
        "aliases",
        "nodeChanges",
        "relationshipChanges",
        "affectedViews",
        "resultingEntityIds",
        "mergeGroups",
        "json",
      ])
      .default("summary"),
    offset: z
      .number()
      .int()
      .nonnegative()
      .max(64 * 1024 * 1024)
      .default(0),
    limit: z.number().int().min(1).max(100_000).default(100),
  })
  .strict();
export type ObjectMergeApplyRequest = z.infer<typeof objectMergeApplyRequestSchema>;
export type EquivalenceListRequest = z.input<typeof equivalenceListRequestSchema>;
export type ObjectMergePlanPageRequest = z.input<typeof objectMergePlanPageSchema>;
