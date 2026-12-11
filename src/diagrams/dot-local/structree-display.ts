import type { Properties } from "../contracts.js";

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** Read-only presentation hint from an already decoded native Structree record.
 * A run's verdict belongs to that run; it never changes a linked test or criterion. */
export function structreeDisplayProperties(type: string, decoded: unknown): Properties {
  const source = record(decoded);
  if (!source) return {};
  const value =
    type === "prr"
      ? record(source.requirements)?.status
      : type === "adr"
        ? record(source.decision)?.status
        : type === "experiment_run"
          ? source.verdict
          : undefined;
  return typeof value === "string" && value.trim() ? { structreeStatus: value } : {};
}
