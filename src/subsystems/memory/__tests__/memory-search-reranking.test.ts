import { expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { memoryObject } from "../../../../test/helpers/memory-fixture.ts";
import { defaultConfig } from "../../../lib/config.ts";
import type { ObjectFacade, SearchHit, StoredObject } from "../../../lib/types.ts";
import { registerMemoryTools } from "../mcp.ts";
import { memoryDefinitions } from "../registry.ts";
import type { MemoryReranker } from "../rerank.ts";
import { memorySearch } from "../retrieval.ts";
import { MemorySchema } from "../schemas/index.ts";

function fixture(maxTopN = 100) {
  const candidates = new Map<string, StoredObject>();
  const retrieved: SearchHit[] = [];
  const add = (id: string, evidence: string, fields: Record<string, unknown> = {}) => {
    const date = new Date("2026-10-19T12:00:00Z");
    const object = Schema.decodeUnknownSync(MemorySchema)(
      memoryObject({ id, createdAt: date, updatedAt: date, ...fields }),
    );
    const stored = { object, type: "memory", body: evidence, path: `${id}.md`, checksum: id };
    candidates.set(id, stored);
    retrieved.push({
      type: stored.type,
      path: stored.path,
      checksum: stored.checksum,
      id,
      name: object.name,
      title: object.title,
      score: 10 - retrieved.length,
      fulltextRank: 1 + retrieved.length,
      fulltextExcerpt: evidence,
      semanticDistance: null,
      matchedChunk: null,
    });
  };
  const unsupported = (): never => {
    throw new Error("Unexpected fixture operation");
  };
  const limits: (number | undefined)[] = [];
  const facade: ObjectFacade = {
    definitions: memoryDefinitions,
    config: { ...defaultConfig, search: { ...defaultConfig.search, maxTopN } },
    create: unsupported,
    update: unsupported,
    delete: unsupported,
    list: unsupported,
    relations: unsupported,
    resync: unsupported,
    status: unsupported,
    async close() {},
    async get(_type, id) {
      return candidates.get(id) ?? unsupported();
    },
    async search({ topN }) {
      limits.push(topN);
      return { mode: "fulltext", indexGeneration: 1, hits: retrieved.slice(0, topN) };
    },
  };
  return { facade, add, candidates, limits };
}

test("default search retains base order and never calls a configured reranker", async () => {
  const { facade, add, limits } = fixture();
  add("first", "First evidence");
  add("second", "Second evidence");
  const scorer: MemoryReranker = async () => {
    throw new Error("unexpected scorer invocation");
  };
  const result = await memorySearch(facade, { query: "query", topN: 1 }, undefined, scorer);
  expect(result.hits).toMatchObject([{ id: "first", score: 10 }]);
  expect(result).not.toHaveProperty("reranking");
  expect(limits).toEqual([1]);
});

test("reranks a larger eligible pool, preserving retrieval evidence and stable ties", async () => {
  const { facade, add, limits } = fixture();
  add("draft", "DO NOT SCORE", { status: "draft" });
  add("first", "First evidence");
  add("second", "Second evidence");
  add("third", "Third evidence");
  const result = await memorySearch(
    facade,
    { query: "query", topN: 2, rerank: true },
    undefined,
    async (query, passages) => {
      expect(query).toBe("query");
      expect(passages).toEqual([
        expect.stringContaining("First evidence"),
        expect.stringContaining("Second evidence"),
        expect.stringContaining("Third evidence"),
      ]);
      expect(passages.join(" ")).not.toContain("DO NOT SCORE");
      return [1, 8, 8];
    },
  );
  expect(limits).toHaveLength(1);
  expect(limits[0]).toBeGreaterThan(2);
  expect(result).toMatchObject({
    hits: [
      { id: "second", score: 8, fulltextRank: 3, rerankScore: 8 },
      { id: "third", score: 7, fulltextRank: 4, rerankScore: 8 },
    ],
    reranking: { applied: true, candidates: 3 },
  });
});

test("skips model loading if the eligible pool fits topN", async () => {
  const { facade, add, limits } = fixture(2);
  add("first", "First evidence");
  const result = await memorySearch(
    facade,
    { query: "query", topN: 1, rerank: true },
    undefined,
    async () => {
      throw new Error("unexpected scorer invocation");
    },
  );
  expect(limits).toEqual([2]);
  expect(result).toMatchObject({
    hits: [{ id: "first", score: 10 }],
    reranking: { applied: false, candidates: 1 },
  });
});

test("changed top result is dropped without fetching or refilling after scoring", async () => {
  const { facade, add, candidates, limits } = fixture();
  add("first", "First evidence");
  add("second", "Second evidence");
  const result = await memorySearch(
    facade,
    { query: "query", topN: 1, rerank: true },
    undefined,
    async () => {
      const stored = candidates.get("second");
      if (!stored) throw new Error("Missing fixture source");
      candidates.set("second", { ...stored, checksum: "changed" });
      return [1, 2];
    },
  );
  expect(limits).toHaveLength(1);
  expect(result).toMatchObject({
    hits: [],
    diagnostics: [{ id: "second", issues: [{ code: "REVISION_CHANGED" }] }],
    filtering: { refill: false },
  });
});

test("memory phase observations keep exact filters and diagnose incomplete or moved sources", async () => {
  const { facade, add, candidates } = fixture();
  add("first", "First evidence");
  add("second", "Second evidence");
  add("third", "Third evidence");
  add("incomplete", "DO NOT SCORE");
  add("draft", "DO NOT SCORE", { status: "draft" });
  const phases: string[] = [];
  let phase = "before";
  const observedFacade = {
    ...facade,
    async observeSearchSources(type: string) {
      phases.push(`${phase}:${type}`);
      const snapshot = new Map(candidates);
      return {
        lookup(id: string) {
          if (id === "incomplete") return { kind: "incomplete" } as const;
          const source = snapshot.get(id);
          return source ? ({ kind: "found", source } as const) : ({ kind: "missing" } as const);
        },
      };
    },
  };
  let phasesAtScore: readonly string[] = [];
  let scored: readonly string[] = [];
  const result = await memorySearch(
    observedFacade,
    { query: "query", topN: 2, rerank: true },
    undefined,
    async (_query, passages) => {
      phasesAtScore = [...phases];
      scored = [...passages];
      phase = "after";
      const winner = candidates.get("second");
      if (!winner) throw new Error("Missing winner fixture");
      candidates.set("second", { ...winner, path: "moved.md" });
      return passages.map((_, index) => [1, 9, 2][index] ?? 0);
    },
  );
  expect(phasesAtScore).toEqual(["before:memory"]);
  expect(scored).toHaveLength(3);
  expect(scored.join(" ")).not.toContain("DO NOT SCORE");
  expect(phases).toEqual(["before:memory", "after:memory"]);
  expect(result).toMatchObject({
    hits: [{ id: "third", rerankScore: 2 }],
    diagnostics: [
      { id: "incomplete", issues: [{ code: "SCAN" }] },
      { id: "second", issues: [{ code: "REVISION_CHANGED" }] },
    ],
    filtering: { refill: false },
  });
});

test("explicit reranking requires a configured scorer and rejects invalid logits", async () => {
  const { facade, add } = fixture();
  add("first", "First evidence");
  add("second", "Second evidence");
  const request = { query: "query", topN: 1, rerank: true };
  await expect(memorySearch(facade, request)).rejects.toMatchObject({ code: "RERANK_UNAVAILABLE" });
  await expect(
    memorySearch(facade, request, undefined, async () => [NaN, 1]),
  ).rejects.toMatchObject({
    code: "RERANK_UNAVAILABLE",
  });
  const cancel = new AbortController();
  const reason = new Error("cancelled");
  await expect(
    memorySearch(facade, request, cancel.signal, async () => {
      cancel.abort(reason);
      return [1, 2];
    }),
  ).rejects.toBe(reason);
});

for (const strictReadOnly of [false, true]) {
  test(`memory_search MCP local scoring on strictReadOnly=${strictReadOnly}`, async () => {
    const { facade, add, limits } = fixture();
    add("first", "First evidence");
    // A non-existent bundle is safe here: an eligible pool of one must skip loading.
    const config = {
      ...defaultConfig,
      memoryReranker: { modelPath: "/not-a-live-local-model" },
    };
    const server = new McpServer({ name: "memory-test", version: "1" });
    const options = { strictReadOnly, inputRepair: config.mcp.inputRepair };
    registerMemoryTools(server, { ...facade, config }, options);
    const client = new Client({ name: "memory-test", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const reply = await client.callTool({
        name: "memory_search",
        arguments: { query: "query", topN: 1, rerank: true },
      });
      if (strictReadOnly) {
        expect(reply.isError).toBe(true);
        expect(limits).toHaveLength(0);
      } else {
        expect(reply.isError).not.toBe(true);
        expect(reply.structuredContent).toMatchObject({
          hits: [{ id: "first" }],
          reranking: { applied: false, candidates: 1 },
        });
        expect(limits).toEqual([3]);
      }
    } finally {
      await client.close();
      await server.close();
    }
  });
}
