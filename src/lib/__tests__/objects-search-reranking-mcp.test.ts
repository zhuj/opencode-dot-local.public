import { expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createMcpServer } from "../mcp.ts";
import { searchWithReranking } from "../object-search-rerank.ts";
import type { ObjectFacade, SearchHit, StoredObject } from "../types.ts";

function fixture() {
  const unsupported = (): never => {
    throw new Error("Unexpected fixture operation");
  };
  const stored = new Map<string, StoredObject>();
  const hits: SearchHit[] = ["first", "second", "third"].map((id, index) => {
    const document = { type: "project", path: `${id}.md`, checksum: id };
    const time = new Date(0);
    stored.set(id, {
      ...document,
      object: {
        id,
        name: id,
        title: id,
        description: "",
        createdAt: time,
        updatedAt: time,
        retiredAt: null,
        archivedAt: null,
        deletedAt: null,
        tags: {},
        metadata: {},
      },
      body: "not returned",
    });
    return {
      ...document,
      id,
      title: id,
      name: id,
      score: 10 - index,
      fulltextRank: index + 1,
      fulltextExcerpt: `source evidence for ${id}`,
      semanticDistance: null,
      matchedChunk: null,
    };
  });
  const reads: string[] = [];
  const facade: ObjectFacade = {
    definitions: [],
    create: unsupported,
    update: unsupported,
    delete: unsupported,
    list: unsupported,
    relations: unsupported,
    resync: unsupported,
    status: unsupported,
    async close() {},
    async get(_type, id) {
      reads.push(id);
      return stored.get(id) ?? unsupported();
    },
    async search({ topN }) {
      return { mode: "fulltext", indexGeneration: 1, hits: hits.slice(0, topN) };
    },
  };
  return { facade, stored, reads };
}

async function withMcp(
  server: ReturnType<typeof createMcpServer>,
  run: (client: Client) => Promise<void>,
) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "object-ranking-test", version: "1.0.0" });
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    await run(client);
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

test("objects_search reranks non-memory objects on opt-in, and omits a changed winner without refill", async () => {
  const { facade, stored, reads } = fixture();
  let calls = 0;
  const arguments_ = { query: "source evidence", topN: 1 };
  await withMcp(
    createMcpServer(facade, undefined, {
      searchReranker: async (query: string, passages: readonly string[]) => {
        calls += 1;
        expect(query).toBe(arguments_.query);
        expect(passages).toEqual([
          expect.stringContaining("source evidence for first"),
          expect.stringContaining("source evidence for second"),
          expect.stringContaining("source evidence for third"),
        ]);
        expect(passages.join(" ")).not.toContain("not returned");
        if (calls === 2) {
          const winner = stored.get("second");
          if (!winner) throw new Error("Missing winner fixture");
          stored.set("second", { ...winner, checksum: "new" });
        }
        return [1, 9, 2];
      },
    }),
    async (client) => {
      const base = await client.callTool({ name: "objects_search", arguments: arguments_ });
      expect(base.structuredContent).toMatchObject({ hits: [{ id: "first", score: 10 }] });
      expect(base.structuredContent).not.toHaveProperty("reranking");
      expect(calls).toBe(0);
      const reranked = await client.callTool({
        name: "objects_search",
        arguments: { ...arguments_, rerank: true },
      });
      expect(reranked.structuredContent).toMatchObject({
        hits: [{ id: "second", score: 9, rerankScore: 9 }],
        reranking: { applied: true, candidates: 3 },
      });
      const stale = await client.callTool({
        name: "objects_search",
        arguments: { ...arguments_, rerank: true },
      });
      expect(stale.structuredContent).toMatchObject({
        hits: [],
        reranking: { applied: true, candidates: 3 },
      });
      expect(reads.filter((id) => id === "second").length).toBeGreaterThanOrEqual(2);
    },
  );
});

test("native phase observations scan once per type and reject a moved winner", async () => {
  const { facade, stored, reads } = fixture();
  const phases: string[] = [];
  let phase = "before";
  const controller = new AbortController();
  const observedFacade = {
    ...facade,
    async observeSearchSources(type: string, signal?: AbortSignal) {
      expect(signal).toBe(controller.signal);
      phases.push(`${phase}:${type}`);
      const snapshot = new Map(stored);
      return {
        lookup(id: string) {
          const source = snapshot.get(id);
          return source ? ({ kind: "found", source } as const) : ({ kind: "missing" } as const);
        },
      };
    },
  };
  let phasesAtScore: readonly string[] = [];
  let scoredCount = 0;
  const options = {
    signal: controller.signal,
    scorer: async (_query: string, passages: readonly string[]) => {
      scoredCount = passages.length;
      phasesAtScore = [...phases];
      phase = "after";
      const winner = stored.get("second");
      if (!winner) throw new Error("Missing winner fixture");
      stored.set("second", { ...winner, path: "moved.md" });
      return [1, 9, 2];
    },
  };
  await searchWithReranking(observedFacade, { query: "source", topN: 2 }, options);
  expect(phases).toEqual([]);
  const fitting = await searchWithReranking(
    observedFacade,
    { query: "source", topN: 3, rerank: true },
    {
      signal: controller.signal,
      scorer: async () => {
        throw new Error("The eligible pool already fits topN.");
      },
    },
  );
  expect(fitting.reranking).toEqual({ applied: false, candidates: 3 });
  expect(phases).toEqual(["before:project"]);
  phases.length = 0;
  const result = await searchWithReranking(
    observedFacade,
    { query: "source", topN: 2, rerank: true },
    options,
  );
  expect(phasesAtScore).toEqual(["before:project"]);
  expect(scoredCount).toBe(3);
  expect(result.hits).toMatchObject([{ id: "third", rerankScore: 2 }]);
  expect(phases).toEqual(["before:project", "after:project"]);
  expect(reads).toEqual([]);
});

test("objects_search refuses explicit reranking without a trusted scorer", async () => {
  const { facade } = fixture();
  await withMcp(createMcpServer(facade), async (client) => {
    const result = await client.callTool({
      name: "objects_search",
      arguments: { query: "source", topN: 1, rerank: true },
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ error: { code: "RERANK_UNAVAILABLE" } });
  });
});
