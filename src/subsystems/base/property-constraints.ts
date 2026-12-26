import { parseObjectReference } from "../object-reference-values.ts";
import type { PropertySpec, Scalar } from "./notation.ts";

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isTimestamp(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value)) &&
    Number(value.slice(11, 13)) < 24 &&
    Number(value.slice(14, 16)) < 60 &&
    Number(value.slice(17, 19)) < 60
  );
}

export function propertyValueError(spec: PropertySpec, value: Scalar): string | undefined {
  if (spec.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) return "must be a finite number";
    if (spec.integer && !Number.isInteger(value)) return "must be an integer";
    if (spec.minimum !== undefined && value < spec.minimum)
      return `must be at least ${spec.minimum}`;
    if (spec.maximum !== undefined && value > spec.maximum)
      return `must be at most ${spec.maximum}`;
  } else if (spec.type === "boolean") {
    if (typeof value !== "boolean") return "must be a boolean";
  } else {
    if (typeof value !== "string") return "must be a string";
    if (spec.type === "enum" && !spec.options?.includes(value))
      return "must be one of the declared options";
    if (value.length < (spec.minLength ?? 0))
      return `must contain at least ${spec.minLength} characters`;
    if (value.length > (spec.maxLength ?? 4096))
      return `must contain at most ${spec.maxLength ?? 4096} characters`;
    if (spec.format === "date" && !isCalendarDate(value))
      return "must be a real calendar date (YYYY-MM-DD)";
    if (spec.format === "date-time" && !isTimestamp(value))
      return "must be an ISO timestamp with an explicit timezone";
    if (spec.format === "object-reference" && !parseObjectReference(value))
      return "must be a canonical dot-local reference";
    if (spec.format === "uri") {
      try {
        const url = new URL(value);
        if (!url.protocol || /\s/.test(value)) return "must be an absolute URI";
      } catch {
        return "must be an absolute URI";
      }
    }
  }
  return undefined;
}
