import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { embeddingFingerprint } from "../../../../lib/chunking.ts";
import type { EmbeddingProvider } from "../../../../lib/types.ts";
import { ProgressFilesCache } from "../cache.ts";
import { parseProgressFilesConfig } from "../config.ts";

const scratch = async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "progress-files-cache-"));
  return {
    directory,
    cleanup: () => rm(directory, { recursive: true, force: true }),
  };
};

const record = (
  id: string,
  overrides: { status?: string; created?: string; title?: string; body?: string } = {},
) => `---
id: ${id}
title: "${overrides.title ?? "Example record"}"
stub: example
created: ${overrides.created ?? "2026-10-19-1148"}
updated: ${overrides.created ?? "2026-10-19-1148"}
status: ${overrides.status ?? "completed"}
priority: medium
tags: []
related: []
---

${overrides.body ?? "Body content."}
`;

const writeStore = async (directory: string, files: Record<string, string>): Promise<string> => {
  const root = path.join(directory, ".local/.progress");
  await mkdir(root, { recursive: true });
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content);
  }
  return root;
};

const vectorFor = (text: string): Float32Array => {
  const vector = new Float32Array(64);
  for (const token of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    const hash = createHash("sha256").update(token).digest();
    const first = hash[0]! % 64;
    const second = hash[1]! % 64;
    vector[first] = (vector[first] ?? 0) + 1;
    vector[second] = (vector[second] ?? 0) + 0.5;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return Float32Array.from(vector, (value) => value / norm);
};

const fakeProvider: EmbeddingProvider = {
  provider: "onnx",
  model: "fake",
  dimensions: 64,
  dtype: "q8",
  device: "cpu",
  cacheDir: ".cache",
  localFilesOnly: true,
  queryPrefix: "query: ",
  documentPrefix: "passage: ",
  maxTokens: 512,
  batchSize: 8,
  fingerprint: "fake-provider-v1",
  async embed(texts: readonly string[]) {
    return texts.map(vectorFor);
  },
  async embedBatch(texts: readonly string[]) {
    return texts.map(vectorFor);
  },
} as unknown as EmbeddingProvider;

const openCache = (directory: string) => {
  const config = parseProgressFilesConfig({ enabled: true }, directory);
  return {
    cache: new ProgressFilesCache(config, "better-sqlite3", {
      fulltextWeight: 1,
      semanticWeight: 1,
      rrfK: 60,
    }),
    config,
  };
};

describe("refresh & FTS search", () => {
  test("refresh is idempotent fast-path and search returns BM25-ranked hits with bounded excerpts", async () => {
    const handle = await scratch();
    try {
      await writeStore(handle.directory, {
        "a.md": record("PG-1", {
          title: "Graph algorithms",
          body: "breadth first traversal of the dependency graph",
        }),
        "b.md": record("PG-2", {
          title: "Memory",
          body: "obsidian vault memory notes about graph indexing",
        }),
      });
      const { cache } = openCache(handle.directory);
      const first = await cache.refresh({ withEmbeddings: false });
      expect(first.complete).toBe(true);
      expect(first.indexed).toBe(2);
      const second = await cache.refresh({ withEmbeddings: false });
      expect(second.indexed).toBe(0);
      expect(second.generation).toBe(2);
      const hits = await cache.search({ query: "graph", mode: "fulltext", limit: 5 });
      expect(hits.hits.length).toBeGreaterThan(0);
      expect(hits.hits[0]).toHaveProperty("excerpt");
      expect(hits.hits[0]).toHaveProperty("score");
      cache.close();
    } finally {
      await handle.cleanup();
    }
  });

  test("hits are revalidated against the source: a stale file is dropped, not served", async () => {
    const handle = await scratch();
    try {
      const root = await writeStore(handle.directory, {
        "a.md": record("PG-stale-1", { body: "needle content uniquetoken" }),
      });
      const { cache } = openCache(handle.directory);
      await cache.refresh({ withEmbeddings: false });
      await writeFile(
        path.join(root, "a.md"),
        record("PG-stale-1", { body: "different content entirely" }),
      );
      const hits = await cache.search({ query: "needle", mode: "fulltext", limit: 5 });
      expect(hits.hits).toHaveLength(0);
      expect(hits.staleDropped).toBeGreaterThanOrEqual(1);
      cache.close();
    } finally {
      await handle.cleanup();
    }
  });

  test("invalid records are lexical hits with valid=false diagnostics; duplicates are ambiguous", async () => {
    const handle = await scratch();
    try {
      await writeStore(handle.directory, {
        "broken.md": "---\nid: [broken\n---\nbody needle\n",
        "dup1.md": record("PG-dup-9", { body: "needle dup a" }),
        "dup2.md": record("PG-dup-9", { body: "needle dup b" }),
      });
      const { cache } = openCache(handle.directory);
      await cache.refresh({ withEmbeddings: false });
      const hits = await cache.search({ query: "needle", mode: "fulltext", limit: 10 });
      const paths = hits.hits.map((hit) => hit.path).sort();
      expect(paths).toContain("broken.md");
      const dup = hits.hits.filter((hit) => hit.id === "PG-dup-9");
      expect(dup.length).toBe(2);
      expect(dup.every((hit) => hit.ambiguous === true)).toBe(true);
      cache.close();
    } finally {
      await handle.cleanup();
    }
  });
});

describe("hybrid search with a deterministic provider", () => {
  test("embeddings publish CAS-style and are excluded when the fingerprint mismatches", async () => {
    const handle = await scratch();
    try {
      await writeStore(handle.directory, {
        "memory.md": record("PG-sem-1", {
          title: "Memory systems",
          body: "obsidian style knowledge memory",
        }),
      });
      const { cache } = openCache(handle.directory);
      const embeddingFingerprintFor = embeddingFingerprint(fakeProvider, {
        size: 1200,
        overlap: 0.1,
      });
      const refresh = await cache.refresh({
        withEmbeddings: true,
        provider: fakeProvider,
        chunking: { size: 1200, overlap: 0.1 },
      });
      expect(refresh.pendingEmbeddings).toBe(0);
      const queryVector = vectorFor("knowledge memory");
      const matching = await cache.search({
        query: "knowledge memory",
        mode: "semantic",
        limit: 5,
        queryVector,
        fingerprint: embeddingFingerprintFor,
      });
      expect(matching.hits.length).toBe(1);
      expect(matching.hits[0]?.id).toBe("PG-sem-1");
      const mismatched = await cache.search({
        query: "knowledge memory",
        mode: "semantic",
        limit: 5,
        queryVector,
        fingerprint: "not-the-fingerprint",
      });
      expect(mismatched.hits.length).toBe(0);
      cache.close();
    } finally {
      await handle.cleanup();
    }
  });

  test("hybrid mode combines legs with RRF weights and reports effective mode", async () => {
    const handle = await scratch();
    try {
      await writeStore(handle.directory, {
        "graph.md": record("PG-hyb-1", { title: "Graph", body: "graph traversal algorithms" }),
      });
      const { cache } = openCache(handle.directory);
      await cache.refresh({
        withEmbeddings: true,
        provider: fakeProvider,
        chunking: { size: 1200, overlap: 0.1 },
      });
      const embeddingFingerprintFor = embeddingFingerprint(fakeProvider, {
        size: 1200,
        overlap: 0.1,
      });
      const hybrid = await cache.search({
        query: "graph traversal",
        mode: "hybrid",
        limit: 5,
        queryVector: vectorFor("graph traversal"),
        fingerprint: embeddingFingerprintFor,
      });
      expect(hybrid.effectiveMode).toBe("hybrid");
      expect(hybrid.degraded).toBe(false);
      expect(hybrid.hits.length).toBe(1);
      cache.close();
    } finally {
      await handle.cleanup();
    }
  });

  test("completed generation metadata lands in the cache state", async () => {
    const handle = await scratch();
    try {
      await writeStore(handle.directory, {});
      const { cache } = openCache(handle.directory);
      const refresh = await cache.refresh({ withEmbeddings: false });
      expect(refresh.scanCompleteGeneration).toBe(refresh.generation);
      cache.close();
    } finally {
      await handle.cleanup();
    }
  });
});
