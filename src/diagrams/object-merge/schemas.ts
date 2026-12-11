import { z } from "zod";
import type {
  EquivalenceChangeRequest,
  IdentityAliases,
  ObjectMergeRequest,
  ObjectMergeResolution,
} from "./contracts.js";

const id = z
  .string()
  .min(1)
  .max(193)
  .regex(/^[A-Za-z][A-Za-z0-9_.:-]*$/)
  .refine(
    (value) => value !== "prototype" && !Object.hasOwn(Object.prototype, value),
    "Reserved identifier",
  );
const guard = {
  expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  expectedChecksum: z.string().min(1).max(256),
};
const members = z
  .array(id)
  .min(1)
  .max(10_000)
  .refine((values) => new Set(values).size === values.length, "Choose each member once");
const aliasMap = <T extends z.ZodType>(value: T) =>
  z
    .record(id, value)
    .refine(
      (values) => Object.keys(values).length <= 100_000,
      "At most 100000 aliases of each kind are supported",
    );
export const identityAliasesSchema: z.ZodType<IdentityAliases> = z
  .object({ version: z.literal(1), entities: aliasMap(id), relationships: aliasMap(id.nullable()) })
  .strict()
  .superRefine((value, context) => {
    for (const kind of ["entities", "relationships"] as const) {
      const completed = new Set<string>();
      for (const start of Object.keys(value[kind])) {
        const visited = new Set<string>();
        let current: string | null = start;
        while (current !== null && Object.hasOwn(value[kind], current) && !completed.has(current)) {
          if (visited.has(current)) {
            context.addIssue({
              code: "custom",
              message: "Identity alias cycles are not allowed",
              path: [kind, start],
            });
            break;
          }
          visited.add(current);
          current = value[kind][current]!;
        }
        for (const entry of visited) completed.add(entry);
      }
    }
  });
export const objectMergeResolutionSchema: z.ZodType<ObjectMergeResolution> = z.discriminatedUnion(
  "choice",
  [
    z.object({ choice: z.literal("member"), memberId: id }).strict(),
    z.object({ choice: z.literal("value"), value: z.json() }).strict(),
    z.object({ choice: z.literal("omit") }).strict(),
    z.object({ choice: z.literal("retain") }).strict(),
    z.object({ choice: z.literal("drop") }).strict(),
    z
      .object({
        choice: z.literal("replace-expression"),
        expression: z.string().min(1).max(100_000),
      })
      .strict(),
    z.object({ choice: z.literal("retain-source") }).strict(),
    z.object({ choice: z.literal("materialize-source") }).strict(),
  ],
);
export const objectMergeRequestSchema: z.ZodType<ObjectMergeRequest> = z
  .object({
    ...guard,
    groups: z
      .array(
        z
          .object({
            survivorId: id,
            memberIds: members,
            requireEquivalence: z.boolean().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(256),
    resolutions: z.record(z.string().min(1).max(4096), objectMergeResolutionSchema).optional(),
  })
  .strict();
const equivalenceCommon = {
  ...guard,
  resolutions: z.record(z.string().min(1).max(4096), objectMergeResolutionSchema).optional(),
};
export const equivalenceChangeRequestSchema: z.ZodType<EquivalenceChangeRequest> =
  z.discriminatedUnion("action", [
    z
      .object({ ...equivalenceCommon, action: z.literal("join"), memberIds: members.min(2) })
      .strict(),
    z.object({ ...equivalenceCommon, action: z.literal("detach"), memberIds: members }).strict(),
    z
      .object({
        ...equivalenceCommon,
        action: z.literal("split"),
        classMemberId: id,
        partitions: z.array(members).min(2).max(10_000),
      })
      .strict(),
  ]);
