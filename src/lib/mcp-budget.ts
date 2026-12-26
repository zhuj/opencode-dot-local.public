import type { CallToolResult } from "@modelcontextprotocol/server";

export const MCP_BUDGET_DEFAULT = 16 * 1024;
export const MCP_BUDGET_MIN = 1024;
export const MCP_BUDGET_MAX = 1024 * 1024;

/** Serialized tool-result bytes, including text compatibility content and metadata. */
export function mcpResultBytes(result: CallToolResult): number {
  return Buffer.byteLength(JSON.stringify(result), "utf8");
}

export interface McpResultBudget {
  readonly maxBytes: number;
  /** Array paths in omission order. Whole rows are removed; schemas are never cut apart. */
  readonly arrays: readonly (readonly string[])[];
  /** Recovery guidance when a successful result cannot fit the budget. */
  readonly overflow?: { readonly message: string; readonly nextAction: string };
}

/** Opt-in bounded projections. Legacy full-result contracts are left to their callers. */
export function boundMcpResult(result: CallToolResult, options: McpResultBudget): CallToolResult {
  const maxBytes = Number.isFinite(options.maxBytes)
    ? Math.max(MCP_BUDGET_MIN, Math.min(MCP_BUDGET_MAX, Math.floor(options.maxBytes)))
    : MCP_BUDGET_DEFAULT;
  if (!result.structuredContent) return result;
  const data = structuredClone(result.structuredContent) as Record<string, unknown>;
  const omitted: Record<string, number> = {};
  const budget = { maxBytes, usedBytes: 0, complete: true, omitted };
  data.budget = budget;
  const render = (): CallToolResult => ({
    ...result,
    content: [
      { type: "text", text: JSON.stringify(data) },
      ...(result.content ?? []).filter((item) => item.type !== "text"),
    ],
    structuredContent: data,
  });
  const measured = (): CallToolResult => {
    let output = render();
    for (let pass = 0; pass < 8; pass++) {
      const bytes = mcpResultBytes(output);
      if (bytes === budget.usedBytes) return output;
      budget.usedBytes = bytes;
      output = render();
    }
    return output;
  };
  const paths = result.isError
    ? [["error", "details", "diagnostics"], ["error", "details", "issues"], ...options.arrays]
    : options.arrays;
  const arrays = paths.map((path) => {
    let value: unknown = data;
    for (const key of path)
      value =
        value !== null && typeof value === "object"
          ? (value as Record<string, unknown>)[key]
          : undefined;
    return { name: path.join("."), value: Array.isArray(value) ? value : undefined };
  });
  let output = measured();
  for (const { name, value } of arrays) {
    while (mcpResultBytes(output) > maxBytes && value?.length) {
      value.pop();
      omitted[name] = (omitted[name] ?? 0) + 1;
      budget.complete = false;
      output = measured();
    }
  }
  if (mcpResultBytes(output) <= maxBytes) return output;
  const original =
    result.isError && data.error !== null && typeof data.error === "object"
      ? (data.error as Record<string, unknown>)
      : undefined;
  const details =
    original?.details !== null && typeof original?.details === "object"
      ? (original.details as Record<string, unknown>)
      : undefined;
  const overflow = result.isError ? undefined : options.overflow;
  const error = {
    error: {
      code:
        typeof original?.code === "string"
          ? original.code.slice(0, 96)
          : "RESPONSE_BUDGET_TOO_SMALL",
      message:
        typeof original?.message === "string"
          ? original.message.slice(0, 200)
          : (overflow?.message.slice(0, 200) ??
            "The required response metadata exceeds maxBytes. Request fewer sections or a larger budget."),
      details: {
        maxBytes,
        truncated: true,
        ...(typeof details?.nextAction === "string"
          ? { nextAction: details.nextAction.slice(0, 96) }
          : overflow
            ? { nextAction: overflow.nextAction.slice(0, 96) }
            : {}),
        ...(original ? { retryAutomatically: false } : {}),
      },
    },
  };
  // Repair metadata is deliberately excluded from this bounded error envelope.
  const renderError = (): CallToolResult => ({
    isError: true,
    content: [{ type: "text", text: JSON.stringify(error) }],
    structuredContent: error,
  });
  let fallback = renderError();
  for (const [holder, key] of [
    [error.error, "message"],
    [error.error.details, "nextAction"],
    [error.error, "code"],
  ] as const) {
    const record = holder as Record<string, unknown>;
    while (
      mcpResultBytes(fallback) > maxBytes &&
      typeof record[key] === "string" &&
      record[key].length
    ) {
      record[key] = record[key].slice(0, Math.floor(record[key].length / 2));
      fallback = renderError();
    }
  }
  return fallback;
}
