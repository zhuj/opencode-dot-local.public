import { parseAllDocuments, stringify } from "yaml";
import { DomainError, type JsonValue } from "./contracts.js";
import { graphQueryLimits } from "./graph-query.js";
import { cloneJsonValue } from "./json-values.js";

export type QueryDataFormat = "json" | "yaml";

/** JSON and YAML are input/output syntaxes for the same finite JSON values. */
export function parseQueryData(text: string, format: QueryDataFormat): JsonValue {
  if (new TextEncoder().encode(text).byteLength > graphQueryLimits.inputBytes)
    throw new DomainError(
      "QUERY_INPUT_LIMIT",
      "The JSON/YAML input exceeds the query input limit.",
    );
  try {
    if (format === "json") return cloneJsonValue(JSON.parse(text));
    const documents = parseAllDocuments(text, {
      version: "1.2",
      schema: "core",
      strict: true,
      uniqueKeys: true,
      intAsBigInt: true,
    });
    if (documents.length !== 1) throw new Error("Provide exactly one YAML document.");
    const document = documents[0];
    const problems = [...document.errors, ...document.warnings];
    if (problems.length) throw new Error(problems.map((problem) => problem.message).join("\n"));
    const value = document.toJS({ maxAliasCount: 32 });
    const convert = (item: unknown, seen = new Set<object>(), depth = 0): unknown => {
      if (depth > 100) throw new Error("Values may contain at most 100 nested levels.");
      if (typeof item === "bigint") {
        const number = Number(item);
        if (!Number.isSafeInteger(number))
          throw new Error(
            "Quote integers outside the JavaScript safe range to preserve them as strings.",
          );
        return number;
      }
      if (!item || typeof item !== "object") return item;
      if (seen.has(item)) throw new Error("Cyclic YAML aliases are not supported.");
      seen.add(item);
      try {
        return Array.isArray(item)
          ? item.map((child) => convert(child, seen, depth + 1))
          : Object.fromEntries(
              Object.entries(item).map(([key, child]) => [key, convert(child, seen, depth + 1)]),
            );
      } finally {
        seen.delete(item);
      }
    };
    return cloneJsonValue(convert(value));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError(
      "QUERY_DATA_INVALID",
      "Invalid " +
        format.toUpperCase() +
        ": " +
        (error instanceof Error ? error.message : String(error)),
    );
  }
}

export function stringifyQueryData(value: unknown, format: QueryDataFormat): string {
  const json = cloneJsonValue(value);
  return format === "yaml"
    ? stringify(json, { version: "1.2", schema: "core", lineWidth: 100 })
    : `${JSON.stringify(json, null, 2)}\n`;
}
