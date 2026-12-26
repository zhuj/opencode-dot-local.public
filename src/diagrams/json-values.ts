import type { JsonValue } from "./contracts.js";

/** Copy JSON data without dropping ordinary keys such as __proto__ or constructor. */
export function cloneJsonValue(value: unknown): JsonValue {
  const ancestors = new Set<object>();
  const visit = (input: unknown, depth: number): JsonValue => {
    if (depth > 100) throw new Error("JSON values may contain at most 100 nested levels.");
    if (input === null || typeof input === "string" || typeof input === "boolean") return input;
    if (typeof input === "number" && Number.isFinite(input)) return input;
    if (typeof input !== "object" || input === null)
      throw new Error("Expected finite JSON values.");
    if (ancestors.has(input)) throw new Error("JSON values cannot contain cycles.");
    if (
      !Array.isArray(input) &&
      Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null
    )
      throw new Error("JSON values must contain plain objects.");
    if (Object.getOwnPropertySymbols(input).length)
      throw new Error("JSON values cannot contain symbol keys.");
    ancestors.add(input);
    try {
      if (Array.isArray(input)) {
        if (Object.keys(input).length !== input.length)
          throw new Error("JSON arrays cannot contain gaps or extra properties.");
        return Array.from({ length: input.length }, (_, index) => {
          if (!Object.hasOwn(input, index)) throw new Error("JSON arrays cannot contain gaps.");
          return visit(input[index], depth + 1);
        });
      }
      return Object.fromEntries(
        Object.entries(input).map(([key, item]) => [key, visit(item, depth + 1)]),
      );
    } finally {
      ancestors.delete(input);
    }
  };
  return visit(value, 0);
}

export function assertJsonValue(value: unknown): asserts value is JsonValue {
  cloneJsonValue(value);
}
