import { z } from "zod";
import type { ObjectMetadata, ObjectTags } from "./contracts.js";
import { cloneJsonValue } from "./json-values.js";

function plainRecord(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

/** Keep arbitrary JSON keys verbatim; ordinary Zod records strip an own __proto__ data key. */
export const objectMetadataSchema = z
  .unknown()
  .transform((value, context): ObjectMetadata => {
    if (!plainRecord(value)) {
      context.addIssue({ code: "custom", message: "Expected a JSON object" });
      return z.NEVER;
    }
    try {
      return cloneJsonValue(value) as ObjectMetadata;
    } catch (error) {
      context.addIssue({
        code: "custom",
        message: error instanceof Error ? error.message : "Expected JSON values",
      });
      return z.NEVER;
    }
  })
  .meta({ type: "object", additionalProperties: true });

export const objectTagsSchema = z
  .unknown()
  .transform((value, context): ObjectTags => {
    if (!plainRecord(value) || Object.values(value).some((item) => typeof item !== "string")) {
      context.addIssue({ code: "custom", message: "Tags must be a string-to-string map" });
      return z.NEVER;
    }
    return Object.fromEntries(Object.entries(value)) as ObjectTags;
  })
  .meta({ type: "object", additionalProperties: { type: "string" } });
