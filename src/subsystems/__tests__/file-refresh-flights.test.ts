import { describe, expect, test } from "bun:test";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { EmbeddingProvider } from "../../lib/types.ts";
import { FileRefreshFlights, type FileRefreshMode } from "../file-refresh-flights.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

type FileKind = "memory" | "progress";

function testProvider(wait: (signal: AbortSignal | undefined) => Promise<void> = async () => {}) {
  let documentCalls = 0;
  const provider: EmbeddingProvider = {
    dimensions: 2,
    fingerprint: "file-refresh-test",
    async embed(texts, purpose, signal) {
      if (purpose === "document") documentCalls++;
      await wait(signal);
      return texts.map(() => Float32Array.of(1, 0));
    },
    async close() {},
  };
  return { provider, documentCalls: () => documentCalls };
}

function heldProvider() {
  const entered = Promise.withResolvers<AbortSignal | undefined>();
  const release = Promise.withResolvers<Error | undefined>();
  const fake = testProvider(async (signal) => {
    entered.resolve(signal);
    const error = await release.promise;
    if (error) throw error;
  });
  return { ...fake, entered: entered.promise, release: release.resolve };
}

async function fixture(kind: FileKind, embeddingProvider?: EmbeddingProvider) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), `dot-local-${kind}-refresh-`));
  const options = {
    projectRoot,
    embeddings: { provider: "disabled" as const },
    chunking: { size: 1200, overlap: 0.1 },
    search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
    ...(embeddingProvider === undefined ? {} : { embeddingProvider }),
  };
  const service =
    kind === "memory"
      ? new MemoryFilesService(parseMemoryFilesConfig({ enabled: true }, projectRoot), options)
      : new ProgressFilesService(parseProgressFilesConfig({ enabled: true }, projectRoot), options);
  const source = path.join(service.root, kind === "memory" ? "lessons/needle.md" : "needle.md");
  await mkdir(path.dirname(source), { recursive: true });
  await writeFile(
    source,
    "---\nid: needle\ntitle: Needle\ncategory: lessons\nstatus: active\n---\nA searchable needle.\n",
  );
  return {
    service,
    async cleanup() {
      await service.close();
      await rm(projectRoot, { recursive: true, force: true });
    },
  };
}

for (const kind of ["memory", "progress"] as const) {
  describe(`${kind} refresh flights`, () => {
    test("concurrent embedding requests get one embedding refresh after a lexical flight", async () => {
      const { provider, documentCalls } = testProvider();
      const { service, cleanup } = await fixture(kind, provider);
      try {
        // Submit in one turn, before the lexical request's asynchronous storage scan can finish.
        const lexical = service.refreshIndex({});
        const embedding = service.refreshIndex({ withEmbeddings: true });
        const alsoEmbedding = service.refreshIndex({ withEmbeddings: true });
        const [lexicalReceipt, embeddingReceipt, peerReceipt] = await Promise.all([
          lexical,
          embedding,
          alsoEmbedding,
        ]);
        expect(documentCalls()).toBe(1);
        expect(lexicalReceipt).toMatchObject({ mode: "lexical", generation: 1, embedded: 0 });
        expect(embeddingReceipt).toMatchObject({
          mode: "embedding",
          generation: 2,
          embedded: 1,
          pendingEmbeddings: 0,
        });
        expect(peerReceipt).toEqual(embeddingReceipt);
      } finally {
        await cleanup();
      }
    });

    test("a lexical caller shares a successful embedding flight without another scan", async () => {
      const fake = heldProvider();
      const { service, cleanup } = await fixture(kind, fake.provider);
      try {
        const embedding = service.refreshIndex({ withEmbeddings: true });
        await fake.entered;
        const lexical = service.refreshIndex({});
        fake.release(undefined);
        const [embeddingReceipt, lexicalReceipt] = await Promise.all([embedding, lexical]);
        expect(embeddingReceipt).toMatchObject({ mode: "embedding", generation: 1, embedded: 1 });
        expect(lexicalReceipt).toEqual(embeddingReceipt);
      } finally {
        await cleanup();
      }
    });

    test("lexical callers share one fallback when their embedding flight rejects", async () => {
      const fake = heldProvider();
      const { service, cleanup } = await fixture(kind, fake.provider);
      try {
        const embedding = service.refreshIndex({ withEmbeddings: true });
        await fake.entered;
        const lexical = service.refreshIndex({});
        const alsoLexical = service.refreshIndex({});
        const failure = new Error("test provider failed");
        fake.release(failure);
        const [embeddingResult, lexicalResult, peerResult] = await Promise.allSettled([
          embedding,
          lexical,
          alsoLexical,
        ]);
        expect(embeddingResult).toEqual({ status: "rejected", reason: failure });
        expect(lexicalResult).toMatchObject({
          status: "fulfilled",
          value: { mode: "lexical", generation: 2, embedded: 0 },
        });
        expect(peerResult).toEqual(lexicalResult);
        expect(fake.documentCalls()).toBe(1);
      } finally {
        await cleanup();
      }
    });

    test("disabled embeddings reject independently without opening the cache", async () => {
      const { service, cleanup } = await fixture(kind);
      try {
        await expect(service.refreshIndex({ withEmbeddings: true })).rejects.toMatchObject({
          code: "CAPABILITY_UNAVAILABLE",
        });
        await expect(access(service.cachePath)).rejects.toMatchObject({ code: "ENOENT" });
        const [lexical, embedding] = await Promise.allSettled([
          service.refreshIndex({}),
          service.refreshIndex({ withEmbeddings: true }),
        ]);
        expect(lexical).toMatchObject({
          status: "fulfilled",
          value: { mode: "lexical", generation: 1 },
        });
        expect(embedding).toMatchObject({
          status: "rejected",
          reason: { code: "CAPABILITY_UNAVAILABLE" },
        });
      } finally {
        await cleanup();
      }
    });

    test("cancelling the only queued embedding request skips the follow-up", async () => {
      const fake = testProvider();
      const { service, cleanup } = await fixture(kind, fake.provider);
      try {
        const controller = new AbortController();
        const lexical = service.refreshIndex({});
        const embedding = service.refreshIndex({ withEmbeddings: true, signal: controller.signal });
        const cancelled = new Error("queued refresh cancelled");
        controller.abort(cancelled);
        const [lexicalResult, embeddingResult] = await Promise.allSettled([lexical, embedding]);
        expect(lexicalResult).toMatchObject({
          status: "fulfilled",
          value: { mode: "lexical", generation: 1 },
        });
        expect(embeddingResult).toEqual({ status: "rejected", reason: cancelled });
        expect(await service.indexStatus()).toMatchObject({ generation: 1 });
        expect(fake.documentCalls()).toBe(0);
      } finally {
        await cleanup();
      }
    });

    test("cancelling the initiating caller does not cancel a joined refresh", async () => {
      const fake = heldProvider();
      const { service, cleanup } = await fixture(kind, fake.provider);
      const controller = new AbortController();
      const initial = service.refreshIndex({ withEmbeddings: true, signal: controller.signal });
      const firstResult = Promise.allSettled([initial]);
      const sharedSignal = await fake.entered;
      const joined = service.refreshIndex({ withEmbeddings: true });
      const joinedResult = Promise.allSettled([joined]);
      try {
        const cancelled = new Error("initiator cancelled");
        controller.abort(cancelled);
        expect(await firstResult).toEqual([{ status: "rejected", reason: cancelled }]);
        expect(sharedSignal?.aborted).toBe(false);
        fake.release(undefined);
        expect(await joinedResult).toMatchObject([
          { status: "fulfilled", value: { mode: "embedding", generation: 1, embedded: 1 } },
        ]);
        expect(fake.documentCalls()).toBe(1);
      } finally {
        fake.release(undefined);
        await joinedResult;
        await cleanup();
      }
    });
  });
}

test("an abandoned refresh keeps the cache reserved until its work actually settles", async () => {
  const started = Promise.withResolvers<AbortSignal>();
  const finish = Promise.withResolvers<void>();
  const modes: FileRefreshMode[] = [];
  const flights = new FileRefreshFlights(async (mode, signal) => {
    modes.push(mode);
    if (mode === "embedding") {
      started.resolve(signal);
      await finish.promise;
      signal.throwIfAborted();
    }
    return { generation: modes.length };
  });

  const controller = new AbortController();
  const first = flights.run("embedding", controller.signal);
  const sharedSignal = await started.promise;
  const cancelled = new Error("last waiter cancelled");
  controller.abort(cancelled);
  const next = flights.run("lexical");
  try {
    await expect(first).rejects.toBe(cancelled);
    expect(sharedSignal.aborted).toBe(true);
    expect(modes).toEqual(["embedding"]);
  } finally {
    finish.resolve();
    await next;
  }
  expect(await next).toEqual({ mode: "lexical", generation: 2 });
});
