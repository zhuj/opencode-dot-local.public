import { describe, expect, test } from "bun:test";
import { access, mkdir, mkdtemp, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../../test/helpers/isolated-home.ts";
import { MemoryFilesCache } from "../memory/files/cache.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { memoryCreate } from "../memory/files/lifecycle.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { ProgressFilesCache } from "../progress/files/cache.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { progressCreate } from "../progress/files/lifecycle.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

const adapters = [
  {
    name: "memory",
    config: parseMemoryFilesConfig,
    Service: MemoryFilesService,
    Cache: MemoryFilesCache,
  },
  {
    name: "progress",
    config: parseProgressFilesConfig,
    Service: ProgressFilesService,
    Cache: ProgressFilesCache,
  },
] as const;

const record = (id: string, body: string, title = 'Quoted "title"') => `---
id: ${JSON.stringify(id)}
title: ${JSON.stringify(title)}
category: lessons
status: active
priority: medium
created: "2026-11-10T12:00:00.000Z"
updated: "2026-11-10T12:00:00.000Z"
summary: "Example"
tags: []
scope: []
confidence: high
---
${body}`;

for (const adapter of adapters) {
  const suite = `${adapter.name} file source reads and bounded context`;
  describe(suite, () => {
    const fixture = async (
      files: Readonly<Record<string, string>>,
      limits = {},
      strictReadOnly = true,
    ) => {
      const directory = await mkdtemp(path.join(tmpdir(), "file-services-"));
      const config = adapter.config({ root: `records/${adapter.name}`, ...limits }, directory);
      for (const [relative, content] of Object.entries(files)) {
        const absolute = path.join(config.root, relative);
        await mkdir(path.dirname(absolute), { recursive: true });
        await writeFile(absolute, content);
      }
      const service = new adapter.Service(config, {
        projectRoot: directory,
        embeddings: { provider: "disabled" },
        chunking: { size: 1200, overlap: 0.1 },
        search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
        strictReadOnly,
      });
      return {
        directory,
        config,
        service,
        cleanup: async () => {
          await service.close();
          await rm(directory, { recursive: true, force: true });
        },
      };
    };

    test("first fulltext search distinguishes an empty source from an unindexed record", async () => {
      const { config, service, cleanup } = await fixture({}, {}, false);
      try {
        await mkdir(config.root, { recursive: true });
        expect(await service.search({ query: "needle" })).toMatchObject({
          hits: [],
          indexState: "not-indexed",
          scanComplete: true,
          generation: 0,
        });
        await writeFile(path.join(config.root, "existing.md"), record("id", "needle"));
        await expect(service.search({ query: "needle" })).rejects.toMatchObject({
          details: { reason: "FILE_INDEX_NOT_READY" },
        });
      } finally {
        await cleanup();
      }
    });

    test("a newly created record is readable by ID without opening the search cache", async () => {
      const handle = await fixture({}, {}, false);
      try {
        const created =
          adapter.name === "memory"
            ? await memoryCreate(handle.config, {
                path: "lessons/current",
                title: "Current record",
                summary: "Created before an index exists.",
              })
            : await progressCreate(handle.config, { path: "current", title: "Current record" });
        const read = await handle.service.read({ id: created.id });
        expect(read).toMatchObject({ id: created.id, path: created.path, title: "Current record" });
        expect(await handle.service.context({ id: created.id })).toMatchObject({
          records: [expect.objectContaining({ id: created.id, checksum: read.checksum })],
        });
        await expect(access(handle.config.cachePath)).rejects.toMatchObject({ code: "ENOENT" });
        await expect(handle.service.search({ query: "Current" })).rejects.toMatchObject({
          details: { reason: "FILE_INDEX_NOT_READY" },
        });
      } finally {
        await handle.cleanup();
      }
    });

    test("a duplicate added after indexing is ambiguous for read and context", async () => {
      const handle = await fixture({ "lessons/a.md": record("DOC-1", "First") }, {}, false);
      try {
        await handle.service.refreshIndex({});
        await writeFile(
          path.join(handle.config.root, "lessons/b.md"),
          record("DOC-1", "Duplicate"),
        );
        const conflict = {
          code: "AMBIGUOUS_ID",
          details: { id: "DOC-1", matches: ["lessons/a.md", "lessons/b.md"] },
        };
        await expect(handle.service.read({ id: "DOC-1" })).rejects.toMatchObject(conflict);
        await expect(handle.service.context({ id: "DOC-1" })).rejects.toMatchObject(conflict);
      } finally {
        await handle.cleanup();
      }
    });

    test("path lookup tries Markdown only when the exact source is missing", async () => {
      const handle = await fixture({
        "lessons/a": record("DOC-EXACT", "Existing unsuffixed source"),
        "lessons/a.md": record("DOC-ALIAS", "Must not shadow the existing source"),
        "lessons/b.md": record("DOC-FALLBACK", "Discoverable Markdown"),
      });
      try {
        expect(await handle.service.read({ path: "lessons/a" })).toMatchObject({
          id: "DOC-EXACT",
          path: "lessons/a",
        });
        expect(await handle.service.read({ path: "lessons/b" })).toMatchObject({
          id: "DOC-FALLBACK",
          path: "lessons/b.md",
        });
      } finally {
        await handle.cleanup();
      }
    });

    test("read parses quoted YAML identifiers and preserves a literal replacement character", async () => {
      const raw = record("DOC-1", "intentional replacement character: �");
      const handle = await fixture({ "lessons/a.md": raw });
      try {
        const read = await handle.service.read({ path: "lessons/a.md" });
        expect(read.id).toBe("DOC-1");
        expect(read.title).toBe('Quoted "title"');
        expect(read.content).toBe(raw);
      } finally {
        await handle.cleanup();
      }
    });

    test("single-record context respects UTF-8 bytes and reports the configured source", async () => {
      const handle = await fixture({ "lessons/a.md": record("DOC-1", "界😀".repeat(300)) });
      try {
        const result = await handle.service.context({ id: "DOC-1", maxBytes: 317 });
        const records = result.records as { body: string; truncated: boolean }[];
        expect(records).toHaveLength(1);
        expect(Buffer.byteLength(records[0]!.body)).toBeLessThanOrEqual(317);
        expect(records[0]!.body).not.toContain("�");
        expect(records[0]!.truncated).toBe(true);
        expect(result.source).toBe(`records/${adapter.name}`);
      } finally {
        await handle.cleanup();
      }
    });

    test("context spends the emitted bytes so a large first record does not hide other work", async () => {
      const handle = await fixture({
        "lessons/a.md": record("DOC-1", "x".repeat(60_000)),
        "lessons/b.md": record("DOC-2", "Second record"),
        "lessons/c.md": record("DOC-3", "Third record"),
      });
      try {
        const result = await handle.service.context({ maxBytes: 20_000, maxRecords: 3 });
        const records = result.records as { body: string; truncated: boolean }[];
        expect(records).toHaveLength(3);
        expect(
          records.reduce((sum, item) => sum + Buffer.byteLength(item.body), 0),
        ).toBeLessThanOrEqual(20_000);
        expect(records[0]!.truncated).toBe(true);
        expect(result.omitted).toBe(0);
      } finally {
        await handle.cleanup();
      }
    });

    for (const bounds of [
      { maxRecords: 1, maxBytes: 65_536 },
      { maxRecords: 5, maxBytes: 100 },
    ]) {
      test(`context counts all omissions with ${JSON.stringify(bounds)}`, async () => {
        const files = Object.fromEntries(
          Array.from({ length: 5 }, (_, index) => [
            `lessons/${index}.md`,
            record(`DOC-${index}`, "Some body"),
          ]),
        );
        const handle = await fixture(files);
        try {
          const result = await handle.service.context(bounds);
          expect(result.records).toHaveLength(1);
          expect(result.totalMatched).toBe(5);
          expect(result.omitted).toBe(4);
        } finally {
          await handle.cleanup();
        }
      });
    }

    test("strict context preserves incomplete scan diagnostics", async () => {
      const handle = await fixture(
        {
          "lessons/a.md": record("DOC-1", "First"),
          "lessons/b.md": record("DOC-2", "Second"),
        },
        { maxScanFiles: 1 },
      );
      try {
        const result = await handle.service.context({});
        expect(result.scanComplete).toBe(false);
      } finally {
        await handle.cleanup();
      }
    });

    test("default context does not turn a missing status into active guidance", async () => {
      const handle = await fixture({
        "lessons/a.md": record("DOC-1", "Missing status").replace("status: active\n", ""),
      });
      try {
        const result = await handle.service.context({});
        expect(result.records).toHaveLength(0);
      } finally {
        await handle.cleanup();
      }
    });

    test("an incomplete source scan cannot establish a unique ID, while known paths stay readable", async () => {
      const handle = await fixture(
        {
          "lessons/a.md": record("DOC-duplicate", "First"),
          "lessons/b.md": record("DOC-duplicate", "Second"),
        },
        { maxScanFiles: 1 },
      );
      try {
        await expect(handle.service.read({ id: "DOC-duplicate" })).rejects.toMatchObject({
          code: "INCOMPLETE_SCAN",
        });
        const read = await handle.service.read({ path: "lessons/a.md" });
        expect(read.id).toBe("DOC-duplicate");
      } finally {
        await handle.cleanup();
      }
    });

    for (const previousComplete of [false, true]) {
      test(`a limited source scan rejects ID lookup despite cache history (past complete: ${previousComplete})`, async () => {
        const handle = await fixture({ "lessons/a.md": record("DOC-1", "First") });
        const weights = { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 };
        if (previousComplete) {
          const initial = new adapter.Cache(handle.config, "better-sqlite3", weights);
          try {
            expect((await initial.refresh({})).complete).toBe(true);
          } finally {
            initial.close();
          }
        }
        await writeFile(path.join(handle.config.root, "lessons/b.md"), record("DOC-2", "Second"));
        const config = { ...handle.config, maxScanFiles: 1 };
        const partial = new adapter.Cache(config, "better-sqlite3", weights);
        try {
          expect((await partial.refresh({})).complete).toBe(false);
        } finally {
          partial.close();
        }
        const service = new adapter.Service(config, {
          projectRoot: handle.directory,
          embeddings: { provider: "disabled" },
          chunking: { size: 1200, overlap: 0.1 },
          search: weights,
        });
        try {
          await expect(service.read({ id: "DOC-1" })).rejects.toMatchObject({
            code: "INCOMPLETE_SCAN",
          });
          expect((await service.read({ path: "lessons/a.md" })).id).toBe("DOC-1");
        } finally {
          await service.close();
          await handle.cleanup();
        }
      });
    }

    for (const operation of ["read", "context"] as const) {
      test(`${operation} by ID observes source identity changes without refreshing the cache`, async () => {
        const handle = await fixture({ "lessons/a.md": record("DOC-1", "Original") });
        const service = new adapter.Service(handle.config, {
          projectRoot: handle.directory,
          embeddings: { provider: "disabled" },
          chunking: { size: 1200, overlap: 0.1 },
          search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
        });
        try {
          expect((await service.refreshIndex({})).complete).toBe(true);
          await service[operation]({ id: " DOC-1 " });
          await writeFile(
            path.join(handle.config.root, "lessons/a.md"),
            record("DOC-2", "Replacement"),
          );
          await expect(service[operation]({ id: " DOC-1 " })).rejects.toMatchObject({
            code: "NOT_FOUND",
          });
          await service[operation]({ id: " DOC-2 " });
          const current = await service.read({ path: "lessons/a.md" });
          expect(current.id).toBe("DOC-2");
          expect(current.content).toContain("Replacement");
        } finally {
          await service.close();
          await handle.cleanup();
        }
      });
    }

    isolatedHomeTest(
      import.meta.path,
      { suite, name: "known-path reads and cached search reject a replaced source root" },
      async () => {
        const raw = record("DOC-1", "needle");
        const handle = await fixture({ "lessons/a.md": raw });
        const outside = await mkdtemp(path.join(tmpdir(), "file-services-outside-"));
        const cache = new adapter.Cache(handle.config, "better-sqlite3", {
          fulltextWeight: 1,
          semanticWeight: 1,
          rrfK: 60,
        });
        try {
          await cache.refresh({ withEmbeddings: false });
          await mkdir(path.join(outside, "lessons"));
          await writeFile(path.join(outside, "lessons/a.md"), raw);
          await rename(handle.config.root, `${handle.config.root}-original`);
          await symlink(outside, handle.config.root);
          await expect(handle.service.read({ path: "lessons/a.md" })).rejects.toMatchObject({
            code: "UNSAFE_PATH",
          });
          await expect(
            cache.search({ query: "needle", mode: "fulltext", limit: 10 }),
          ).rejects.toMatchObject({ code: "UNSAFE_PATH" });
        } finally {
          cache.close();
          await handle.cleanup();
          await rm(outside, { recursive: true, force: true });
        }
      },
    );

    test("context refuses to combine old metadata with a changed source excerpt", async () => {
      const handle = await fixture({ "lessons/a.md": record("DOC-1", "Before") });
      const changeAfterList = async <T>(result: Promise<T>): Promise<T> => {
        const listed = await result;
        await writeFile(path.join(handle.config.root, "lessons/a.md"), record("DOC-1", "After"));
        return listed;
      };
      const service = handle.service;
      if (service instanceof MemoryFilesService) {
        const list = service.list.bind(service);
        service.list = (request) => changeAfterList(list(request));
      } else {
        const list = service.list.bind(service);
        service.list = (request) => changeAfterList(list(request));
      }
      try {
        await expect(handle.service.context({})).rejects.toMatchObject({ code: "STALE_STATE" });
      } finally {
        await handle.cleanup();
      }
    });

    test("search revalidation respects a tighter configured file-size bound", async () => {
      const handle = await fixture({ "lessons/a.md": record("DOC-1", "needle ".repeat(100)) });
      const weights = { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 };
      const original = new adapter.Cache(handle.config, "better-sqlite3", weights);
      try {
        await original.refresh({ withEmbeddings: false });
      } finally {
        original.close();
      }
      const restricted = new adapter.Cache(
        { ...handle.config, maxFileBytes: 128 },
        "better-sqlite3",
        weights,
      );
      try {
        const result = await restricted.search({ query: "needle", mode: "fulltext", limit: 10 });
        expect(result.hits).toHaveLength(0);
        expect(result.staleDropped).toBe(1);
      } finally {
        restricted.close();
        await handle.cleanup();
      }
    });
  });
}
