import { parseArgs } from "node:util";
import { safeSampleData } from "../examples/safe-sample-data.ts";
import { sampleData } from "../examples/sample-data.ts";
import { loadConfig } from "../src/config.ts";
import { createFramework } from "../src/framework.ts";
import { FrameworkError } from "../src/lib/errors.ts";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    config: { type: "string", default: "object-mcp.config.json" },
    safe: { type: "boolean", default: false },
  },
  strict: true,
});
const config = await loadConfig(values.config);
const samples = values.safe ? [...sampleData, ...safeSampleData] : sampleData;
const framework = await createFramework({
  config: {
    ...config,
    embeddings: { provider: "disabled" },
    sync: { ...config.sync, watch: false, rescanIntervalMs: 0 },
  },
});
let created = 0;
let existing = 0;
try {
  for (const sample of samples) {
    try {
      await framework.create(sample.type, sample.object, sample.body);
      created++;
    } catch (error) {
      if (error instanceof FrameworkError && error.code === "ALREADY_EXISTS") existing++;
      else throw error;
    }
  }
  await framework.resync();
  process.stdout.write(`${JSON.stringify({ created, existing, root: config.root })}\n`);
} finally {
  await framework.close();
}
