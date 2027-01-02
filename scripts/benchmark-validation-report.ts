import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { validateObjects } from "../src/lib/materialization/index.ts";
import { validationReport } from "../src/lib/materialization/report.ts";
import { fixture } from "../test/helpers/materialization-fixture.ts";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    count: { type: "string", default: "1000" },
    "body-bytes": { type: "string", default: "4096" },
  },
  strict: true,
});
const count = Number(values.count);
const bodyBytes = Number(values["body-bytes"]);
if (!Number.isSafeInteger(count) || count < 1 || count > 10_000)
  throw new Error("--count must be an integer from 1 to 10000.");
if (!Number.isSafeInteger(bodyBytes) || bodyBytes < 1 || bodyBytes > 65_536)
  throw new Error("--body-bytes must be an integer from 1 to 65536.");

function measure(operation: () => CallToolResult) {
  const start = performance.now();
  const result = operation();
  const bytes = Buffer.byteLength(JSON.stringify(result), "utf8");
  return { bytes, milliseconds: Number((performance.now() - start).toFixed(3)) };
}

const temporary = await fixture();
try {
  const templateId = "item-00000";
  await temporary.write(templateId);
  const template = await readFile(
    path.join(temporary.vaultRoot, "notes", `${templateId}.md`),
    "utf8",
  );
  const body = "Generated benchmark content.\n"
    .repeat(Math.ceil(bodyBytes / 29))
    .slice(0, bodyBytes);
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < count) {
        const index = next++;
        const id = `item-${String(index).padStart(5, "0")}`;
        await writeFile(
          path.join(temporary.vaultRoot, "notes", `${id}.md`),
          template.replaceAll(templateId, id).replace("Body", body),
        );
      }
    }),
  );
  const observedAt = new Date().toISOString();
  const scanStart = performance.now();
  const result = await validateObjects(temporary);
  const validationMilliseconds = Number((performance.now() - scanStart).toFixed(3));
  if (!result.valid || result.counts.complete !== count || result.counts.scanned !== count)
    throw new Error("Generated validation fixture did not match its expected complete inventory.");
  const observation = { observedAt, registeredTypes: temporary.definitions.length };
  const legacy = measure(() => ({
    content: [{ type: "text", text: JSON.stringify(result) }],
    structuredContent: { ...result },
    isError: !result.valid,
  }));
  const summary = measure(() => validationReport(result, {}, observation));
  const inventoryPage = measure(() => validationReport(result, { inventory: true }, observation));
  process.stdout.write(
    `${JSON.stringify(
      {
        schema: "validation-report-benchmark/v1",
        observedAt,
        runtime: { bun: Bun.version, platform: process.platform, architecture: process.arch },
        fixture: {
          objects: count,
          bodyBytesPerObject: bodyBytes,
          sourceCache: "warm: read immediately after generation",
        },
        sourceValidation: {
          milliseconds: validationMilliseconds,
          completeObjects: result.counts.complete,
          diagnostics: result.diagnostics.length,
        },
        legacyFullInventory: legacy,
        summary,
        inventoryPage,
        summaryReductionPercent: Number((100 * (1 - summary.bytes / legacy.bytes)).toFixed(4)),
        constraints: [
          "Payload bytes include duplicate text and structuredContent inside CallToolResult; exclude JSON-RPC transport framing.",
          "Formatting measurements reuse one fully validated result; source acquisition is unchanged and measured separately.",
          "One generated run; timing observations are not latency guarantees or browser measurements.",
        ],
      },
      null,
      2,
    )}\n`,
  );
} finally {
  await temporary.close();
}
