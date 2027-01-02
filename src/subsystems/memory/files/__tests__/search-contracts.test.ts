import { describe, expect, test } from "bun:test";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { withObjectFieldsClient } from "../../../../../test/helpers/object-fields-fixture.ts";
import type { EmbeddingProvider } from "../../../../lib/types.ts";
import { coreDefinitions } from "../../../../registry.ts";
import { parseMemoryFilesConfig } from "../config.ts";
import { MemoryFilesService } from "../service.ts";

const raw = (id: string, extra = "") => `---
id: ${id}
title: needle
category: lessons
status: active
${extra}---
needle
`;

const files = {
  "lessons/z-valid.md": raw("PM-VALID"),
  "lessons/a-missing-id.md": raw("PM-MISSING").replace("id: PM-MISSING\n", ""),
  "queue/a-plain.md": "# needle\nA working note.\n",
  "queue/b-tagged.md": raw("PM-NOTE"),
  "lessons/c-duplicate.md": raw("PM-DUPLICATE"),
  "lessons/d-duplicate.md": raw("PM-DUPLICATE"),
  "lessons/e-broken.md": "---\nid: [SOURCE_QUOTATION_MUST_NOT_BECOME_AN_ISSUE\n---\nneedle\n",
  "lessons/f-category.md": raw("PM-CATEGORY").replace("category: lessons", "category: unknown"),
  "lessons/g-category.md": raw("PM-NO-CATEGORY").replace("category: lessons\n", ""),
};

async function writeSources(root: string, contents = files): Promise<void> {
  for (const [relative, content] of Object.entries(contents)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "memory-search-contract-"));
  const config = parseMemoryFilesConfig({ enabled: true }, directory);
  await writeSources(config.root);
  let providerCalls = 0;
  const provider: EmbeddingProvider = {
    dimensions: 64,
    fingerprint: "memory-contract-v1",
    async embed(texts) {
      providerCalls += 1;
      return texts.map(() => Float32Array.from({ length: 64 }, (_, index) => Number(index === 0)));
    },
    async close() {},
  };
  const options = {
    projectRoot: directory,
    embeddings: { provider: "disabled" as const },
    chunking: { size: 1200, overlap: 0.1 },
    search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
  };
  const service = new MemoryFilesService(config, { ...options, embeddingProvider: provider });
  const strict = new MemoryFilesService(config, { ...options, strictReadOnly: true });
  return {
    directory,
    config,
    service,
    strict,
    providerCalls: () => providerCalls,
    async cleanup() {
      await service.close();
      await strict.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

describe("memory document filtering and observations", () => {
  test("an incomplete refresh cannot make retained duplicate identities eligible", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "memory-partial-duplicates-"));
    const config = parseMemoryFilesConfig({ enabled: true }, directory);
    const options = {
      projectRoot: directory,
      embeddings: { provider: "disabled" as const },
      chunking: { size: 1200, overlap: 0.1 },
      search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
    };
    const complete = new MemoryFilesService(config, options);
    const limited = new MemoryFilesService({ ...config, maxScanFiles: 1 }, options);
    try {
      for (const name of ["a", "b"]) {
        const target = path.join(config.root, `lessons/${name}.md`);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, raw("PM-DUPLICATE"));
      }
      await complete.refreshIndex({});
      await complete.close();
      expect(await limited.refreshIndex({})).toMatchObject({
        complete: false,
        ambiguousIds: ["PM-DUPLICATE"],
      });
      expect((await limited.list({ recordsOnly: true })).records).toEqual([]);
      expect((await limited.search({ query: "needle", recordsOnly: true })).hits).toEqual([]);
      expect(await limited.indexStatus()).toMatchObject({
        documentCounts: { total: 2, records: 0, ambiguous: 2 },
        searchReadiness: { lexical: { sourceComplete: false, state: "incomplete-observation" } },
      });
    } finally {
      await complete.close();
      await limited.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("records-only filters before paging and agrees for strict and cached lists", async () => {
    const handle = await fixture();
    try {
      const source = await handle.strict.list({ limit: 100 });
      await expect(access(handle.config.cachePath)).rejects.toMatchObject({ code: "ENOENT" });
      await handle.service.refreshIndex({});
      const cached = await handle.service.list({ limit: 100 });
      expect(cached.records).toEqual(source.records);
      expect(source.records).toHaveLength(9);
      expect(source.records.filter((item) => item.ambiguous)).toHaveLength(2);
      expect(source.records.find((item) => item.id === "PM-NOTE")).toMatchObject({
        status: "active",
        documentKind: "note",
        valid: true,
      });
      expect(source.records.find((item) => item.path.endsWith("a-missing-id.md"))).toMatchObject({
        status: "active",
        valid: false,
        issues: expect.arrayContaining([expect.objectContaining({ code: "MISSING_ID" })]),
      });
      for (const service of [handle.strict, handle.service]) {
        expect(await service.context({ id: "PM-NOTE" })).toMatchObject({
          records: [expect.objectContaining({ documentKind: "note", note: true, valid: true })],
        });
        const first = await service.list({ recordsOnly: true, statuses: ["active"], limit: 1 });
        expect(first.total).toBe(1);
        expect(first.records.map((record) => record.id)).toEqual(["PM-VALID"]);
        // SUB-04: mixed-case filters behave identically on strict and indexed paths.
        const mixed = await service.list({ recordsOnly: true, statuses: ["ACTIVE"], limit: 1 });
        expect(mixed.total).toBe(1);
        expect(mixed.records.map((record) => record.id)).toEqual(["PM-VALID"]);
        expect((await service.list({ recordsOnly: true, limit: 1, offset: 1 })).records).toEqual(
          [],
        );
      }
    } finally {
      await handle.cleanup();
    }
  });

  test("lexical and semantic legs apply record eligibility before limits and return safe issues", async () => {
    const handle = await fixture();
    try {
      await handle.service.refreshIndex({ withEmbeddings: true });
      const broad = await handle.service.search({ query: "needle", limit: 50 });
      expect(broad.hits).toHaveLength(9);
      const active = await handle.service.search({
        query: "needle",
        statuses: ["active"],
        limit: 50,
      });
      expect(active.hits).toHaveLength(7);
      expect(active.hits.some((hit) => hit.valid === false)).toBe(true);
      expect(active.hits.some((hit) => hit.id === "PM-NOTE")).toBe(true);
      for (const hit of broad.hits) {
        const issues = hit.issues as { code: string; message: string }[];
        expect(issues.length).toBeLessThanOrEqual(8);
        expect(JSON.stringify(issues)).not.toContain("SOURCE_QUOTATION");
        if (hit.ambiguous) expect(issues.some((issue) => issue.code === "AMBIGUOUS_ID")).toBe(true);
        if (!hit.valid) expect(issues.length).toBeGreaterThan(0);
      }
      for (const mode of ["fulltext", "semantic", "hybrid"] as const) {
        const filtered = await handle.service.search({
          query: "needle",
          mode,
          recordsOnly: true,
          limit: 1,
        });
        expect(filtered.hits.map((hit) => hit.id)).toEqual(["PM-VALID"]);
        expect(filtered.hits[0]).toMatchObject({
          documentKind: "record",
          valid: true,
          ambiguous: false,
          issues: [],
        });
      }
      await writeFile(path.join(handle.config.root, "lessons/z-valid.md"), "changed source");
      const stale = await handle.service.search({ query: "needle", recordsOnly: true });
      expect(stale.hits).toEqual([]);
      expect(stale.staleDropped).toBe(1);
    } finally {
      await handle.cleanup();
    }
  });

  test("search distinguishes missing vectors from a working search with no matching documents", async () => {
    const handle = await fixture();
    try {
      await handle.service.refreshIndex({});
      await expect(
        handle.service.search({ query: "needle", mode: "semantic" }),
      ).rejects.toMatchObject({
        code: "CAPABILITY_UNAVAILABLE",
        details: {
          reason: "EMBEDDING_COVERAGE_MISSING",
          recovery: { tool: "memory_files_refresh", arguments: { embeddings: true } },
        },
      });
      expect(
        await handle.service.search({
          query: "needle",
          mode: "hybrid",
          allowLexicalFallback: true,
        }),
      ).toMatchObject({
        effectiveMode: "fulltext",
        degraded: true,
        degradedReason: "EMBEDDING_COVERAGE_MISSING",
        recovery: { tool: "memory_files_refresh", arguments: { embeddings: true } },
        hits: expect.arrayContaining([expect.objectContaining({ id: "PM-VALID" })]),
      });
      expect(handle.providerCalls()).toBe(0);
      await handle.service.refreshIndex({ withEmbeddings: true });
      expect(
        await handle.service.search({ query: "needle", mode: "semantic", categories: ["testing"] }),
      ).toMatchObject({
        effectiveMode: "semantic",
        degraded: false,
        hits: [],
      });
    } finally {
      await handle.cleanup();
    }
  });

  test("health separates searchable documents, valid records and verified embedding coverage", async () => {
    const handle = await fixture();
    try {
      await handle.service.refreshIndex({});
      const before = await handle.service.indexStatus();
      expect(handle.providerCalls()).toBe(0);
      expect(before).toMatchObject({
        documents: 2,
        embedded: 0,
        pendingEmbeddings: 2,
        issues: 0,
        documentCountsScope: "cached-documents",
        documentCounts: {
          total: 9,
          records: 1,
          notes: 6,
          invalid: 5,
          ambiguous: 2,
          embeddingEligible: 2,
        },
        searchReadiness: {
          lexical: { available: true, state: "indexed", indexedDocuments: 9, sourceComplete: true },
          semantic: {
            providerState: "ready",
            inferenceAssessed: false,
            coverage: {
              validated: true,
              eligibleDocuments: 2,
              coveredDocuments: 0,
              missingDocuments: 2,
              state: "missing",
            },
          },
        },
      });
      await handle.service.refreshIndex({ withEmbeddings: true });
      const calls = handle.providerCalls();
      expect(calls).toBeGreaterThan(0);
      expect(await handle.service.indexStatus()).toMatchObject({
        searchReadiness: {
          semantic: { coverage: { coveredDocuments: 2, missingDocuments: 0, state: "complete" } },
        },
      });
      expect(handle.providerCalls()).toBe(calls);
      // A missing fingerprint must count as uncovered, even if old checksum/chunk metadata remains.
      const cache = await handle.service.cacheFor();
      cache.queryRows(
        "UPDATE memory_files SET embedding_fingerprint = NULL WHERE entry_id = ? RETURNING document_key",
        ["PM-VALID"],
      );
      expect(await handle.service.indexStatus()).toMatchObject({
        pendingEmbeddings: 1,
        searchReadiness: {
          semantic: { coverage: { coveredDocuments: 1, missingDocuments: 1, state: "partial" } },
        },
      });
      expect(await handle.strict.indexStatus()).toMatchObject({
        documentCountsScope: "source-observation",
        discovered: 9,
        searchReadiness: {
          lexical: { available: false, state: "disabled-by-profile", indexedDocuments: null },
          semantic: {
            providerState: "disabled",
            disabledByProfile: true,
            coverage: { validated: false, coveredDocuments: null, missingDocuments: null },
          },
        },
      });
    } finally {
      await handle.cleanup();
    }
  });

  test("empty memory list and context do not require an initial refresh", async () => {
    await withObjectFieldsClient(
      async ({ client }) => {
        for (const name of ["memory_files_list", "memory_files_context"]) {
          const result = await client.callTool({ name, arguments: {} });
          expect(result.isError).not.toBe(true);
          expect(result.structuredContent).toMatchObject({ records: [] });
        }
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true } } },
    );
  });

  test("MCP exposes the filter and diagnostic/readiness contract", async () => {
    await withObjectFieldsClient(
      async ({ client, directory }) => {
        await writeSources(path.join(directory, ".local/.memory"));
        for (const [name, args] of [
          ["memory_files_list", {}],
          ["memory_files_context", {}],
          ["memory_files_search", { query: "needle" }],
        ] as const) {
          const cold = await client.callTool({ name, arguments: args });
          expect(cold.isError).toBe(true);
          expect(cold.structuredContent).toMatchObject({
            error: {
              code: "CAPABILITY_UNAVAILABLE",
              details: {
                reason: "FILE_INDEX_NOT_READY",
                recovery: { tool: "memory_files_refresh", arguments: {} },
              },
            },
          });
        }
        expect(
          (await client.callTool({ name: "memory_files_refresh", arguments: {} })).isError,
        ).not.toBe(true);
        for (const [name, args] of [
          ["memory_files_list", { recordsOnly: true, limit: 1 }],
          ["memory_files_search", { recordsOnly: true, query: "needle", limit: 1 }],
        ] as const) {
          const result = await client.callTool({ name, arguments: args });
          expect(result.isError).not.toBe(true);
          const content = result.structuredContent as {
            records?: { id: string }[];
            hits?: { id: string }[];
          };
          expect((content.records ?? content.hits)?.map((item) => item.id)).toEqual(["PM-VALID"]);
        }
        const status = await client.callTool({ name: "memory_files_index_status", arguments: {} });
        expect(status.structuredContent).toMatchObject({
          documentCounts: { total: 9, records: 1 },
          searchReadiness: {
            semantic: {
              providerState: "disabled",
              inferenceAssessed: false,
              coverage: { validated: false, coveredDocuments: null, missingDocuments: null },
            },
          },
        });
      },
      coreDefinitions,
      undefined,
      { config: { memoryFiles: { enabled: true } } },
    );
  });
});
