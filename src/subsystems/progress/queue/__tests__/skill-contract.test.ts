import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { withObjectFieldsClient } from "../../../../../test/helpers/object-fields-fixture.ts";
import { coreDefinitions } from "../../../../registry.ts";
import { TASK_SCAN_MAX } from "../inventory.ts";
import {
  TASK_QUERY_LIMIT_DEFAULT,
  TASK_QUERY_LIMIT_MAX,
  TASK_TREE_DEPTH_DEFAULT,
  TASK_TREE_DEPTH_MAX,
  TASK_TREE_LIMIT_DEFAULT,
  TASK_TREE_LIMIT_MAX,
} from "../reads.ts";

const referenceUrl = new URL(
  "../../../../../.opencode/skills/dot-local/dot-local/references/task-mcp-tools.md",
  import.meta.url,
);

const loadReference = () => readFile(referenceUrl, "utf8");

/** Slice the section introduced by `heading` up to the next `nextLevel` heading. */
function sectionOf(document: string, heading: string, nextLevel = "### "): string {
  const start = document.indexOf(heading);
  if (start === -1) return "";
  const next = document.indexOf(nextLevel, start + heading.length);
  return document.slice(start, next === -1 ? document.length : next);
}

test("every advertised task tool has a dedicated section in its canonical skill reference", async () => {
  const reference = await loadReference();
  await withObjectFieldsClient(async ({ client }) => {
    const taskTools = (await client.listTools()).tools.filter((tool) =>
      tool.name.startsWith("tasks_"),
    );
    expect(taskTools).toHaveLength(11);
    for (const tool of taskTools) expect(reference).toContain(`### \`${tool.name}\``);
    for (const name of ["progress_record_verification", "progress_verification"])
      expect(reference).toContain(`\`${name}\``);
  }, coreDefinitions);
});

test("every documented task argument exists in the tool input schema", async () => {
  const reference = await loadReference();
  const shared = sectionOf(reference, "## Shared contract", "## Queues");
  await withObjectFieldsClient(async ({ client }) => {
    const taskTools = (await client.listTools()).tools.filter((tool) =>
      tool.name.startsWith("tasks_"),
    );
    for (const tool of taskTools) {
      const section = `${sectionOf(reference, `### \`${tool.name}\``)}\n${shared}`;
      const properties = (tool.inputSchema.properties ?? {}) as Record<string, unknown>;
      for (const argument of Object.keys(properties)) {
        const documented =
          section.includes(`\`${argument}\``) || section.includes(`\`${argument}:`);
        expect(
          documented,
          `${tool.name} argument \`${argument}\` is missing from the reference`,
        ).toBe(true);
      }
    }
  }, coreDefinitions);
});

test("documented bounds match the exported constants and input schemas", async () => {
  const reference = await loadReference();
  const normalize = (text: string) =>
    text.replaceAll(",", "").replace(/–/g, "-").replace(/\s+/g, " ");
  const query = normalize(sectionOf(reference, "### `tasks_query`"));
  expect(query).toContain(`range 1-${TASK_QUERY_LIMIT_MAX}`);
  expect(query).toContain(`${TASK_QUERY_LIMIT_DEFAULT} by default`);
  expect(query).toContain(`range 0-${TASK_SCAN_MAX}`);
  expect(query).toContain(`${TASK_SCAN_MAX} by default`);
  const tree = normalize(sectionOf(reference, "### `tasks_tree`"));
  expect(tree).toContain(`range 0-${TASK_TREE_DEPTH_MAX}`);
  expect(tree).toContain(`defaults to ${TASK_TREE_DEPTH_DEFAULT}`);
  expect(tree).toContain(`range 1-${TASK_TREE_LIMIT_MAX}`);
  expect(tree).toContain(`defaults to ${TASK_TREE_LIMIT_DEFAULT}`);
  expect(tree).toContain(`range 1-${TASK_SCAN_MAX}`);
  const ready = normalize(sectionOf(reference, "### `tasks_ready`"));
  expect(ready).toContain(`range 1-${TASK_SCAN_MAX}`);
  const createDoc = sectionOf(reference, "### `tasks_create`");
  expect(createDoc).toContain("Up to 100");
  expect(createDoc).toContain("Up to 50");
  await withObjectFieldsClient(async ({ client }) => {
    const create = (await client.listTools()).tools.find((tool) => tool.name === "tasks_create");
    const properties = create?.inputSchema.properties as Record<string, { maxItems?: number }>;
    expect(properties.stages?.maxItems).toBe(100);
    expect(properties.dod?.maxItems).toBe(50);
  }, coreDefinitions);
});
