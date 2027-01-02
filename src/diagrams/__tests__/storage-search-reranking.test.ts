import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DotLocalRepository } from "../dot-local/repository.js";
import { startServer } from "../server/api.js";

const authoredType = "node:estimation:root";
const searchTerm = "kestrel";

async function withTmpDir<T>(prefix: string, run: (dir: string) => Promise<T>): Promise<T> {
  const root = resolve(import.meta.dir, "../../../.tmp");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, prefix));
  let failed = false;
  try {
    return await run(directory);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch((error: unknown) => {
      if (!failed) throw error;
      console.error("Failed to clean up storage search fixture", error);
    });
  }
}

async function seedAuthored(storage: string, names: readonly string[]) {
  const path = join(storage, "objects/graph/estimation/nodes");
  await mkdir(path, { recursive: true });
  for (const id of names)
    await writeFile(
      join(path, `${id}.json`),
      JSON.stringify({ id, type: "estimation:root", label: `kestrel ${id}`, properties: {} }),
    );
  return path;
}

function createNativeProject(repository: DotLocalRepository, storageId: string, id: string) {
  return repository.createSource(storageId, {
    type: "project",
    object: {
      id,
      name: id,
      title: `kestrel ${id}`,
      description: "Optional object fields",
      retiredAt: null,
      tags: {},
      metadata: { internal: "never-send-whole-metadata" },
      relations: { partOf: null },
    },
    body: "A short searchable note.",
  });
}

test("ranked storage search merges native and authored evidence without changing base search", async () => {
  await withTmpDir("storage-search-mixed-", async (directory) => {
    const storage = join(directory, "storage");
    const observed: string[][] = [];
    const repository = new DotLocalRepository([storage], undefined, {
      searchReranker: async (query: string, passages: readonly string[]) => {
        expect(query).toBe(searchTerm);
        observed.push([...passages]);
        return passages.map((text) => (text.includes("z-native") ? 100 : 0));
      },
    });
    try {
      const [{ id }] = await repository.listStorages();
      await createNativeProject(repository, id, "z-native");
      await seedAuthored(storage, ["a-authored", "b-authored"]);
      await repository.reconcile(id);
      const request = { query: searchTerm, types: [authoredType, "project"], topN: 1 };
      const base = await repository.searchStorage(id, request);
      const explicitBase = await repository.searchStorage(id, { ...request, rerank: false });
      expect(base).toMatchObject({ mode: "fulltext", hits: [{ id: "a-authored" }] });
      expect(base).not.toHaveProperty("reranking");
      expect(explicitBase.hits).toEqual(base.hits);
      expect(explicitBase).not.toHaveProperty("reranking");
      expect(observed).toEqual([]);

      const ranked = await repository.searchStorage(id, { ...request, rerank: true });
      expect(ranked).toMatchObject({
        mode: "fulltext",
        domainSearch: { mode: "fulltext" },
        reranking: { applied: true, candidates: 3 },
        hits: [{ type: "project", id: "z-native", rerankScore: 100 }],
      });
      expect(ranked.indexGeneration).toBe(base.indexGeneration);
      expect(observed).toHaveLength(1);
      expect(observed[0].map((text) => text.split("\n")[0])).toEqual([
        "kestrel a-authored",
        "kestrel b-authored",
        "kestrel z-native",
      ]);
      expect(observed[0].join("\n")).not.toContain("never-send-whole-metadata");
    } finally {
      await repository.close();
    }
  });
}, 60_000);

test("ranked storage search checks authored bytes after scoring and drops stale selections without refill", async () => {
  await withTmpDir("storage-search-stale-", async (directory) => {
    const storage = join(directory, "storage");
    const path = await seedAuthored(storage, ["a-stale", "b-current", "c-reserve"]);
    const repository = new DotLocalRepository([storage], undefined, {
      searchReranker: async (_query: string, passages: readonly string[]) => {
        await writeFile(
          join(path, "a-stale.json"),
          JSON.stringify({
            id: "different",
            type: "estimation:root",
            label: "replaced",
            properties: {},
          }),
        );
        return passages.map((_, index) => -index);
      },
    });
    try {
      const [{ id }] = await repository.listStorages();
      const ranked = await repository.searchStorage(id, {
        query: searchTerm,
        types: [authoredType],
        topN: 2,
        rerank: true,
      });
      expect(ranked).toMatchObject({
        mode: "fulltext",
        reranking: { applied: true, candidates: 3 },
        hits: [{ id: "b-current", rerankScore: -1 }],
      });
      expect(ranked.hits).toHaveLength(1);
    } finally {
      await repository.close();
    }
  });
}, 60_000);

test("ranked authored search caps the scorer pool and reports when no reranking was needed", async () => {
  await withTmpDir("storage-search-limit-", async (directory) => {
    const storage = join(directory, "storage");
    await seedAuthored(
      storage,
      Array.from({ length: 35 }, (_, index) => `node-${index}`),
    );
    const calls: number[] = [];
    const repository = new DotLocalRepository([storage], undefined, {
      searchReranker: async (_query: string, passages: readonly string[]) => {
        calls.push(passages.length);
        return passages.map(() => 0);
      },
    });
    try {
      const [{ id }] = await repository.listStorages();
      const ranked = await repository.searchStorage(id, {
        query: searchTerm,
        types: [authoredType],
        rerank: true,
      });
      expect(ranked.reranking).toEqual({ applied: true, candidates: 32 });
      expect(ranked.hits).toHaveLength(30);
      const unchanged = await repository.searchStorage(id, {
        query: searchTerm,
        types: [authoredType],
        topN: 35,
        rerank: true,
      });
      expect(unchanged.reranking).toEqual({ applied: false, candidates: 35 });
      expect(unchanged.hits).toHaveLength(35);
      expect(unchanged.hits).not.toContainEqual(
        expect.objectContaining({ rerankScore: expect.any(Number) }),
      );
      expect(calls).toEqual([32]);
    } finally {
      await repository.close();
    }
  });
}, 60_000);

test("ranked mix excludes native candidates when their source identity cannot be fully observed", async () => {
  await withTmpDir("storage-search-assurance-", async (directory) => {
    const storage = join(directory, "storage");
    await seedAuthored(storage, ["a-authored", "b-authored"]);
    const observed: string[] = [];
    const repository = new DotLocalRepository([storage], undefined, {
      searchReranker: async (_query, passages) => {
        observed.push(...passages.map((text) => text.split("\n")[0]));
        return passages.map(() => 0);
      },
    });
    try {
      const [{ id }] = await repository.listStorages();
      await createNativeProject(repository, id, "z-native");
      const request = { query: searchTerm, types: [authoredType, "project"], topN: 1 };
      const native = await repository.searchStorage(id, { ...request, types: ["project"] });
      expect(native.hits).toMatchObject([{ id: "z-native" }]);
      await writeFile(join(storage, "objects/projects/broken.md"), Buffer.from([0xff, 0xfe]));
      await writeFile(
        join(storage, "objects/projects/partial.md"),
        "---\nid: partial\nname: kestrel partial\n---\npartial evidence\n",
      );
      const ranked = await repository.searchStorage(id, { ...request, rerank: true });
      expect(ranked).toMatchObject({
        reranking: { applied: true, candidates: 2 },
        hits: [{ id: "a-authored", rerankScore: 0 }],
      });
      expect(observed).toEqual(["kestrel a-authored", "kestrel b-authored"]);
    } finally {
      await repository.close();
    }
  });
}, 60_000);

test("a disconnected HTTP storage search aborts the configured scorer", async () => {
  await withTmpDir("storage-search-abort-", async (directory) => {
    const storage = join(directory, "storage");
    await seedAuthored(storage, ["a-authored", "b-authored"]);
    const abort = new AbortController();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const remoteClosed = Promise.withResolvers<void>();
    let scorerSignal: AbortSignal | undefined;
    const app = await startServer({
      storagePaths: [storage],
      port: 0,
      searchReranker: async (_query, passages, signal) => {
        scorerSignal = signal;
        entered.resolve();
        await release.promise;
        return passages.map(() => 0);
      },
    });
    try {
      const [{ id }] = await app.service.listModels();
      app.server.once("request", (_request, response) => {
        response.once("close", remoteClosed.resolve);
      });
      const request = fetch(`${app.url}/api/storages/${id}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({ query: searchTerm, types: [authoredType], topN: 1, rerank: true }),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10_000)]),
      });
      await Promise.race([
        entered.promise,
        request.then(({ status }) => {
          throw new Error(`Search responded with ${status} before the scorer started.`);
        }),
      ]);
      expect(scorerSignal?.aborted).toBe(false);
      abort.abort();
      await expect(request).rejects.toMatchObject({ name: "AbortError" });
      const timeout = setTimeout(
        () => remoteClosed.reject(new Error("HTTP response stayed open.")),
        5_000,
      );
      try {
        await remoteClosed.promise;
      } finally {
        clearTimeout(timeout);
      }
      expect(scorerSignal?.aborted).toBe(true);
    } finally {
      abort.abort();
      release.resolve();
      await app.close();
    }
  });
}, 60_000);

test("storage HTTP search accepts boolean opt-in and safely reports an unconfigured scorer", async () => {
  await withTmpDir("storage-search-http-", async (directory) => {
    const app = await startServer({ storagePaths: [join(directory, "storage")], port: 0 });
    try {
      const [{ id }] = await app.service.listModels();
      const search = (rerank: boolean | string) =>
        fetch(`${app.url}/api/storages/${id}/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
          body: JSON.stringify({ query: searchTerm, types: [authoredType], rerank }),
        });
      const base = await search(false);
      expect(base.status).toBe(200);
      expect(await base.json()).not.toHaveProperty("reranking");
      const invalid = await search("true");
      expect(invalid.status).toBe(400);
      const unavailable = await search(true);
      expect(unavailable.status).toBe(422);
      expect(await unavailable.json()).toMatchObject({ error: { code: "RERANK_UNAVAILABLE" } });
    } finally {
      await app.close();
    }
  });
}, 60_000);
