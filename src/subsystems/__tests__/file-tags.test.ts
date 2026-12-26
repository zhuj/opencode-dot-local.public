import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { EmbeddingProvider } from "../../lib/types.ts";
import { decodeFileTags, encodeFileTags } from "../file-tags.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

describe("decodeFileTags corruption (SUB-05)", () => {
  test("null decodes to no tags and valid encodings round-trip", () => {
    expect(decodeFileTags(null)).toEqual([]);
    expect(decodeFileTags(encodeFileTags(["Release Gate"], "abc"))).toEqual(["Release Gate"]);
  });

  test("malformed or misshapen projections throw an explicit CACHE_CORRUPT diagnostic", () => {
    for (const bad of [
      "{not json",
      JSON.stringify({ labels: "nope" }),
      JSON.stringify({ labels: [1] }),
      JSON.stringify([1, 2]),
    ]) {
      try {
        decodeFileTags(bad);
        throw new Error("expected decode to throw");
      } catch (error) {
        expect(error).toMatchObject({ code: "CACHE_CORRUPT" });
        expect((error as Error).message).toContain("refresh");
      }
    }
  });
});

const adapters = [
  { name: "memory", config: parseMemoryFilesConfig, Service: MemoryFilesService },
  { name: "progress", config: parseProgressFilesConfig, Service: ProgressFilesService },
] as const;

const records = [
  { id: "a", tags: ["release", "gate", "shared"] },
  { id: "b", tags: ["release gate"] },
  { id: "c", tags: ["release gated"] },
  { id: "d", tags: ["release  gate"] },
  { id: "e", tags: ["other"] },
  { id: "f", tags: [] },
  { id: "y", tags: ["Release Gate", "shared", "Release Gate", "  ÉCHO  ", "release gate"] },
  { id: "z", tags: ["release gate", "shared"] },
];

const authoredTags = ["Release Gate", "shared", "ÉCHO", "release gate"];

const testProvider: EmbeddingProvider = {
  dimensions: 64,
  fingerprint: "exact-file-tags-v1",
  async embed(texts) {
    return texts.map(() => Float32Array.from({ length: 64 }, (_, index) => Number(index === 0)));
  },
  async close() {},
};

async function fixture(adapter: (typeof adapters)[number]) {
  const project = await mkdtemp(path.join(tmpdir(), "exact-file-tags-"));
  const config = adapter.config({ root: "records", embeddings: true }, project);
  const folder = path.join(config.root, "lessons");
  await mkdir(folder, { recursive: true });
  for (const { id, tags } of records) {
    const title = id < "y" ? "needle needle needle" : "Tag control";
    const route = id === "a" ? '["routing"]' : "[]";
    await writeFile(
      path.join(folder, `${id}.md`),
      `---
id: ${id}
title: ${title}
status: active
category: lessons
priority: medium
tags: ${JSON.stringify(tags)}
scope: ${route}
related: ${route}
---
needle
`,
    );
  }
  const options = {
    projectRoot: project,
    embeddings: { provider: "disabled" as const },
    embeddingProvider: testProvider,
    chunking: { size: 1200, overlap: 0.1 },
    search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
  };
  const service = new adapter.Service(config, options);
  const strict = new adapter.Service(config, { ...options, strictReadOnly: true });
  return {
    config,
    service,
    strict,
    reopen: (driver?: "better-sqlite3" | "bun") =>
      new adapter.Service(config, { ...options, ...(driver === undefined ? {} : { driver }) }),
    async cleanup() {
      await service.close();
      await strict.close();
      await rm(project, { recursive: true, force: true });
    },
  };
}

for (const adapter of adapters) {
  describe(`${adapter.name} exact file tags`, () => {
    test("applies the whole tag intersection before counting and paging", async () => {
      const f = await fixture(adapter);
      try {
        await f.service.refreshIndex({});
        const request = { tags: ["release gate", "shared"], offset: 1, limit: 1 };
        const cached = await f.service.list(request);
        const strict = await f.strict.list(request);

        expect([cached.total, strict.total]).toEqual([2, 2]);
        expect([cached.records.map(({ id }) => id), strict.records.map(({ id }) => id)]).toEqual([
          ["z"],
          ["z"],
        ]);
      } finally {
        await f.cleanup();
      }
    });

    test.each([
      { tags: ["release gate", "absent label"], ids: [] },
      { tags: ["gate"], ids: ["a"] },
      { tags: ["release  gate"], ids: ["d"] },
      { tags: ["routing"], ids: [] },
      { tags: ["   "], ids: [] },
    ])("matches only whole tags for $tags", async ({ tags, ids }) => {
      const f = await fixture(adapter);
      try {
        await f.service.refreshIndex({});
        const cached = await f.service.list({ tags });
        const strict = await f.strict.list({ tags });
        const fulltext = await f.service.search({ query: "needle", tags });

        for (const rows of [cached.records, strict.records, fulltext.hits])
          expect(rows.map(({ id }) => id)).toEqual([...ids]);
      } finally {
        await f.cleanup();
      }
    });

    test.each(["fulltext", "semantic", "hybrid"] as const)(
      "filters before %s ranking and retains source labels",
      async (mode) => {
        const f = await fixture(adapter);
        try {
          await f.service.refreshIndex({ withEmbeddings: mode !== "fulltext" });
          const tags = ["  RELEASE GATE ", "écho", "release gate"];
          const cached = await f.service.list({ tags });
          const strict = await f.strict.list({ tags });
          const search = await f.service.search({ query: "needle", tags, limit: 1, mode });

          expect(search.effectiveMode).toBe(mode);
          expect([
            cached.records.map(({ id, tags: labels }) => ({ id, labels })),
            strict.records.map(({ id, tags: labels }) => ({ id, labels })),
            search.hits.map(({ id, tags: labels }) => ({ id, labels })),
          ]).toEqual(Array.from({ length: 3 }, () => [{ id: "y", labels: authoredTags }]));
        } finally {
          await f.cleanup();
        }
      },
    );

    test("retains scope or related text for FTS but not in displayed tags", async () => {
      const f = await fixture(adapter);
      try {
        await f.service.refreshIndex({});
        const search = await f.service.search({ query: "routing" });

        expect(search.hits.map(({ id, tags }) => ({ id, tags }))).toEqual([
          { id: "a", tags: ["release", "gate", "shared"] },
        ]);
      } finally {
        await f.cleanup();
      }
    });

    test("strict reads leave v1 intact and writable opens backfill cached tags without refresh", async () => {
      const f = await fixture(adapter);
      const upgraded = f.reopen("bun");
      const peer = f.reopen("better-sqlite3");
      try {
        const { generation } = await f.service.refreshIndex({ withEmbeddings: true });
        await f.service.close();
        const table = `${adapter.name}_files`;
        const legacy = new Database(f.config.cachePath);
        try {
          legacy.exec(`DROP TRIGGER IF EXISTS ${table}_tag_insert;
                       DROP TRIGGER IF EXISTS ${table}_tag_update;`);
          const columns = legacy.query<{ name: string }, []>(`PRAGMA table_info(${table})`).all();
          if (columns.some(({ name }) => name === "exact_tags"))
            legacy.exec(`ALTER TABLE ${table} DROP COLUMN exact_tags`);
          legacy.exec("PRAGMA user_version = 1");
        } finally {
          legacy.close();
        }

        const tags = ["Release Gate", "shared"];
        const source = await f.strict.list({ tags });
        expect(source.records.map(({ id }) => id)).toEqual(["y", "z"]);
        const reader = new Database(f.config.cachePath, { readonly: true });
        try {
          expect(reader.query("PRAGMA user_version").get()).toEqual({ user_version: 1 });
          const [listed, searched] = await Promise.all([
            upgraded.list({ tags }),
            peer.search({ query: "needle", tags, mode: "semantic" }),
          ]);
          expect(reader.query("PRAGMA user_version").get()).toEqual({ user_version: 2 });
          expect([listed.generation, searched.generation]).toEqual([generation, generation]);
          expect(listed.records.map(({ id }) => id)).toEqual(["y", "z"]);
          expect(searched.hits.map(({ id }) => id)).toEqual(["y", "z"]);
        } finally {
          reader.close();
        }
      } finally {
        await upgraded.close();
        await peer.close();
        await f.cleanup();
      }
    });

    test("rejects an old writer attempting to change a document without its exact tags", async () => {
      const f = await fixture(adapter);
      try {
        await f.service.refreshIndex({});
        const other = new Database(f.config.cachePath);
        try {
          const table = `${adapter.name}_files`;
          const oldUpdate = () =>
            other
              .query(`UPDATE ${table} SET checksum = ? WHERE path = ?`)
              .run("changed", "lessons/y.md");

          expect(oldUpdate).toThrow("exact tag projection");
        } finally {
          other.close();
        }
      } finally {
        await f.cleanup();
      }
    });
  });
}
