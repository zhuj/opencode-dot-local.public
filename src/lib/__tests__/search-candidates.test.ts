import { expect, test } from "bun:test";
import { fuseSearchCandidates } from "../search-candidates.ts";

test("fuses one-based ranks by stable identity without losing evidence from either leg", () => {
  const lexical = [
    { id: "a", excerpt: "one" },
    { id: "b", excerpt: "two" },
  ] as const;
  const semantic = [
    { key: "b", distance: 0.1 },
    { key: "c", distance: 0.3 },
  ] as const;
  expect(
    fuseSearchCandidates(
      lexical,
      semantic,
      (hit) => hit.id,
      (hit) => hit.key,
      {
        fulltextWeight: 2,
        semanticWeight: 3,
        rrfK: 10,
      },
    ),
  ).toEqual([
    { key: "a", lexical: { rank: 1, match: lexical[0] }, score: 2 / 11 },
    {
      key: "b",
      lexical: { rank: 2, match: lexical[1] },
      semantic: { rank: 1, match: semantic[0] },
      score: 2 / 12 + 3 / 11,
    },
    { key: "c", semantic: { rank: 2, match: semantic[1] }, score: 3 / 12 },
  ]);
});

test("retains source order on one-leg searches and leaves tie-breaking to the owner", () => {
  const rank = (lexical: readonly string[], semantic: readonly string[]) =>
    fuseSearchCandidates(
      lexical,
      semantic,
      (hit) => hit,
      (hit) => hit,
      {
        fulltextWeight: 1,
        semanticWeight: 1,
        rrfK: 60,
      },
    );
  expect(rank([], [])).toEqual([]);
  expect(rank([], ["z", "a"]).map(({ key }) => key)).toEqual(["z", "a"]);
  expect(rank(["z", "a"], ["a", "z"]).map(({ key, score }) => [key, score])).toEqual([
    ["z", 1 / 61 + 1 / 62],
    ["a", 1 / 61 + 1 / 62],
  ]);
});
