import { expect, test } from "bun:test";
import { boundMcpResult, mcpResultBytes } from "../mcp-budget.ts";

test("budgets include compatible text, resources, repairs and explicit whole-row omissions", () => {
  const data = {
    scope: "test",
    rows: Array.from({ length: 50 }, (_, id) => ({ id, text: "é".repeat(25) })),
  };
  const source = {
    structuredContent: data,
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    _meta: { repairs: ["notice"] },
  };
  const result = boundMcpResult(source, { maxBytes: 1024, arrays: [["rows"]] });
  expect(mcpResultBytes(result)).toBeLessThanOrEqual(1024);
  expect(result.structuredContent).toMatchObject({
    budget: {
      complete: false,
      usedBytes: mcpResultBytes(result),
      omitted: { rows: expect.any(Number) },
    },
  });
  expect(data.rows).toHaveLength(50);
  expect(result._meta).toEqual(source._meta);
});

test("bounded error fallback retains uncertain-write outcome code and recovery instruction", () => {
  for (const message of [
    "x".repeat(10000),
    "é".repeat(10000),
    "😀".repeat(10000),
    "\u0001".repeat(10000),
  ]) {
    const data = {
      error: {
        code: "COMMIT_OUTCOME_UNKNOWN",
        message,
        details: { nextAction: "resolve-outcome" },
      },
    };
    const result = boundMcpResult(
      {
        isError: true,
        structuredContent: data,
        content: [{ type: "text", text: JSON.stringify(data) }],
      },
      { maxBytes: 1024, arrays: [] },
    );
    expect(mcpResultBytes(result)).toBeLessThanOrEqual(1024);
    expect(result.structuredContent).toMatchObject({
      error: {
        code: "COMMIT_OUTCOME_UNKNOWN",
        details: { nextAction: "resolve-outcome", retryAutomatically: false },
      },
    });
  }
});
