import { z } from "zod";
import type { PropertySpec } from "./notation.ts";
import { propertyValueError } from "./property-constraints.ts";

/** Shared source/export schema; the pure constraint checker also drives diagram validation. */
export function propertyValueSchema(spec: PropertySpec): z.ZodType {
  let schema: z.ZodType;
  switch (spec.type) {
    case "string": {
      let text = z.string().max(spec.maxLength ?? 4096);
      if (spec.minLength !== undefined) text = text.min(spec.minLength);
      if (spec.format === "date") text = text.regex(/^\d{4}-\d{2}-\d{2}$/);
      schema = text.refine((value) => propertyValueError(spec, value) === undefined, {
        message: `Expected a valid ${spec.format ?? "string"} value`,
      });
      break;
    }
    case "number": {
      let number = z.number().finite();
      if (spec.integer) number = number.int();
      if (spec.minimum !== undefined) number = number.min(spec.minimum);
      if (spec.maximum !== undefined) number = number.max(spec.maximum);
      schema = number;
      break;
    }
    case "boolean":
      schema = z.boolean();
      break;
    case "enum":
      schema = z.enum(spec.options ?? []);
      break;
  }
  schema = schema.meta({
    ...(spec.description ? { description: spec.description } : {}),
    ...(spec.unit ? { "x-unit": spec.unit } : {}),
    ...(spec.format ? { format: spec.format === "object-reference" ? "uri" : spec.format } : {}),
    ...(spec.format === "object-reference" ? { "x-dot-local-reference": true } : {}),
  });
  return spec.required ? schema : schema.optional();
}
