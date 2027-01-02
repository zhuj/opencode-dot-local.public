import { FrameworkError } from "../errors.ts";
import type { SearchFieldFilter } from "../types.ts";

const MAX_SEARCH_FIELD_FILTERS = 16;
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

export function normalizeSearchFieldFilters(value: unknown): readonly SearchFieldFilter[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_SEARCH_FIELD_FILTERS)
    throw new FrameworkError(
      "VALIDATION",
      `Search accepts at most ${MAX_SEARCH_FIELD_FILTERS} field filters in an array.`,
    );
  return Array.from(value, (entry: unknown): SearchFieldFilter => {
    if (typeof entry === "object" && entry !== null && "field" in entry && "value" in entry) {
      const { field, value } = entry;
      if (typeof field === "string" && FIELD_NAME.test(field) && "operator" in entry) {
        if (entry.operator === "equals" && (value === null || typeof value === "string"))
          return { field, operator: "equals", value };
        if (entry.operator === "includes" && typeof value === "string")
          return { field, operator: "includes", value };
      }
    }
    throw new FrameworkError("VALIDATION", "Invalid search field filter.");
  });
}

export function matchesSearchFields(
  json: Readonly<Record<string, unknown>>,
  filters: readonly SearchFieldFilter[],
): boolean {
  return filters.every(({ field, operator, value }) => {
    if (!Object.hasOwn(json, field)) return false;
    const actual = json[field];
    return operator === "equals"
      ? actual === value
      : Array.isArray(actual) && actual.includes(value);
  });
}
