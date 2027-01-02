import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { noteDefinition } from "../../../examples/notes-library.ts";
import { defineConfig, loadConfig } from "../../lib/config.ts";
import { createFramework } from "../../lib/framework.ts";
import { createMcpServer } from "../../lib/mcp.ts";
import { snapshotConfig } from "../../lib/source-access/types.ts";
import type { EmbeddingProvider } from "../../lib/types.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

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
      console.error("Failed to clean up embedding budget fixture", error);
    });
  }
}

function testProvider(beforeDocument?: (id: string) => void) {
  const documents: string[] = [];
  const provider: EmbeddingProvider = {
    dimensions: 2,
    fingerprint: "embedding-refresh-budget-test",
    async embed(texts, purpose) {
      if (purpose === "document") {
        for (const text of texts) {
          const id = /\nid: ([a-z]+)\n/u.exec(text)?.[1];
          if (id === undefined) throw new Error("Expected a fixture document ID.");
          documents.push(id);
          beforeDocument?.(id);
        }
      }
      return texts.map(() => Float32Array.of(1, 0));
    },
    async close() {},
  };
  return { documents, provider };
}

test("the shared embedding budget validates, layers and snapshots like other sync settings", async () => {
  await withTmpDir("embedding-budget-config-", async (projectRoot) => {
    expect(defineConfig({}, projectRoot).sync).not.toHaveProperty(
      "maxEmbeddingDocumentsPerRefresh",
    );
    const json = path.join(projectRoot, "project.json");
    const yaml = path.join(projectRoot, "local.yaml");
    await writeFile(json, JSON.stringify({ sync: { maxEmbeddingDocumentsPerRefresh: 2 } }));
    await writeFile(yaml, "sync:\n  watch: false\n");
    const base = await loadConfig(json, { projectRoot, localConfigFile: yaml });
    expect(base.sync).toMatchObject({ watch: false, maxEmbeddingDocumentsPerRefresh: 2 });
    await writeFile(yaml, "sync:\n  maxEmbeddingDocumentsPerRefresh: 1\n");
    const overridden = await loadConfig(json, { projectRoot, localConfigFile: yaml });
    expect(snapshotConfig(overridden).sync).toMatchObject({ maxEmbeddingDocumentsPerRefresh: 1 });
    for (const value of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1, "2", null]) {
      await writeFile(json, JSON.stringify({ sync: { maxEmbeddingDocumentsPerRefresh: value } }));
      await expect(loadConfig(json, { projectRoot })).rejects.toThrow(
        "maxEmbeddingDocumentsPerRefresh",
      );
    }
  });
});

function nativeSource(id: string): string {
  return `---
id: ${id}
name: ${id}
title: ${id}
description: Example
createdAt: 2026-10-15T12:00:00.000Z
updatedAt: 2026-10-15T12:00:00.000Z
retiredAt: null
tags: {}
metadata: {}
topic: Example
pinned: false
---
An orchard needle.
`;
}

test("native maintenance bounds each pass without capping lexical reconciliation, and MCP reports remaining coverage", async () => {
  await withTmpDir("embedding-budget-native-", async (baseDirectory) => {
    let failingId: string | undefined;
    const fake = testProvider((id) => {
      if (id === failingId) throw new Error("Fixture embedding failed.");
    });
    const sources = path.join(baseDirectory, "objects/notes");
    await mkdir(sources, { recursive: true });
    for (const id of ["c", "b", "a"])
      await writeFile(path.join(sources, `${id}.md`), nativeSource(id));
    const sync = { watch: false, rescanIntervalMs: 0, maxEmbeddingDocumentsPerRefresh: 1 };
    const config = {
      root: "objects",
      sqlite: { path: "cache/index.sqlite" },
      embeddings: { provider: "disabled" as const },
      sync,
    };
    const framework = await createFramework({
      baseDirectory,
      definitions: [noteDefinition],
      config,
      embeddingProvider: fake.provider,
    });
    const server = createMcpServer(framework);
    const client = new Client({ name: "embedding-budget-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      expect(await framework.waitForStartup()).toMatchObject({ indexed: 3, pendingEmbeddings: 2 });
      expect(framework.status()).toMatchObject({ pendingEmbeddings: 2, dirty: false });
      expect((await framework.search({ query: "orchard", mode: "fulltext" })).hits).toHaveLength(3);
      expect(fake.documents).toEqual(["a"]);
      failingId = "b";
      expect(await framework.resync()).toMatchObject({
        pendingEmbeddings: 2,
        issues: [{ code: "EMBEDDING" }],
      });
      expect(fake.documents).toEqual(["a", "b"]);
      failingId = undefined;
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const tool = (await client.listTools()).tools.find(({ name }) => name === "objects_resync");
      expect(tool?.outputSchema?.properties).toHaveProperty("pendingEmbeddings");
      const result = await client.callTool({ name: "objects_resync", arguments: {} });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({ pendingEmbeddings: 1 });
      expect(fake.documents).toEqual(["a", "b", "b"]);
    } finally {
      try {
        await client.close();
        await server.close();
      } finally {
        await framework.close();
      }
    }

    const projection = await createFramework({
      baseDirectory,
      definitions: [noteDefinition],
      config,
      reconciliation: "projection",
      embeddingProvider: fake.provider,
    });
    try {
      expect(await projection.waitForStartup()).toMatchObject({ pendingEmbeddings: 1 });
      expect(fake.documents).toEqual(["a", "b", "b"]);
    } finally {
      await projection.close();
    }

    const withoutProvider = await createFramework({
      baseDirectory,
      definitions: [noteDefinition],
      config,
      reconciliation: "projection",
    });
    try {
      expect(await withoutProvider.waitForStartup()).not.toHaveProperty("pendingEmbeddings");
    } finally {
      await withoutProvider.close();
    }
  });
});

function fileSource(id: string): string {
  return `---
id: ${id}
title: ${id}
category: lessons
status: active
---
An orchard needle.
`;
}

for (const [kind, shared, local, expected] of [
  ["progress", 1, undefined, 1],
  ["memory", 1, undefined, 1],
  ["memory", 1, 2, 2],
  ["memory", 2, 1, 1],
  ["progress", undefined, undefined, 3],
] as const) {
  test(`${kind} file cache uses embedding budget ${expected} (shared ${shared}, override ${local})`, async () => {
    await withTmpDir(`embedding-budget-${kind}-`, async (projectRoot) => {
      const fake = testProvider();
      const options = {
        projectRoot,
        embeddings: { provider: "disabled" as const },
        chunking: { size: 1200, overlap: 0.1 },
        search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
        embeddingProvider: fake.provider,
        ...(shared === undefined ? {} : { maxEmbeddingDocumentsPerRefresh: shared }),
      };
      const service =
        kind === "memory"
          ? new MemoryFilesService(
              parseMemoryFilesConfig(
                {
                  enabled: true,
                  ...(local === undefined ? {} : { maxEmbeddingDocumentsPerRefresh: local }),
                },
                projectRoot,
              ),
              options,
            )
          : new ProgressFilesService(
              parseProgressFilesConfig({ enabled: true }, projectRoot),
              options,
            );
      try {
        const directory = kind === "memory" ? path.join(service.root, "lessons") : service.root;
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, "c.md"), fileSource("c"));
        expect(await service.refreshIndex({})).toMatchObject({ embedded: 0, pendingEmbeddings: 1 });
        const readiness = await service.indexStatus();
        expect(readiness).toMatchObject({
          searchReadiness: { semantic: { coverage: { state: "missing" } } },
        });
        expect(fake.documents).toEqual([]);
        for (const id of ["b", "a"])
          await writeFile(path.join(directory, `${id}.md`), fileSource(id));
        const [first, joined] = await Promise.all([
          service.refreshIndex({ withEmbeddings: true }),
          service.refreshIndex({ withEmbeddings: true }),
        ]);
        expect(joined).toEqual(first);
        expect(first).toMatchObject({
          discovered: 3,
          embedded: expected,
          pendingEmbeddings: 3 - expected,
        });
        expect(await service.indexStatus()).toMatchObject({
          searchReadiness: {
            semantic: {
              coverage: {
                state: expected === 3 ? "complete" : "partial",
                missingDocuments: 3 - expected,
              },
            },
          },
        });
        expect(fake.documents).toEqual(["a", "b", "c"].slice(0, expected));
        expect((await service.search({ query: "orchard" })).hits).toHaveLength(3);
        if (expected < 3) {
          const second = Math.min(expected, 3 - expected);
          expect(await service.refreshIndex({ withEmbeddings: true })).toMatchObject({
            embedded: second,
            pendingEmbeddings: 3 - expected - second,
          });
        }
      } finally {
        await service.close();
      }
    });
  });
}
