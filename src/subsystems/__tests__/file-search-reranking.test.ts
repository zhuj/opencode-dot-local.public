import { expect, test } from "bun:test";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { defaultConfig } from "../../lib/config.ts";
import type { SearchReranker } from "../../lib/search-rerank.ts";
import type { EmbeddingProvider, ObjectFacade } from "../../lib/types.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { registerMemoryFilesTools } from "../memory/files/mcp.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { registerProgressFilesTools } from "../progress/files/mcp.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

const kinds = ["memory", "progress"] as const;
type Kind = (typeof kinds)[number];

async function withTmpDir<T>(prefix: string, run: (dir: string) => Promise<T>): Promise<T> {
  const root = path.resolve(import.meta.dir, "../../../.tmp");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, prefix));
  let failed = false;
  try {
    return await run(directory);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch((error: unknown) => {
      if (!failed) throw error;
      console.error("Failed to clean up file search fixture", error);
    });
  }
}

function fixture(
  kind: Kind,
  projectRoot: string,
  overrides: { searchReranker?: SearchReranker; strictReadOnly?: boolean } = {},
) {
  let queryVectors = 0;
  const embeddingProvider: EmbeddingProvider = {
    dimensions: 2,
    fingerprint: "file-search-reranking-test",
    async embed(texts, purpose) {
      if (purpose === "query") queryVectors += texts.length;
      return texts.map((text) =>
        purpose === "query" || text.includes("Wrong")
          ? Float32Array.of(1, 0)
          : Float32Array.of(0, 1),
      );
    },
    async close() {},
  };
  const options = {
    projectRoot,
    embeddings: { provider: "disabled" } as const,
    chunking: { size: 1200, overlap: 0.1 },
    search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
    embeddingProvider,
    ...overrides,
  };
  const service =
    kind === "memory"
      ? new MemoryFilesService(parseMemoryFilesConfig({}, projectRoot), options)
      : new ProgressFilesService(parseProgressFilesConfig({}, projectRoot), options);
  return { service, queryVectors: () => queryVectors };
}

function source(id: string, title: string, metadata = "", body = "An orchard needle.") {
  return `---\n${id ? `id: ${id}\n` : ""}title: ${title}\n${metadata}---\n${body}\n`;
}

const eligible = "category: lessons\nstatus: active\npriority: medium\ntags: [exact]\n";

async function writeSources(root: string, files: Readonly<Record<string, string>>) {
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content);
  }
}

for (const kind of kinds) {
  test(`${kind} fulltext matches both raw query terms without introducing an AND token`, async () => {
    await withTmpDir(`file-search-literal-${kind}-`, async (projectRoot) => {
      const { service, queryVectors } = fixture(kind, projectRoot);
      try {
        await writeSources(service.root, {
          "lessons/both.md": source("both", "Both", eligible, "Checkout uses a gateway."),
          "lessons/one.md": source("one", "One", eligible, "Checkout succeeded."),
          "lessons/excluded.md": source(
            "excluded",
            "Excluded",
            eligible.replace("[exact]", "[exactly]"),
            "Checkout uses a gateway.",
          ),
        });
        await service.refreshIndex({});
        const result = await service.search({
          query: "checkout gateway",
          mode: "fulltext",
          tags: ["exact"],
        });
        expect(result).toMatchObject({
          hits: [{ id: "both", score: 1 / 61, excerpt: expect.stringContaining("gateway") }],
          effectiveMode: "fulltext",
          staleDropped: 0,
        });
        expect(result.hits[0]).not.toHaveProperty("chunk");
        expect(queryVectors()).toBe(0);
      } finally {
        await service.close();
      }
    });
  });

  test(`${kind} fills past stale files only within the initial overfetch`, async () => {
    await withTmpDir(`file-search-stale-fill-${kind}-`, async (projectRoot) => {
      const { service } = fixture(kind, projectRoot);
      try {
        const paths = ["a", "b", "c", "d", "e"].map((id) => `lessons/${id}.md`);
        await writeSources(
          service.root,
          Object.fromEntries(
            paths.map((relative, index) => [
              relative,
              source(`doc-${index}`, `Doc ${index}`, eligible),
            ]),
          ),
        );
        await service.refreshIndex({});
        const initial = await service.search({ query: "orchard", limit: 5 });
        expect(initial.hits.map(({ path }) => path)).toEqual(paths);
        const invalidate = async (relativePaths: readonly string[]) => {
          for (const relative of relativePaths)
            await writeFile(path.join(service.root, relative), "File changed after indexing.");
        };
        await invalidate(paths.slice(0, 1));
        expect(await service.search({ query: "orchard", limit: 1 })).toMatchObject({
          hits: [{ path: paths[1], score: 1 / 62 }],
          staleDropped: 1,
        });
        await invalidate(paths.slice(1, 4));
        expect(await service.search({ query: "orchard", limit: 1 })).toMatchObject({
          hits: [],
          staleDropped: 4,
        });
      } finally {
        await service.close();
      }
    });
  });

  test(`${kind} reranks an opt-in hybrid pool after exact prefilters and preserves base evidence`, async () => {
    await withTmpDir(`file-search-ranking-${kind}-`, async (projectRoot) => {
      let promoted: unknown;
      const passagesSeen: string[][] = [];
      const { service, queryVectors } = fixture(kind, projectRoot, {
        searchReranker: async (_query, passages) => {
          passagesSeen.push([...passages]);
          return passages.map((passage) => (passage.split("\n")[0] === promoted ? 10 : 0));
        },
      });
      try {
        await writeSources(service.root, {
          "lessons/a.md": source("first", "First", eligible),
          "lessons/b.md": source("second", "Second", eligible),
          "lessons/status.md": source(
            "status",
            "Wrong Status",
            eligible.replace("active", "draft"),
          ),
          "lessons/field.md": source(
            "field",
            "Wrong Field",
            kind === "memory"
              ? eligible.replace("lessons", "rules")
              : eligible.replace("medium", "high"),
          ),
          "lessons/tag.md": source("tag", "Wrong Tag", eligible.replace("[exact]", "[exactly]")),
          ...(kind === "memory" ? { "queue/note.md": source("note", "Wrong Note", eligible) } : {}),
        });
        await service.refreshIndex({ withEmbeddings: true });
        const request = {
          query: "orchard",
          mode: "hybrid" as const,
          statuses: ["active"],
          tags: ["exact"],
          ...(kind === "memory"
            ? { categories: ["lessons"], recordsOnly: true }
            : { priorities: ["medium"] }),
        };
        const semantic = await service.search({ ...request, mode: "semantic", limit: 2 });
        expect(semantic.hits.map(({ score }) => score)).toEqual([1 / 61, 1 / 62]);
        for (const hit of semantic.hits) {
          expect(hit.chunk).toContain("orchard");
          expect(hit).not.toHaveProperty("excerpt");
        }
        const base = await service.search({ ...request, limit: 2 });
        expect(base.hits).toHaveLength(2);
        expect(base).not.toHaveProperty("reranking");
        expect(base.hits.map(({ title }) => title).sort()).toEqual(["First", "Second"]);
        expect(await service.search({ ...request, limit: 2, rerank: false })).toEqual(base);
        expect(passagesSeen).toEqual([]);
        const lowerHit = base.hits[1];
        promoted = lowerHit?.title;
        const ranked = await service.search({ ...request, limit: 1, rerank: true });
        expect(queryVectors()).toBe(4);
        expect(passagesSeen).toHaveLength(1);
        expect(passagesSeen[0]?.map((passage) => passage.split("\n")[0]).sort()).toEqual([
          "First",
          "Second",
        ]);
        expect(passagesSeen[0]?.every((passage) => passage.includes("orchard"))).toBe(true);
        expect(ranked).toEqual({
          ...base,
          hits: [{ ...lowerHit, rerankScore: 10 }],
          reranking: { applied: true, candidates: 2 },
        });
        expect(ranked.hits[0]).not.toHaveProperty("checksum");
        expect(ranked.hits[0]).not.toHaveProperty("documentKey");
        expect(await service.search({ ...request, limit: 2, rerank: true })).toEqual({
          ...base,
          reranking: { applied: false, candidates: 2 },
        });
        expect(passagesSeen).toHaveLength(1);
      } finally {
        await service.close();
      }
    });
  });

  test(`${kind} only scores valid unambiguous candidates`, async () => {
    await withTmpDir(`file-search-eligibility-${kind}-`, async (projectRoot) => {
      let scored: readonly string[] = [];
      const { service } = fixture(kind, projectRoot, {
        searchReranker: async (_query, passages) => {
          scored = passages;
          return passages.map(() => 0);
        },
      });
      try {
        await writeSources(service.root, {
          "lessons/a.md": source("first", "First", eligible),
          "lessons/b.md": source("second", "Second", eligible),
          "lessons/invalid.md": source("", "Invalid", eligible),
          "lessons/duplicate-a.md": source("dup", "Duplicate A", eligible),
          "lessons/duplicate-b.md": source("dup", "Duplicate B", eligible),
          ...(kind === "memory"
            ? { "queue/note.md": source("note", "Eligible Note", eligible) }
            : {}),
        });
        await service.refreshIndex({});
        const base = await service.search({ query: "orchard" });
        expect(base.hits).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ title: "Invalid", valid: false }),
            expect.objectContaining({ title: "Duplicate A", ambiguous: true }),
          ]),
        );
        const result = await service.search({ query: "orchard", limit: 1, rerank: true });
        const expected =
          kind === "memory" ? ["Eligible Note", "First", "Second"] : ["First", "Second"];
        expect(scored.map((passage) => passage.split("\n")[0]).sort()).toEqual(expected);
        expect(result).toMatchObject({ reranking: { applied: true, candidates: expected.length } });
      } finally {
        await service.close();
      }
    });
  });

  for (const change of ["bytes", "ambiguity"] as const) {
    test(`${kind} counts a stale winner after a ${change} change and does not refill`, async () => {
      await withTmpDir(`file-search-stale-${kind}-`, async (projectRoot) => {
        let duringInference: (() => Promise<void>) | undefined;
        const { service } = fixture(kind, projectRoot, {
          searchReranker: async (_query, passages) => {
            await duringInference?.();
            return passages.map((passage) => (passage.startsWith("Winner\n") ? 100 : 0));
          },
        });
        try {
          await writeSources(service.root, {
            "lessons/winner.md": source("winner", "Winner", eligible),
            "lessons/runner.md": source("runner", "Runner", eligible),
          });
          await service.refreshIndex({});
          duringInference = async () => {
            if (change === "bytes") {
              await writeSources(service.root, {
                "lessons/winner.md": source("winner", "Winner", eligible, "Edited during scoring."),
              });
            } else {
              await writeSources(service.root, {
                "lessons/duplicate.md": source("winner", "Duplicate", eligible),
              });
              await service.refreshIndex({});
            }
          };
          const result = await service.search({ query: "orchard", limit: 1, rerank: true });
          expect(result).toMatchObject({
            hits: [],
            staleDropped: 1,
            reranking: { applied: true, candidates: 2 },
          });
        } finally {
          await service.close();
        }
      });
    });
  }

  test(`${kind} reranks a permitted lexical fallback without masking scorer errors or cancellation`, async () => {
    await withTmpDir(`file-search-fallback-${kind}-`, async (projectRoot) => {
      let fail = false;
      const controller = new AbortController();
      const reason = new Error("Cancelled during local ranking");
      const { service, queryVectors } = fixture(kind, projectRoot, {
        searchReranker: async (query, passages, signal) => {
          if (fail) throw new Error(query, { cause: passages });
          if (signal === controller.signal) controller.abort(reason);
          return passages.map((passage) => (passage.startsWith("Second\n") ? 2 : 1));
        },
      });
      try {
        await writeSources(service.root, {
          "lessons/a.md": source("first", "First", eligible),
          "lessons/b.md": source("second", "Second", eligible),
        });
        await service.refreshIndex({});
        const request = { query: "orchard", mode: "hybrid", limit: 1, rerank: true } as const;
        await expect(service.search(request)).rejects.toMatchObject({
          code: "CAPABILITY_UNAVAILABLE",
          details: { reason: "EMBEDDING_COVERAGE_MISSING" },
        });
        const fallback = { ...request, allowLexicalFallback: true };
        expect(await service.search(fallback)).toMatchObject({
          degraded: true,
          degradedReason: "EMBEDDING_COVERAGE_MISSING",
          effectiveMode: "fulltext",
          hits: [{ title: "Second", rerankScore: 2 }],
          reranking: { applied: true, candidates: 2 },
        });
        await expect(service.search({ ...fallback, signal: controller.signal })).rejects.toBe(
          reason,
        );
        fail = true;
        const error: unknown = await service.search(fallback).catch((failure: unknown) => failure);
        expect(error).toMatchObject({
          code: "RERANK_UNAVAILABLE",
          message: "Search reranker is unavailable.",
          details: {},
        });
        expect(error).not.toHaveProperty("cause");
        expect(queryVectors()).toBe(0);
      } finally {
        await service.close();
      }
    });
  });

  test(`${kind} rejects unavailable or strict reranking before opening a cache or embedding`, async () => {
    await withTmpDir(`file-search-unavailable-${kind}-`, async (projectRoot) => {
      for (const strict of [false, true]) {
        const { service, queryVectors } = fixture(kind, projectRoot, {
          strictReadOnly: strict,
          ...(strict
            ? {
                searchReranker: async () => {
                  throw new Error("Unexpected inference");
                },
              }
            : {}),
        });
        try {
          await expect(
            service.search({ query: "orchard", mode: "hybrid", rerank: true }),
          ).rejects.toMatchObject({
            code: strict ? "CAPABILITY_UNAVAILABLE" : "RERANK_UNAVAILABLE",
            details: {},
          });
          expect(queryVectors()).toBe(0);
          await expect(access(service.cachePath)).rejects.toMatchObject({ code: "ENOENT" });
        } finally {
          await service.close();
        }
      }
    });
  });
}

test("both MCP registrars publish rerank input without enabling strict file search", async () => {
  await withTmpDir("file-search-mcp-ranking-", async (projectRoot) => {
    const unsupported = (): never => {
      throw new Error("Unexpected object facade operation");
    };
    const config = {
      ...defaultConfig,
      memoryFiles: { enabled: true },
      progressFiles: { enabled: true },
    };
    const facade: ObjectFacade = {
      definitions: [],
      config,
      create: unsupported,
      update: unsupported,
      delete: unsupported,
      get: unsupported,
      list: unsupported,
      relations: unsupported,
      search: unsupported,
      resync: unsupported,
      status: unsupported,
      close: unsupported,
    };
    for (const strictReadOnly of [false, true]) {
      const server = new McpServer({ name: "file-search-tests", version: "1" });
      const client = new Client({ name: "file-search-tests", version: "1" });
      const options = { projectRoot, strictReadOnly };
      registerMemoryFilesTools(server, facade, options);
      registerProgressFilesTools(server, facade, options);
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      try {
        await server.connect(serverTransport);
        await client.connect(clientTransport);
        const { tools } = await client.listTools();
        for (const kind of kinds) {
          const name = `${kind}_files_search`;
          const tool = tools.find((entry) => entry.name === name);
          if (strictReadOnly) {
            expect(tool).toBeUndefined();
          } else {
            expect(tool?.inputSchema.properties?.rerank).toMatchObject({ type: "boolean" });
            const result = await client.callTool({
              name,
              arguments: { query: "orchard", rerank: true },
            });
            expect(result.isError).toBe(true);
            expect(result.structuredContent).toMatchObject({
              error: { code: "RERANK_UNAVAILABLE" },
            });
          }
        }
      } finally {
        await client.close();
        await server.close();
      }
    }
  });
});
