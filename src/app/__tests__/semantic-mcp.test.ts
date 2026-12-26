import { expect, test } from "bun:test";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../test/helpers/object-fields-fixture.ts";
import { createMcpServer } from "../../mcp.ts";
import { SEMANTIC_TOOL_NAMES } from "../semantic-mcp.ts";

test("compact catalog exposes structured read-only semantic tools over the real MCP boundary", async () => {
  await withObjectFieldsClient(
    async ({ client, framework }) => {
      await framework.create("project", fieldsObject("project", { id: "semantic-project" }));
      const listed = (await client.listTools()).tools;
      for (const name of SEMANTIC_TOOL_NAMES) {
        const tool = listed.find((value) => value.name === name);
        expect(tool).toBeDefined();
        expect(tool?.outputSchema).toBeDefined();
        expect(tool?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      }
      const query = await client.callTool({
        name: "semantic_query",
        arguments: { subject: "dot-local://object/project/semantic-project" },
      });
      expect(query.isError, JSON.stringify(query)).not.toBe(true);
      expect(query.structuredContent).toMatchObject({
        schemaVersion: 1,
        coverage: { scope: "native", complete: true },
        data: { statements: expect.any(Array) },
      });
      const resolve = await client.callTool({
        name: "semantic_resolve",
        arguments: { reference: "dot-local://object/project/semantic-project" },
      });
      expect(resolve.structuredContent).toMatchObject({
        schemaVersion: 1,
        data: {
          object: { type: "project", id: "semantic-project", origin: { owner: "structree" } },
        },
      });
      const invalid = await client.callTool({ name: "semantic_query", arguments: { limit: 201 } });
      expect(invalid.isError).toBe(true);
    },
    undefined,
    (facade) => createMcpServer(facade, undefined, { toolCatalog: "core" }),
  );
});

test("strict semantic model requests never open the optional diagram runtime", async () => {
  let opened = 0;
  await withObjectFieldsClient(
    async ({ client }) => {
      const listed = (await client.listTools()).tools;
      expect(listed.some((tool) => tool.name === "semantic_catalog")).toBe(true);
      const native = await client.callTool({
        name: "semantic_catalog",
        arguments: { kind: "subsystems" },
      });
      expect(native.isError).not.toBe(true);
      const model = await client.callTool({
        name: "semantic_query",
        arguments: { modelId: "forbidden" },
      });
      expect(model.isError).toBe(true);
      expect(model.structuredContent).toMatchObject({
        error: { code: "SEMANTIC_MODEL_UNAVAILABLE" },
      });
      expect(opened).toBe(0);
    },
    undefined,
    (facade) =>
      createMcpServer(facade, undefined, {
        toolCatalog: "core",
        strictReadOnly: true,
        diagram: async () => {
          opened++;
          throw new Error("must not open");
        },
      }),
  );
});
