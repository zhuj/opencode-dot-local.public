import { expect, test } from "bun:test";
import {
  MAX_RERANK_PASSAGE_CHARS,
  MAX_RERANK_PASSAGES,
  MAX_RERANK_QUERY_CHARS,
  rerankCandidateLimit,
  rerankCandidates,
} from "../search-rerank.ts";

const hits = [
  { id: "first", score: 12, evidence: "first evidence" },
  { id: "second", score: 10, evidence: "second evidence" },
  { id: "third", score: 8, evidence: "third evidence" },
  { id: "fourth", score: 3, evidence: "fourth evidence" },
] as const;

function unexpected(): never {
  throw new Error("Unexpected callback");
}

test("sizes a candidate pool within the reranker and backend limits without shrinking topN", () => {
  expect(rerankCandidateLimit(4, 100)).toBe(12);
  expect(rerankCandidateLimit(4, 8)).toBe(8);
  expect(rerankCandidateLimit(12, 100)).toBe(32);
  expect(rerankCandidateLimit(40, 100)).toBe(40);
});

test("scores bounded literal text, promotes better matches, and preserves base scores and evidence", async () => {
  const controller = new AbortController();
  const query = "q".repeat(MAX_RERANK_QUERY_CHARS + 1);
  const longText = "x".repeat(MAX_RERANK_PASSAGE_CHARS + 1);
  const result = await rerankCandidates({
    query,
    hits,
    topN: 3,
    text: (hit) => (hit === hits[0] ? longText : hit.evidence),
    signal: controller.signal,
    scorer: async (sentQuery, passages, signal) => {
      expect(signal).toBe(controller.signal);
      expect(sentQuery).toBe(query.slice(0, MAX_RERANK_QUERY_CHARS));
      expect(passages).toEqual([
        longText.slice(0, MAX_RERANK_PASSAGE_CHARS),
        hits[1].evidence,
        hits[2].evidence,
        hits[3].evidence,
      ]);
      return [0, 1, 1, 2];
    },
  });
  expect(result).toEqual({
    hits: [
      { ...hits[3], rerankScore: 2 },
      { ...hits[1], rerankScore: 1 },
      { ...hits[2], rerankScore: 1 },
    ],
    reranking: { applied: true, candidates: 4 },
  });
  expect(hits[3]).not.toHaveProperty("rerankScore");
});

test("confirms only the selected hits and drops misses without refilling", async () => {
  const checked: string[] = [];
  const result = await rerankCandidates({
    query: "query",
    hits,
    topN: 2,
    text: (hit) => hit.evidence,
    scorer: async () => [0, 1, 2, 3],
    confirm: async (hit) => {
      checked.push(hit.id);
      return hit === hits[3] ? undefined : hit;
    },
  });
  expect(checked).toEqual(["fourth", "third"]);
  expect(result).toEqual({
    hits: [{ ...hits[2], rerankScore: 2 }],
    reranking: { applied: true, candidates: 4 },
  });
});

test("skips passage extraction, scoring and reconfirmation when the eligible pool fits", async () => {
  const large = Array.from({ length: MAX_RERANK_PASSAGES + 1 }, (_, id) => ({ id }));
  for (const pool of [[], large]) {
    const result = await rerankCandidates({
      query: "query",
      hits: pool,
      topN: large.length,
      text: unexpected,
      scorer: unexpected,
      confirm: unexpected,
    });
    expect(result).toEqual({ hits: pool, reranking: { applied: false, candidates: pool.length } });
    expect(result.hits).not.toBe(pool);
  }
});

test("rejects an oversized scoring pool without extracting passages or scoring a subset", async () => {
  const pool = Array.from({ length: MAX_RERANK_PASSAGES + 1 }, (_, id) => ({ id }));
  await expect(
    rerankCandidates({ query: "query", hits: pool, topN: 1, text: unexpected, scorer: unexpected }),
  ).rejects.toMatchObject({ code: "VALIDATION" });
});

test("rejects an invalid topN before any callback", async () => {
  await expect(
    rerankCandidates({ query: "query", hits, topN: 0, text: unexpected, scorer: unexpected }),
  ).rejects.toMatchObject({ code: "VALIDATION" });
});

test.each([
  { scores: [0, 1, 2] },
  { scores: [0, 1, 2, 3, 4] },
  { scores: [0, 1, 2, Number.NaN] },
  { scores: [0, 1, 2, Number.POSITIVE_INFINITY] },
  { scores: Object.assign(new Array<number>(4), [0, 1, 2]) },
])("rejects invalid scorer output before confirmation ($scores)", async ({ scores }) => {
  await expect(
    rerankCandidates({
      query: "query",
      hits,
      topN: 1,
      text: (hit) => hit.evidence,
      scorer: async () => scores,
      confirm: unexpected,
    }),
  ).rejects.toMatchObject({ code: "RERANK_UNAVAILABLE" });
});

test("redacts private input and errors thrown by an injected scorer", async () => {
  const error: unknown = await rerankCandidates({
    query: "Private query",
    hits,
    topN: 1,
    text: (hit) => hit.evidence,
    scorer: async (query, passages) => {
      throw new Error(query, { cause: passages });
    },
  }).catch((failure: unknown) => failure);
  expect(error).toMatchObject({
    code: "RERANK_UNAVAILABLE",
    message: "Search reranker is unavailable.",
    details: {},
  });
  expect(error).not.toHaveProperty("cause");
});

test("preserves the original abort reason before extracting text or invoking a scorer", async () => {
  const reason = new Error("cancelled before ranking");
  await expect(
    rerankCandidates({
      query: "query",
      hits,
      topN: 1,
      text: unexpected,
      scorer: unexpected,
      signal: AbortSignal.abort(reason),
    }),
  ).rejects.toBe(reason);
});

test.each(["resolve", "reject"])(
  "preserves cancellation when an injected scorer later %ss",
  async (settle) => {
    const controller = new AbortController();
    const reason = new Error("cancelled during scoring");
    await expect(
      rerankCandidates({
        query: "query",
        hits,
        topN: 1,
        text: (hit) => hit.evidence,
        signal: controller.signal,
        scorer: async () => {
          controller.abort(reason);
          if (settle === "reject") throw new Error("private scorer error");
          return [0, 1, 2, 3];
        },
        confirm: unexpected,
      }),
    ).rejects.toBe(reason);
  },
);

test.each(["resolve", "reject"])(
  "preserves cancellation when confirmation later %ss",
  async (settle) => {
    const controller = new AbortController();
    const reason = new Error("cancelled during confirmation");
    const checked: string[] = [];
    await expect(
      rerankCandidates({
        query: "query",
        hits,
        topN: 2,
        text: (hit) => hit.evidence,
        signal: controller.signal,
        scorer: async () => [0, 1, 2, 3],
        confirm: async (hit) => {
          checked.push(hit.id);
          controller.abort(reason);
          if (settle === "reject") throw new Error("confirmation error");
          return hit;
        },
      }),
    ).rejects.toBe(reason);
    expect(checked).toEqual(["fourth"]);
  },
);
