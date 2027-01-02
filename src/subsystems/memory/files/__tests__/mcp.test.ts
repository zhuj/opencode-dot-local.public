import { describe, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { withObjectFieldsClient } from "../../../../../test/helpers/object-fields-fixture.ts";
import { createMcpServer } from "../../../../mcp.ts";
import { coreDefinitions } from "../../../../registry.ts";
import { describeWorkflowCapabilities } from "../../../workflows/workflow-capabilities.ts";

describe("memory-files MCP contracts", () => {
  test("bounded refresh reports that it preserved the previous routing index", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        for (const name of ["alpha", "beta"]) {
          const created = await client.callTool({
            name: "memory_files_create",
            arguments: { path: `lessons/${name}`, title: name, summary: `Learn from ${name}.` },
          });
          expect(created.isError).not.toBe(true);
        }
        const file = path.join(directory, ".local/.memory/lessons/index.md");
        const previous = [
          "# Lessons",
          "<!-- project-memory:entries:start -->",
          "- [alpha](alpha.md)",
          "- [beta](beta.md)",
          "<!-- project-memory:entries:end -->",
          "",
        ].join("\n");
        await writeFile(file, previous);
        const result = await client.callTool({ name: "memory_files_refresh", arguments: {} });
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({
          indexRefreshed: false,
          cache: { complete: false },
        });
        expect(await readFile(file, "utf8")).toBe(previous);
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true, maxScanFiles: 1 } } },
    );
  });

  test("file backend capabilities stay with their server when a facade is shared", async () => {
    await withObjectFieldsClient(
      async ({ framework, directory }) => {
        const first = createMcpServer(
          framework,
          { name: "first-file-host", version: "1" },
          { projectRoot: directory },
        );
        const otherRoot = path.join(directory, "other");
        const other = createMcpServer(
          framework,
          { name: "other-file-host", version: "1" },
          { projectRoot: otherRoot, strictReadOnly: true },
        );
        const firstClient = new Client(
          { name: "first-file-client", version: "1" },
          { versionNegotiation: { mode: "auto" } },
        );
        const otherClient = new Client(
          { name: "other-file-client", version: "1" },
          { versionNegotiation: { mode: "auto" } },
        );
        const [firstClientTransport, firstServerTransport] = InMemoryTransport.createLinkedPair();
        const [otherClientTransport, otherServerTransport] = InMemoryTransport.createLinkedPair();
        try {
          await first.connect(firstServerTransport);
          await firstClient.connect(firstClientTransport);
          await other.connect(otherServerTransport);
          await otherClient.connect(otherClientTransport);
          const capability = await firstClient.callTool({
            name: "dot_local_capabilities",
            arguments: { detail: "full" },
          });
          expect(capability.structuredContent).toMatchObject({
            fileBackends: {
              memory: { sourceRoot: path.join(directory, ".local/.memory"), sourceMutation: true },
              progress: {
                sourceRoot: path.join(directory, ".local/.progress"),
                indexedSearch: true,
              },
            },
          });
          const otherCapability = describeWorkflowCapabilities(framework, other);
          expect(otherCapability).toMatchObject({
            fileBackends: {
              memory: { sourceRoot: path.join(otherRoot, ".local/.memory"), sourceMutation: false },
              progress: {
                sourceRoot: path.join(otherRoot, ".local/.progress"),
                indexedSearch: false,
              },
            },
          });
          for (const [client, report, available] of [
            [firstClient, capability.structuredContent, true],
            [otherClient, otherCapability, false],
          ] as const) {
            const names = (await client.listTools()).tools.map((tool) => tool.name);
            const operations = (report as { operations: { name: string; available: boolean }[] })
              .operations;
            for (const name of [
              "memory_files_search",
              "memory_files_create",
              "progress_files_refresh",
            ]) {
              expect(names.includes(name)).toBe(available);
              expect(operations.find((operation) => operation.name === name)?.available).toBe(
                available,
              );
            }
          }
        } finally {
          await firstClient.close();
          await otherClient.close();
          await first.close();
          await other.close();
        }
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true }, progressFiles: { enabled: true } } },
    );
  });

  test("every registered file tool is covered by the canonical skill reference", async () => {
    const reference = await readFile(
      new URL(
        "../../../../../skills/dot-local/dot-local/references/file-adapters.md",
        import.meta.url,
      ),
      "utf8",
    );
    await withObjectFieldsClient(
      async ({ client }) => {
        const tools = (await client.listTools()).tools.filter((tool) =>
          /^(memory|progress)_files_/.test(tool.name),
        );
        expect(tools.length).toBeGreaterThan(0);
        for (const tool of tools) expect(reference).toContain(tool.name);
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true }, progressFiles: { enabled: true } } },
    );
  });
  test("the narrow host supports create, refresh, read, list and fulltext without a provider", async () => {
    await withObjectFieldsClient(
      async ({ client }) => {
        const created = await client.callTool({
          name: "memory_files_create",
          arguments: {
            path: "lessons/contract.md",
            title: "Contract roundtrip",
            summary: "Usable defaults.",
          },
        });
        expect(created.isError).not.toBe(true);
        const id = (created.structuredContent as { id: string }).id;
        expect(id).toMatch(/^PM-LESSONS-/);
        const refreshed = await client.callTool({ name: "memory_files_refresh", arguments: {} });
        expect(refreshed.isError).not.toBe(true);
        const read = await client.callTool({ name: "memory_files_read", arguments: { id } });
        expect(read.structuredContent).toMatchObject({ id, path: "lessons/contract.md" });
        const listed = await client.callTool({ name: "memory_files_list", arguments: {} });
        expect(listed.structuredContent).toMatchObject({ total: 1, limit: 20, offset: 0 });
        const search = await client.callTool({
          name: "memory_files_search",
          arguments: { query: "roundtrip" },
        });
        expect(search.isError).not.toBe(true);
        expect(search.structuredContent).toMatchObject({ effectiveMode: "fulltext" });
        const capability = await client.callTool({ name: "dot_local_capabilities", arguments: {} });
        expect(capability.structuredContent).toMatchObject({
          fileBackends: { memory: { enabled: true, sourceMutation: true } },
        });
        const legacy = await client.callTool({ name: "structree_capabilities", arguments: {} });
        expect(legacy.structuredContent).toMatchObject({
          fileBackends: { memory: { enabled: true, sourceMutation: true } },
          operations: expect.any(Array),
        });
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true } } },
    );
  });

  test("strict hosts report absent storage and omit unusable search and mutation tools", async () => {
    await withObjectFieldsClient(
      async ({ client }) => {
        const names = (await client.listTools()).tools.map((tool) => tool.name);
        expect(names).toContain("memory_files_read");
        for (const name of [
          "memory_files_search",
          "memory_files_create",
          "memory_files_refresh",
          "memory_files_start",
        ])
          expect(names).not.toContain(name);
        const status = await client.callTool({ name: "memory_files_index_status", arguments: {} });
        expect(status.structuredContent).toMatchObject({ present: false, strictReadOnly: true });
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true } }, strictReadOnly: true },
    );
  });
});
