import { z } from "zod";
import { isCalendarDate, isTimestamp } from "../base/property-constraints.ts";
import { parseObjectReference } from "../object-reference-values.ts";

export const predicateIdSchema = z
  .string()
  .min(3)
  .max(2048)
  .regex(/^[A-Za-z][A-Za-z0-9._-]*:[^\s<>]+$/, "Use a qualified predicate ID or absolute IRI");
export const assertionReferenceSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) => parseObjectReference(value) !== undefined,
    "Use a canonical dot-local reference",
  );
const evidenceReference = z
  .string()
  .min(1)
  .max(4096)
  .regex(/^[A-Za-z][A-Za-z0-9+.-]*:[^\s<>]+$/, "Use an absolute source reference or URI");
const temporal = z
  .string()
  .max(64)
  .refine(
    (value) => isCalendarDate(value) || isTimestamp(value),
    "Use a real calendar date or an ISO timestamp with an explicit timezone",
  );

export const assertionValueSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("reference"), reference: assertionReferenceSchema }).strict(),
    z
      .object({
        kind: z.literal("literal"),
        value: z.union([z.string().max(4096), z.number().finite(), z.boolean()]),
        datatype: predicateIdSchema.optional(),
        language: z
          .string()
          .max(64)
          .regex(/^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$/)
          .optional(),
        unit: z.string().min(1).max(64).optional(),
      })
      .strict(),
    z.object({ kind: z.literal("unknown") }).strict(),
    z.object({ kind: z.literal("none") }).strict(),
  ])
  .superRefine((value, context) => {
    if (value.kind !== "literal") return;
    if (value.unit !== undefined && typeof value.value !== "number")
      context.addIssue({
        code: "custom",
        path: ["unit"],
        message: "Units require a numeric value",
      });
    if (
      value.language !== undefined &&
      (typeof value.value !== "string" ||
        (value.datatype !== undefined &&
          !["rdf:langString", "http://www.w3.org/1999/02/22-rdf-syntax-ns#langString"].includes(
            value.datatype,
          )))
    )
      context.addIssue({
        code: "custom",
        path: ["language"],
        message: "Language applies to a language-tagged string",
      });
    const datatype = value.datatype?.replace("http://www.w3.org/2001/XMLSchema#", "xsd:");
    const languageString = [
      "rdf:langString",
      "http://www.w3.org/1999/02/22-rdf-syntax-ns#langString",
    ].includes(value.datatype ?? "");
    const valid = languageString
      ? typeof value.value === "string" && value.language !== undefined
      : datatype === "xsd:integer"
        ? typeof value.value === "number" && Number.isSafeInteger(value.value)
        : datatype === "xsd:decimal" || datatype === "xsd:double"
          ? typeof value.value === "number"
          : datatype === "xsd:boolean"
            ? typeof value.value === "boolean"
            : datatype === "xsd:string" || datatype === "xsd:anyURI"
              ? typeof value.value === "string"
              : datatype === "xsd:date"
                ? typeof value.value === "string" && isCalendarDate(value.value)
                : datatype === "xsd:dateTime"
                  ? typeof value.value === "string" && isTimestamp(value.value)
                  : true;
    if (!valid)
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Value does not match the declared datatype",
      });
  });

export const assertionAnnotationSchema = z
  .object({
    origin: z.enum(["authored", "imported", "inferred"]).optional(),
    reviewState: z.enum(["proposed", "accepted", "disputed", "superseded", "retracted"]).optional(),
    qualifiers: z
      .array(z.object({ predicate: predicateIdSchema, value: assertionValueSchema }).strict())
      .max(32)
      .optional(),
    evidence: z
      .array(
        z
          .object({
            reference: evidenceReference,
            locator: z.string().max(1024).optional(),
            checksum: z.string().min(1).max(256).optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    validFrom: temporal.optional(),
    validUntil: temporal.optional(),
    recordedAt: z
      .string()
      .max(64)
      .refine(isTimestamp, "Use an ISO timestamp with timezone")
      .optional(),
    attributedTo: z.string().min(1).max(512).optional(),
    derivedFrom: z.array(evidenceReference).max(32).optional(),
    rule: z
      .object({ id: predicateIdSchema, version: z.string().min(1).max(96) })
      .strict()
      .optional(),
    reason: z.string().max(4096).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.validFrom &&
      value.validUntil &&
      Date.parse(value.validFrom) > Date.parse(value.validUntil)
    )
      context.addIssue({
        code: "custom",
        path: ["validUntil"],
        message: "Validity end precedes its start",
      });
    if (value.origin === "inferred" && (!value.derivedFrom?.length || !value.rule))
      context.addIssue({
        code: "custom",
        path: ["derivedFrom"],
        message: "Inferred assertions require source references and a versioned rule",
      });
    if (["superseded", "retracted"].includes(value.reviewState ?? "") && !value.reason?.trim())
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Supersession or retraction requires an authored reason",
      });
  });

export const semanticAssertionSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(96)
      .regex(/^[A-Za-z][A-Za-z0-9_.:-]*$/),
    subject: assertionReferenceSchema,
    predicate: predicateIdSchema,
    object: assertionValueSchema,
    annotation: assertionAnnotationSchema.optional(),
  })
  .strict();

export const semanticAssertionsSchema = z
  .array(semanticAssertionSchema)
  .max(32)
  .superRefine((values, context) => {
    if (new Set(values.map((value) => value.id)).size !== values.length)
      context.addIssue({
        code: "custom",
        message: "Assertion IDs must be unique within their owning record",
      });
    if (new TextEncoder().encode(JSON.stringify(values)).byteLength > 65536)
      context.addIssue({
        code: "custom",
        message: "Assertions may contain at most 65536 UTF-8 bytes",
      });
  });
