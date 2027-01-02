import { expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { defaultConfig } from "../../lib/config.ts";
import type { ObjectFacade, SearchFieldFilter } from "../../lib/types.ts";
import { createMcpServer } from "../../mcp.ts";

const config = {
  ...defaultConfig,
  searchReranker: { modelPath: "/nonexistent-unneeded-search-unit-test-model" },
};

function fixture(applyFilters = true): ObjectFacade {
  const unsupported = (): never => {
    throw new Error("Unexpected fixture operation");
  };
  return {
    definitions: [],
    config,
    create: unsupported,
    update: unsupported,
    delete: unsupported,
    list: unsupported,
    relations: unsupported,
    resync: unsupported,
    status: unsupported,
    get: unsupported,
    async close() {},
    async search(_request, _signal, filters) {
      if (filters?.length) {
        expect(filters).toEqual<FieldFilters>([
          { field: "retiredAt", operator: "equals", value: null },
        ]);
      }
      return {
        hits: [],
        mode: "fulltext",
        indexGeneration: 1,
        ...(applyFilters && filters?.length ? { fieldFiltersApplied: true as const } : {}),
      };
    },
  };
}

type FieldFilters = readonly SearchFieldFilter[];

async function search(
  facade: ObjectFacade,
  strictReadOnly: boolean,
  args: Record<string, unknown>,
) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(facade, undefined, { strictReadOnly });
  const client = new Client({ name: "search-ranking-host-test", version: "1" });
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return await client.callTool({ name: "objects_search", arguments: args });
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

test("app config enables general reranking lazily, while the strict host rejects it", async () => {
  const request = { query: "source", topN: 1, rerank: true };
  const permitted = await search(fixture(), false, request);
  expect(permitted.isError).not.toBe(true);
  expect(permitted.structuredContent).toMatchObject({
    hits: [],
    reranking: { applied: false, candidates: 0 },
  });
  const denied = await search(fixture(), true, request);
  expect(denied.isError).toBe(true);
  expect(denied.structuredContent).toMatchObject({ error: { code: "RERANK_UNAVAILABLE" } });
});

test("objects_search exposes exact prefilter receipt and refuses unsupported backend filtering", async () => {
  const request = {
    query: "source",
    fieldFilters: [{ field: "retiredAt", operator: "equals", value: null }],
  };
  const applied = await search(fixture(), false, request);
  expect(applied.isError).not.toBe(true);
  expect(applied.structuredContent).toMatchObject({ fieldFiltersApplied: true, hits: [] });
  const ignored = await search(fixture(false), false, request);
  expect(ignored.isError).toBe(true);
  expect(ignored.structuredContent).toMatchObject({ error: { code: "CAPABILITY_UNAVAILABLE" } });
});
