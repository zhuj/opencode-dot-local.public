import { expect, test } from "bun:test";
import { withObjectFieldsClient } from "../../../test/helpers/object-fields-fixture.ts";
import { BaseObjectSchema } from "../base-schema.ts";
import { createMcpServer } from "../mcp.ts";
import type { ObjectDefinition, ObjectFacade } from "../types.ts";

const definitions = [
  { name: "entry", directory: "entries", description: "Generic entries", schema: BaseObjectSchema },
] satisfies readonly ObjectDefinition[];

test("generated list MCP returns reusable cursor metadata and preserves reduced output", async () => {
  await withObjectFieldsClient(
    async ({ client, framework }) => {
      for (const id of ["a", "b", "c"])
        await framework.create(
          "entry",
          {
            id,
            name: id,
            title: id,
            description: "Entry",
            createdAt: "2026-11-11T00:00:00.000Z",
            updatedAt: "2026-11-11T00:00:00.000Z",
            retiredAt: null,
            tags: {},
            metadata: {},
          },
          "Private fixture body",
        );
      const first = await client.callTool({
        name: "entry_list",
        arguments: { limit: 1, includeBody: false },
      });
      expect(first.isError).not.toBe(true);
      expect(first.structuredContent).toMatchObject({
        total: 3,
        page: { offset: 0, limit: 1, hasMore: true },
        observation: { retention: "retained", reused: false },
      });
      expect(JSON.stringify(first)).not.toContain("Private fixture body");
      const cursor = (first.structuredContent as { continuation: { cursor: string } }).continuation
        .cursor;
      const next = await client.callTool({
        name: "entry_list",
        arguments: { cursor, includeBody: false },
      });
      expect(next.isError).not.toBe(true);
      expect(next.structuredContent).toMatchObject({
        objects: [{ object: { id: "b" } }],
        page: { offset: 1, limit: 1, hasMore: true },
        observation: { reused: true },
      });
      expect(JSON.stringify(next)).not.toContain("Private fixture body");
      const bad = await client.callTool({ name: "entry_list", arguments: { cursor, offset: 0 } });
      expect(bad.isError).toBe(true);
      expect(JSON.stringify(bad)).toContain("CURSOR_MISMATCH");
    },
    definitions,
    createMcpServer,
  );
});

test("a legacy facade rejects cursor requests instead of silently reading a different page", async () => {
  await withObjectFieldsClient(
    async ({ client }) => {
      const response = await client.callTool({
        name: "entry_list",
        arguments: { cursor: "opaque-continuation" },
      });
      expect(response.isError).toBe(true);
      expect(JSON.stringify(response)).toContain("UNSUPPORTED_CAPABILITY");
      const fresh = await client.callTool({ name: "entry_list", arguments: {} });
      expect(fresh.isError).not.toBe(true);
      expect(fresh.structuredContent).toMatchObject({ objects: [], total: 0 });
    },
    definitions,
    (framework) =>
      createMcpServer(
        new Proxy(framework, {
          get(target, key) {
            if (key === "listPagination") return undefined;
            if (key === "list") return async () => ({ objects: [], total: 0 });
            const value = Reflect.get(target, key);
            return typeof value === "function" ? value.bind(target) : value;
          },
        }) as ObjectFacade,
      ),
  );
});
