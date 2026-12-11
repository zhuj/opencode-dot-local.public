import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  evidence,
  fieldsObject,
  timestamp,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";

const requirements = { scope: "Offline draft editing", status: "proposed" };
const body = "## Requirements\n\nREQ-1: Preserve drafts while disconnected.\n";
const object = () =>
  fieldsObject("prr", {
    id: "offline-requirements",
    requirements,
    relations: { project: "editor", partOf: null, dependsOn: [] },
  });

test("PRR MCP tools expose their schema and preserve requirements through common-field updates", async () => {
  await withObjectFieldsClient(
    async ({ framework, client }) => {
      const tools = (await client.listTools()).tools;
      expect(
        tools
          .filter((tool) => tool.name.startsWith("prr_"))
          .map((tool) => tool.name)
          .sort(),
      ).toEqual(["prr_create", "prr_delete", "prr_get", "prr_list", "prr_update"]);
      const definitions = await client.callTool({
        name: "objects_definitions",
        arguments: { type: "prr" },
      });
      expect(definitions.isError).not.toBe(true);
      expect(definitions.structuredContent).toHaveProperty("definitions.length", 1);
      expect(definitions.structuredContent).toHaveProperty("definitions.0.directory", "prrs");
      expect(definitions.structuredContent).toHaveProperty(
        "definitions.0.schema.properties.requirements.allOf.0.then.required",
        ["acceptedAt", "source"],
      );
      await framework.create("project", fieldsObject("project", { id: "editor" }));
      const created = await client.callTool({
        name: "prr_create",
        arguments: { object: object(), body },
      });
      expect(created.isError).not.toBe(true);
      expect(created.structuredContent).toHaveProperty("object.requirements", requirements);
      const stored = await framework.get("prr", "offline-requirements");
      const fetched = await client.callTool({
        name: "prr_get",
        arguments: { id: stored.object.id },
      });
      expect(fetched.isError).not.toBe(true);
      expect(fetched.structuredContent).toHaveProperty("checksum", stored.checksum);
      expect(fetched.structuredContent).toHaveProperty("body", body);
      const listed = await client.callTool({ name: "prr_list", arguments: {} });
      expect(listed.isError).not.toBe(true);
      expect(listed.structuredContent).toHaveProperty("total", 1);
      expect(listed.structuredContent).toHaveProperty("objects.0.object.id", stored.object.id);
      const updated = await client.callTool({
        name: "objects_fields_update",
        arguments: {
          type: "prr",
          id: stored.object.id,
          expectedChecksum: stored.checksum,
          updatedAt: "2026-11-09T10:00:00Z",
          evidences: [evidence],
        },
      });
      expect(updated.isError).not.toBe(true);
      expect(updated.structuredContent).toHaveProperty("object.requirements", requirements);
      expect(updated.structuredContent).toHaveProperty("object.evidences", [evidence]);
      expect(updated.structuredContent).toHaveProperty("body", body);
      const current = await framework.get("prr", stored.object.id);
      expect(current.object).toHaveProperty("requirements", requirements);
      expect(current.body).toBe(body);
      expect(current.checksum).not.toBe(stored.checksum);
    },
    undefined,
    undefined,
    { checksumGuard: true },
  );
});

test("PRR acceptance remains validated through MCP input repair and guarded against stale updates", async () => {
  await withObjectFieldsClient(
    async ({ framework, client }) => {
      expect(framework.config.mcp.inputRepair.enabled).toBe(true);
      const created = await client.callTool({
        name: "prr_create",
        arguments: { object: object(), body },
      });
      expect(created.isError).not.toBe(true);
      const stored = await framework.get("prr", "offline-requirements");
      const filename = path.join(framework.config.root, stored.path);
      const original = await readFile(filename, "utf8");
      const accepted = {
        ...requirements,
        status: "accepted",
        acceptedAt: timestamp,
        source: { root: "project", path: "reviews/offline-acceptance.md" },
      };
      for (const incomplete of [
        { ...requirements, status: "accepted" },
        { ...requirements, status: "accepted", acceptedAt: timestamp },
        { ...requirements, status: "accepted", source: accepted.source },
      ]) {
        const rejected = await client.callTool({
          name: "prr_update",
          arguments: {
            id: stored.object.id,
            object: { ...object(), requirements: incomplete },
            body,
            expectedChecksum: stored.checksum,
          },
        });
        expect(rejected.isError).toBe(true);
        expect(await readFile(filename, "utf8")).toBe(original);
      }
      const updated = await client.callTool({
        name: "prr_update",
        arguments: {
          id: stored.object.id,
          object: { ...object(), requirements: accepted },
          body,
          expected_checksum: stored.checksum,
        },
      });
      expect(updated.isError).not.toBe(true);
      expect(updated._meta).toHaveProperty("object-mcp/input-repair.repairs");
      expect(updated.structuredContent).toHaveProperty("object.requirements", accepted);
      const acceptedSource = await framework.get("prr", stored.object.id);
      expect(acceptedSource.checksum).not.toBe(stored.checksum);
      const acceptedBytes = await readFile(filename, "utf8");
      const stale = await client.callTool({
        name: "prr_update",
        arguments: {
          id: stored.object.id,
          object: { ...object(), requirements: accepted, title: "Stale overwrite" },
          body: "Stale replacement body",
          expectedChecksum: stored.checksum,
        },
      });
      expect(stale.isError).toBe(true);
      expect(stale.structuredContent).toHaveProperty("error.code", "CHECKSUM_CONFLICT");
      expect(await readFile(filename, "utf8")).toBe(acceptedBytes);
    },
    undefined,
    undefined,
    { checksumGuard: true },
  );
});
