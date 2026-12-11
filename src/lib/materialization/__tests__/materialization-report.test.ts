import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { validationReport, validationReportRevision } from "../report.ts";
import type { MaterializationResult, ValidationResult } from "../types.ts";

const observation = { observedAt: "2026-11-11T12:00:00.000Z", registeredTypes: 1 };
const bytes = (result: CallToolResult) => Buffer.byteLength(JSON.stringify(result), "utf8");
const checksum = (value: string) => createHash("sha256").update(value).digest("hex");

function fixture(count = 3, body = "body"): ValidationResult {
  return {
    valid: true,
    counts: { scanned: count, complete: count, partial: 0, errors: 0 },
    diagnostics: [],
    partialObjects: [],
    objects: Array.from({ length: count }, (_, index) => ({
      id: `item-${index}`,
      type: "note",
      header: { title: `Item ${index}` },
      body,
      source: {
        root: "vault",
        path: `notes/item-${index}.md`,
        checksum: checksum(`${index}:${body}`),
      },
      fileBindings: [],
      references: [],
    })),
  };
}

test("summary size is independent of collection bodies and leaves programmatic results intact", () => {
  const source = fixture(1_000, "Detailed authored content. ".repeat(160));
  const original = {
    content: [{ type: "text", text: JSON.stringify(source) }],
    structuredContent: source,
    isError: false,
  } satisfies CallToolResult;
  const report = validationReport(source, {}, observation);
  expect(report.structuredContent).toMatchObject({
    counts: { complete: 1_000 },
    inventory: { included: false, items: [] },
    output: { truncated: false },
  });
  expect(bytes(report)).toBeLessThan(4_096);
  expect(bytes(original) / bytes(report)).toBeGreaterThan(1_000);
  expect(source.objects[0]?.body).toBe("Detailed authored content. ".repeat(160));
  expect(source.objects).toHaveLength(1_000);
  expect(report.structuredContent).toHaveProperty("output.returnedBytes", bytes(report));
});

test("byte budgets cover UTF-8, escaping, both MCP copies, and explicit oversized-item omissions", () => {
  const huge = '漢🙂"\\\n'.repeat(8_000);
  const base = fixture(3, huge);
  const source: MaterializationResult = {
    ...base,
    valid: false,
    counts: { ...base.counts, errors: 3 },
    diagnostics: Array.from({ length: 3 }, (_, index) => ({
      code: "VALIDATION",
      severity: "error",
      message: huge,
      path: `notes/item-${index}.md`,
    })),
    clean: false,
    published: false,
    manifest: {
      version: 1,
      generatorVersion: "test",
      schemaFingerprint: checksum("schema"),
      sources: [],
      outputs: [],
      ownedOutputs: [],
    },
    drift: Array.from({ length: 3 }, () => ({ path: huge, status: "changed" })),
    objects: base.objects.map((item) => ({ ...item, header: { title: huge } })),
  };
  for (const maxBytes of [4_096, 8_192, 32_768, 262_144]) {
    const report = validationReport(
      source,
      { inventory: true, includeBody: true, maxBytes },
      { ...observation, materializationMode: "check" },
    );
    expect(bytes(report)).toBeLessThanOrEqual(maxBytes);
    expect(report.structuredContent).toHaveProperty("output.returnedBytes", bytes(report));
    expect(report.structuredContent).toHaveProperty("output.byteLimited", true);
    expect(report.structuredContent).toHaveProperty("output.truncated", true);
    expect(report.structuredContent).toHaveProperty("inventory.items.0.detailsOmitted", true);
    expect(report.structuredContent).toHaveProperty(
      "inventory.items.0.omittedFields",
      expect.arrayContaining(["body", "header"]),
    );
    expect(report.structuredContent).toHaveProperty("inventory.nextOffset", expect.any(Number));
    expect(report.isError).toBe(true);
    expect((report.content![0] as { text: string }).text).toBe(
      JSON.stringify(report.structuredContent),
    );
  }
});

test("failed publishing receipts stay bounded and require a fresh check observation to page", () => {
  const base = fixture(3, "Long source body. ".repeat(800));
  const source: MaterializationResult = {
    ...base,
    valid: false,
    counts: { ...base.counts, errors: 3 },
    diagnostics: Array.from({ length: 3 }, (_, index) => ({
      code: "VALIDATION",
      severity: "error",
      message: `Problem ${index}`,
    })),
    clean: false,
    published: false,
    manifest: null,
    drift: Array.from({ length: 3 }, (_, index) => ({
      path: `objects/item-${index}.ts`,
      status: "missing",
    })),
  };
  const report = validationReport(
    source,
    {
      inventory: true,
      includeBody: true,
      limit: 1,
      diagnosticLimit: 1,
      driftLimit: 1,
      maxBytes: 4_096,
    },
    { ...observation, materializationMode: "publish" },
  );
  expect(bytes(report)).toBeLessThanOrEqual(4_096);
  expect(report.structuredContent).toMatchObject({
    published: false,
    pagination: {
      continuationAllowed: false,
      restart: { check: true, offset: 0, diagnosticOffset: 0, driftOffset: 0 },
      instruction: expect.any(String),
    },
    output: { returnedBytes: bytes(report), truncated: true },
  });
  for (const section of ["diagnosticsPage", "inventory", "driftPage"]) {
    expect(report.structuredContent).toHaveProperty(`${section}.hasMore`, true);
    expect(report.structuredContent).toHaveProperty(`${section}.nextOffset`, null);
    expect(report.structuredContent).toHaveProperty(`${section}.complete`, false);
  }
  expect(report.structuredContent).toHaveProperty("inventory.returned", 1);
  expect(report.structuredContent).toHaveProperty("inventory.omittedItems", 2);
  expect(() => validationReport(source, {}, observation)).toThrow(
    "Materialization reports require an explicit mode",
  );
});

test("diagnostic paging preserves global validity, total counts, and explicit page completeness", () => {
  const base = fixture();
  const source: ValidationResult = {
    ...base,
    valid: false,
    counts: { ...base.counts, errors: 7 },
    diagnostics: Array.from({ length: 7 }, (_, index) => ({
      code: "VALIDATION",
      severity: "error",
      message: `Problem ${index}`,
    })),
  };
  const first = validationReport(source, { diagnosticLimit: 2 }, observation);
  expect(first.structuredContent).toMatchObject({
    valid: false,
    counts: { errors: 7 },
    diagnosticsPage: { total: 7, returned: 2, nextOffset: 2, omittedItems: 5, complete: false },
  });
  const last = validationReport(
    source,
    { diagnosticOffset: 6, diagnosticLimit: 2, expectedRevision: validationReportRevision(source) },
    observation,
  );
  expect(last.structuredContent).toMatchObject({
    diagnosticsPage: { returned: 1, hasMore: false, nextOffset: null, complete: false },
    diagnostics: [{ message: "Problem 6" }],
  });
  const hidden = validationReport(source, { diagnosticLimit: 0 }, observation);
  expect(hidden.isError).toBe(true);
  expect(hidden.structuredContent).toHaveProperty("diagnostics", []);
  expect(hidden.structuredContent).toHaveProperty("diagnosticsPage.omittedItems", 7);
});

test("report revisions cover source identities, checksums, bindings, diagnostics, and partial observations", () => {
  const base = fixture();
  const initial = validationReportRevision(base);
  for (const changed of [
    { ...base, objects: base.objects.slice(1) },
    {
      ...base,
      objects: base.objects.map((item, index) =>
        index ? item : { ...item, source: { ...item.source, checksum: checksum("different") } },
      ),
    },
    {
      ...base,
      objects: base.objects.map((item, index) =>
        index
          ? item
          : {
              ...item,
              fileBindings: [
                { root: "project" as const, path: "tests/example.test.ts", role: "test" as const },
              ],
            },
      ),
    },
    {
      ...base,
      diagnostics: [
        { code: "SOURCE_PATH", severity: "error" as const, message: "Unobserved path" },
      ],
    },
    {
      ...base,
      partialObjects: [
        {
          type: "note",
          id: "partial",
          partial: true as const,
          identitySource: "filename" as const,
          header: {},
          body: "Incomplete",
          source: {
            root: "vault" as const,
            path: "notes/partial.md",
            checksum: checksum("partial"),
          },
        },
      ],
    },
  ]) {
    expect(validationReportRevision(changed)).not.toBe(initial);
    expect(() => validationReport(changed, { expectedRevision: initial }, observation)).toThrow(
      "Validation observations changed",
    );
  }
});
