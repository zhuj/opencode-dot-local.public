import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { type Schema as JsonSchema, Validator } from "@cfworker/json-schema";
import { createMcpServer } from "../../src/mcp.ts";
import { coreDefinitions } from "../../src/registry.ts";
import { withObjectFieldsClient } from "../../test/helpers/object-fields-fixture.ts";

interface ToolExample {
  readonly id: string;
  readonly catalog: "core" | "full";
  readonly tool: string;
  readonly arguments: Record<string, unknown>;
  readonly valid: boolean;
}

const examplesPath = new URL(
  "../../.opencode/skills/dot-local/dot-local/assets/tool-examples.json",
  import.meta.url,
);
const workflowPath = new URL("../../docs/semantic-workspace.md", import.meta.url);

async function documentedCalls(): Promise<ToolExample[]> {
  const markdown = await readFile(workflowPath, "utf8");
  const examples: ToolExample[] = [];
  for (const match of markdown.matchAll(/```json\s*\n([\s\S]*?)\n```/g)) {
    const request = JSON.parse(match[1] ?? "null") as {
      name?: unknown;
      arguments?: unknown;
    } | null;
    if (
      typeof request?.name !== "string" ||
      typeof request.arguments !== "object" ||
      request.arguments === null ||
      Array.isArray(request.arguments)
    )
      continue;
    examples.push({
      id: `semantic-workspace:${request.name}:${examples.length + 1}`,
      catalog: ["memory_remember", "memory_revise"].includes(request.name) ? "full" : "core",
      tool: request.name,
      arguments: request.arguments as Record<string, unknown>,
      valid: true,
    });
  }
  return examples;
}

for (const catalog of ["core", "full"] as const) {
  test(`skill example arguments match the advertised ${catalog} catalog without initializing models`, async () => {
    const fixture = JSON.parse(await readFile(examplesPath, "utf8")) as {
      version: number;
      examples: ToolExample[];
    };
    expect(fixture.version).toBe(1);
    expect(new Set(fixture.examples.map((example) => example.id)).size).toBe(
      fixture.examples.length,
    );
    const workflow = await documentedCalls();
    expect(workflow.length).toBeGreaterThanOrEqual(7);
    let openedModel = false;
    await withObjectFieldsClient(
      async ({ client }) => {
        const advertised = new Map(
          (await client.listTools()).tools.map((tool) => [tool.name, tool]),
        );
        for (const example of [...fixture.examples, ...workflow]) {
          const tool = advertised.get(example.tool);
          if (catalog === "core" && example.catalog === "full") {
            expect(tool, `${example.id} must not be exposed in core`).toBeUndefined();
            continue;
          }
          expect(tool, `${example.id}: missing tool ${example.tool}`).toBeDefined();
          const result = new Validator(tool!.inputSchema as JsonSchema).validate(example.arguments);
          expect(result.valid, `${example.id}: ${JSON.stringify(result.errors)}`).toBe(
            example.valid,
          );
        }

        // The MCP batch envelope accepts JSON operations; check the authored
        // example against the actual kind schemas as well, without opening a model.
        const schemas = await client.callTool({
          name: "diagram_get_operation_schema",
          arguments: {
            kinds: ["createView", "includeObjects", "updateRelationship"],
            sections: ["operations"],
            maxBytes: 262144,
          },
        });
        expect(schemas.isError).not.toBe(true);
        const content = schemas.structuredContent as Record<string, unknown> | undefined;
        expect(content?.operationSchema).toBeDefined();
        if (content?.operationSchema === undefined)
          throw new Error("Operation discovery did not return its requested schema.");
        const validator = new Validator(content.operationSchema as JsonSchema);
        for (const example of fixture.examples.filter(
          (example) => example.valid && example.tool === "diagram_preview_changes",
        ))
          for (const operation of example.arguments.operations as unknown[])
            expect(validator.validate(operation).valid, example.id).toBe(true);
        expect(validator.validate({ kind: "includeObjects", entityIds: ["payments"] }).valid).toBe(
          false,
        );
      },
      coreDefinitions,
      (facade) =>
        createMcpServer(
          facade,
          { name: "skill-contract", version: "1" },
          {
            toolCatalog: catalog,
            diagram: async () => {
              openedModel = true;
              throw new Error("Schema discovery must not initialize a model service.");
            },
          },
        ),
    );
    expect(openedModel).toBe(false);
  }, 20_000);
}
