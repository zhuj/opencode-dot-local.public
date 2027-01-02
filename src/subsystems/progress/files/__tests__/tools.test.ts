import { describe, expect, test } from "bun:test";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expectSemanticReadTools } from "../../../../../test/helpers/mcp-inventory.ts";
import { withObjectFieldsClient } from "../../../../../test/helpers/object-fields-fixture.ts";
import { withTmpDir } from "../../../../../test/helpers/write-receipt-fixture.ts";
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
    let baseline: string[] = [];
    await withObjectFieldsClient(async ({ client }) => {
      baseline = (await client.listTools()).tools.map((tool) => tool.name);
    }, coreDefinitions);
    for (const tool of progressToolNames) expect(baseline).not.toContain(tool);
    await withObjectFieldsClient(
      async ({ client }) => {
        const names = (await client.listTools()).tools.map((tool) => tool.name);
        expect(names.toSorted()).toEqual([...baseline, ...progressToolNames].sort());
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

  test("creates, edits, discovers and transitions a source-only record without Markdown routing", async () => {
    await withTmpDir("progress-source-only-", async (projectRoot) => {
      await withObjectFieldsClient(
        async ({ client }) => {
          const root = path.join(projectRoot, ".local/.progress");
          const created = await client.callTool({
            name: "progress_files_create",
            arguments: {
              path: "backend/gateway/checkout",
              title: "Gateway checkout",
              phase: "Validation",
              statusNote: "Run focused checks",
              routing: "source",
            },
          });
          const result = created.structuredContent;
          if (
            typeof result !== "object" ||
            result === null ||
            !("id" in result) ||
            typeof result.id !== "string" ||
            !("path" in result) ||
            typeof result.path !== "string"
          )
            throw new Error(JSON.stringify(created));
          const { id, path: relative } = result;

          const record = path.join(root, relative);
          for (const directory of [root, path.join(root, "backend"), path.dirname(record)]) {
            expect(await readdir(directory)).not.toContain("index.md");
          }
          const initial = await readFile(record, "utf8");
          expect(initial).toContain("**Phase:** Validation");
          expect(initial).toContain("**Status:** Run focused checks");
          await writeFile(
            record,
            initial.replace(
              "Record settled findings with source links and any limits.",
              "The route is source-backed.",
            ),
          );

          const active = await client.callTool({
            name: "progress_files_list",
            arguments: { mode: "source", statuses: ["active"] },
          });
          expect(active.structuredContent).toMatchObject({
            records: [{ id, path: relative, status: "active" }],
          });
          const transition = (from: string, to: string) =>
            client.callTool({
              name: "progress_files_transition",
              arguments: { id, from, to, note: "Verified source flow", routing: "source" },
            });
          expect((await transition("blocked", "completed")).structuredContent).toMatchObject({
            error: { code: "STALE_STATE" },
          });
          expect((await transition("active", "blocked")).structuredContent).toMatchObject({
            state: "transitioned",
            to: "blocked",
          });
          expect(await readdir(path.dirname(record))).toEqual([path.basename(record)]);

          const legacyIndex = path.join(path.dirname(record), "index.md");
          await writeFile(legacyIndex, "# Legacy index with no routing tables\n");
          expect((await transition("blocked", "completed")).structuredContent).toMatchObject({
            state: "transitioned",
            to: "completed",
          });
          const saved = await client.callTool({
            name: "progress_files_read",
            arguments: { id },
          });
          expect(saved.structuredContent).toMatchObject({
            id,
            path: relative,
            truncated: false,
            content: expect.stringMatching(/status: completed[\s\S]*The route is source-backed\./),
          });
          expect(await readFile(legacyIndex, "utf8")).toBe(
            "# Legacy index with no routing tables\n",
          );
        },
        coreDefinitions,
        undefined,
        { config: PROJECT_CONFIG, projectRoot },
      );
    });
  }, 60_000);

  test("list and context disclose a cold index before showing existing records", async () => {
    await withObjectFieldsClient(
      async ({ client }) => {
        const created = await client.callTool({
          name: "progress_files_create",
          arguments: { path: "cold-index", title: "Existing progress" },
        });
        expect(created.structuredContent).toMatchObject({ created: true });
        for (const name of ["progress_files_list", "progress_files_context"]) {
          const cold = await client.callTool({ name, arguments: { statuses: ["blocked"] } });
          expect(cold.isError).toBe(true);
          expect(cold.structuredContent).toMatchObject({
            error: {
              code: "CAPABILITY_UNAVAILABLE",
              details: {
                reason: "FILE_INDEX_NOT_READY",
                recovery: { tool: "progress_files_refresh", arguments: {} },
              },
            },
          });
        }
        await client.callTool({ name: "progress_files_refresh", arguments: {} });
        for (const name of ["progress_files_list", "progress_files_context"]) {
          const ready = await client.callTool({ name, arguments: {} });
          expect(ready.structuredContent).toMatchObject({
            records: [{ title: "Existing progress" }],
          });
        }
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG },
    );
  });

  for (const name of ["progress_files_list", "progress_files_context"]) {
    test(`${name} reports a complete empty observation before the index exists`, async () => {
      await withObjectFieldsClient(
        async ({ client, directory }) => {
          await mkdir(path.join(directory, ".local"), { recursive: true });
          const result = await client.callTool({ name, arguments: {} });
          expect(result.isError).not.toBe(true);
          expect(result.structuredContent).toMatchObject({
            mode: "source",
            indexState: "not-indexed",
            scanComplete: true,
            records: [],
          });
        },
        coreDefinitions,
        undefined,
        { config: PROJECT_CONFIG },
      );
    });
  }

  for (const strictReadOnly of [false, true]) {
    test(`explicit source list is bounded and read-only (strict=${strictReadOnly})`, async () => {
      await withObjectFieldsClient(
        async ({ client, directory }) => {
          const root = path.join(directory, ".local/.progress");
          await mkdir(root, { recursive: true });
          for (const [name, status] of [
            ["alpha", "active"],
            ["beta", "blocked"],
            ["gamma", "active"],
          ]) {
            await writeFile(
              path.join(root, `${name}.md`),
              `---
id: PG-${name}
title: ${name}
status: ${status}
tags: [release]
---

Fixture
`,
            );
          }
          const before = (
            await readdir(path.join(directory, ".local"), { recursive: true })
          ).sort();
          const result = await client.callTool({
            name: "progress_files_list",
            arguments: {
              mode: "source",
              statuses: ["active"],
              tags: ["release"],
              offset: 1,
              limit: 1,
            },
          });
          expect(result.isError).not.toBe(true);
          expect(result.structuredContent).toMatchObject({
            mode: "source",
            sourcePresent: true,
            scanComplete: true,
            scanTruncated: false,
            scanIssueCount: 0,
            total: 2,
            offset: 1,
            limit: 1,
            records: [{ id: "PG-gamma" }],
          });
          expect(result.structuredContent).not.toHaveProperty("generation");
          expect(
            (await readdir(path.join(directory, ".local"), { recursive: true })).sort(),
          ).toEqual(before);
        },
        coreDefinitions,
        undefined,
        { config: PROJECT_CONFIG, strictReadOnly },
      );
    });
  }

  test("explicit source list marks a bounded observation incomplete even when the filter yields nothing", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        const root = path.join(directory, ".local/.progress");
        await mkdir(root, { recursive: true });
        for (const name of ["first", "second"]) {
          await writeFile(
            path.join(root, `${name}.md`),
            `---
id: PG-${name}
status: blocked
---
`,
          );
        }
        const result = await client.callTool({
          name: "progress_files_list",
          arguments: { mode: "source", statuses: ["active"] },
        });
        expect(result.structuredContent).toMatchObject({
          mode: "source",
          sourcePresent: true,
          scanComplete: false,
          scanTruncated: true,
          scanIssueCount: 1,
          records: [],
          total: 0,
        });
        const indexed = await client.callTool({
          name: "progress_files_list",
          arguments: { statuses: ["active"] },
        });
        expect(indexed.structuredContent).toMatchObject({
          error: { details: { reason: "FILE_INDEX_NOT_READY" } },
        });
      },
      coreDefinitions,
      undefined,
      { config: { progressFiles: { ...PROJECT_CONFIG.progressFiles, maxScanFiles: 1 } } },
    );
  });

  test("create advertises the actual safe routing-cell constraints", async () => {
    await withObjectFieldsClient(
      async ({ client }) => {
        const create = (await client.listTools()).tools.find(
          ({ name }) => name === "progress_files_create",
        );
        for (const field of ["title", "phase", "statusNote"]) {
          const property = create?.inputSchema.properties?.[field];
          expect(property).toMatchObject({ type: "string", pattern: expect.any(String) });
          if (
            typeof property !== "object" ||
            property === null ||
            !("pattern" in property) ||
            typeof property.pattern !== "string"
          )
            throw new Error("Expected an advertised routing-cell pattern.");
          const pattern = new RegExp(property.pattern);
          expect(pattern.test(" Approved: plan, preview; review. ")).toBe(true);
          expect(pattern.test("Approved | preview")).toBe(false);
          expect(pattern.test("\nApproved")).toBe(false);
          expect(pattern.test("   ")).toBe(false);
          expect(pattern.test("x".repeat(120))).toBe(true);
          expect(pattern.test("x".repeat(121))).toBe(field === "title");
        }
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG },
    );
  });

  test("create accepts ordinary punctuation and the exact trimmed routing-cell length boundary", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        const boundary = "x".repeat(120);
        const punctuation = "Approved: plan, preview; review. (Ready!)";
        const result = await client.callTool({
          name: "progress_files_create",
          arguments: {
            path: "routing/topic",
            title: "Routing",
            phase: ` ${boundary} `,
            statusNote: punctuation,
          },
        });
        expect(result.structuredContent).toMatchObject({ created: true });
        const index = await readFile(
          path.join(directory, ".local/.progress/routing/index.md"),
          "utf8",
        );
        expect(index).toContain(`| ${boundary} | ${punctuation} |`);
      },
      coreDefinitions,
      undefined,
      { config: PROJECT_CONFIG },
    );
  });

  test("create identifies isolated cell violations without echoing values or publishing files or rows", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        const root = path.join(directory, ".local/.progress");
        const started = await client.callTool({ name: "progress_files_start", arguments: {} });
        expect(started.structuredContent).toMatchObject({ indexCreated: true });
        const indexPath = path.join(root, "index.md");
        const beforeBytes = await readFile(indexPath, "utf8");
        const beforeFiles = (await readdir(root, { recursive: true })).sort();
        const token = "fixture-private-value";
        const cases: readonly (readonly [
          field: "title" | "phase" | "statusNote",
          rule: string,
          value: string,
        ])[] = [
          ["phase", "maxLength", token.padEnd(121, "x")],
          ["statusNote", "maxLength", token.padEnd(121, "x")],
          ["phase", "noPipe", `${token}|next`],
          ["statusNote", "singleLine", `${token}\nnext`],
          ["phase", "singleLine", `\r\n${token}`],
          ["title", "singleLine", `${token}\u2028next`],
          ["statusNote", "nonblank", "   "],
        ];
        for (const [field, rule, value] of cases) {
          const result = await client.callTool({
            name: "progress_files_create",
            arguments: {
              path: "invalid/cell",
              title: "Routing",
              phase: "Phase one",
              statusNote: "Approved",
              [field]: value,
            },
          });
          expect(result.isError).toBe(true);
          expect(result.structuredContent).toMatchObject({
            error: { code: "INVALID_INPUT", details: { field, rule } },
          });
          expect(JSON.stringify(result)).not.toContain(token);
        }
        expect((await readdir(root, { recursive: true })).sort()).toEqual(beforeFiles);
        expect(await readFile(indexPath, "utf8")).toBe(beforeBytes);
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
