import { describe, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expectSemanticReadTools } from "../../../../../test/helpers/mcp-inventory.ts";
import { withObjectFieldsClient } from "../../../../../test/helpers/object-fields-fixture.ts";
import { coreDefinitions } from "../../../../registry.ts";

const PROJECT_CONFIG = { progressFiles: { enabled: true } } as const;

const progressToolNames = [
  "progress_files_list",
  "progress_files_read",
  "progress_files_context",
  "progress_files_search",
  "progress_files_index_status",
  "progress_files_refresh",
  "progress_files_start",
  "progress_files_create",
  "progress_files_transition",
  "progress_files_interview",
  "progress_files_doctor",
  "progress_files_repair_preview",
  "progress_files_repair_apply",
] as const;

describe("progress-files tool surface", () => {
  test("tools are absent by default and present when the application enables progressFiles", async () => {
    await withObjectFieldsClient(async ({ client }) => {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      for (const tool of progressToolNames) expect(names).not.toContain(tool);
    }, coreDefinitions);
    await withObjectFieldsClient(
      async ({ client }) => {
        const names = (await client.listTools()).tools.map((tool) => tool.name);
        for (const tool of progressToolNames) expect(names).toContain(tool);
        expect(names).toHaveLength(259 + progressToolNames.length);
        expectSemanticReadTools(names);
        expect(names).toContain("objects_get");
        expect(names).toContain("objects_list");
        expect(names).toContain("objects_resolve_reference");
        expect(names).toContain("objects_trace");
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG },
    );
  });

  test("start → create → read → search → transition round trip through the MCP surface", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        const started = await client.callTool({ name: "progress_files_start", arguments: {} });
        expect(started.structuredContent).toMatchObject({ created: true });
        const created = await client.callTool({
          name: "progress_files_create",
          arguments: {
            path: "backend/gateway/checkout",
            title: "Checkout gateway",
            priority: "high",
            phase: "Phase 1",
          },
        });
        const createdId = (created.structuredContent as { id: string }).id;
        expect(createdId).toMatch(/^PG-/);
        const recordPath = (created.structuredContent as { path: string }).path;
        expect(recordPath.startsWith("backend/gateway/")).toBe(true);
        // Filesystem is the source of truth: the record exists on disk.
        const bytes = await readFile(path.join(directory, ".local/.progress", recordPath), "utf8");
        expect(bytes).toContain(`id: ${createdId}`);
        const indexed = await client.callTool({
          name: "progress_files_refresh",
          arguments: {},
        });
        expect(indexed.structuredContent).toMatchObject({ complete: true });
        const readBack = await client.callTool({
          name: "progress_files_read",
          arguments: { id: createdId },
        });
        expect(readBack.structuredContent).toMatchObject({
          id: createdId,
          path: recordPath,
        });
        const search = await client.callTool({
          name: "progress_files_search",
          arguments: { query: "checkout gateway", limit: 5 },
        });
        expect(search.structuredContent).toMatchObject({ effectiveMode: "fulltext" });
        const hits = (search.structuredContent as { hits?: { id?: string }[] }).hits ?? [];
        expect(hits.some((hit) => hit.id === createdId)).toBe(true);
        const listed = await client.callTool({
          name: "progress_files_list",
          arguments: { priorities: ["high"] },
        });
        expect(
          ((listed.structuredContent as { records: { id: string }[] }).records ?? []).some(
            (record) => record.id === createdId,
          ),
        ).toBe(true);
        const transitioned = await client.callTool({
          name: "progress_files_transition",
          arguments: {
            id: createdId,
            from: "active",
            to: "blocked",
            note: "Waiting on the reviewer",
          },
        });
        expect(transitioned.structuredContent).toMatchObject({ state: "transitioned" });
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG },
    );
  });

  test("direct filesystem edits are revalidated: managed reads drop stale content", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        const created = await client.callTool({
          name: "progress_files_create",
          arguments: { path: "scratch", title: "Direct edit target" },
        });
        const recordPath = (created.structuredContent as { path: string }).path;
        await client.callTool({ name: "progress_files_refresh", arguments: {} });
        const before = await client.callTool({
          name: "progress_files_read",
          arguments: { path: recordPath },
        });
        const beforeChecksum = (before.structuredContent as { checksum: string }).checksum;
        // Direct filesystem edit while the client contract freezes checksum.
        const absolute = path.join(directory, ".local/.progress", recordPath);
        const current = await readFile(absolute, "utf8");
        await writeFile(absolute, current.replace("status: active", "status: blocked"));
        const refused = await client.callTool({
          name: "progress_files_read",
          arguments: { path: recordPath, expectedChecksum: beforeChecksum },
        });
        expect(refused.structuredContent).toMatchObject({
          error: { code: "STALE_STATE" },
        });
        const refreshed = await client.callTool({
          name: "progress_files_refresh",
          arguments: {},
        });
        expect(refreshed.structuredContent).toMatchObject({ complete: true });
        const search = await client.callTool({
          name: "progress_files_search",
          arguments: { query: "Direct edit target", limit: 5 },
        });
        const hits = (search.structuredContent as { hits?: { id?: string }[] }).hits ?? [];
        expect(hits.some((hit) => hit.id !== undefined)).toBe(true);
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG },
    );
  });

  test("strict-read-only registers readers but disables the cache, refresh and writers", async () => {
    await withObjectFieldsClient(
      async ({ client }) => {
        const names = (await client.listTools()).tools.map((tool) => tool.name);
        for (const name of [
          "progress_files_search",
          "progress_files_create",
          "progress_files_start",
          "progress_files_refresh",
        ])
          expect(names).not.toContain(name);
        const list = await client.callTool({
          name: "progress_files_list",
          arguments: {},
        });
        expect(list.structuredContent).toBeDefined();
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG, strictReadOnly: true },
    );
  });
});
