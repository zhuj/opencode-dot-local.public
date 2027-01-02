import { expect, test } from "bun:test";
import { withObjectFieldsClient } from "../../../../test/helpers/object-fields-fixture.ts";
import { planProgress } from "../mutations.ts";
import { progressDefinitions } from "../registry.ts";

test("progress MCP distinguishes empty pages, final pages and filter-bound source observations", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    for (let i = 0; i < 3; i++)
      await planProgress(framework, {
        title: `Task ${i}`,
        outcome: "Exercise pagination",
        owner: "owner-a",
      });
    const first = await client.callTool({
      name: "progress_review",
      arguments: { owner: "owner-b", limit: 1 },
    });
    expect(first.isError).not.toBe(true);
    const firstPage = first.structuredContent as {
      source: { continuation: { cursor: string } };
    };
    expect(first.structuredContent).toMatchObject({
      items: [],
      matchedCount: 0,
      hasMore: true,
      exhaustive: false,
      nonExhaustiveReasons: ["more-source-pages"],
      source: {
        scanned: 1,
        total: 3,
        complete: true,
        offset: 0,
        observation: { reused: false, retention: "retained" },
      },
    });
    const mismatch = await client.callTool({
      name: "progress_review",
      arguments: { owner: "owner-a", cursor: firstPage.source.continuation.cursor },
    });
    expect(mismatch.isError).toBe(true);
    expect(JSON.stringify(mismatch)).toContain("CURSOR_MISMATCH");
    const next = await client.callTool({
      name: "progress_review",
      arguments: { owner: "owner-b", cursor: firstPage.source.continuation.cursor },
    });
    expect(next.isError).not.toBe(true);
    expect(next.structuredContent).toMatchObject({
      items: [],
      matchedCount: 0,
      hasMore: true,
      exhaustive: false,
      nonExhaustiveReasons: ["later-page", "more-source-pages"],
      source: { offset: 1, limit: 1, observation: { reused: true } },
    });
    const nextPage = next.structuredContent as { source: { continuation: { cursor: string } } };
    const last = await client.callTool({
      name: "progress_review",
      arguments: { owner: "owner-b", cursor: nextPage.source.continuation.cursor },
    });
    expect(last.isError).not.toBe(true);
    expect(last.structuredContent).toMatchObject({
      items: [],
      matchedCount: 0,
      hasMore: false,
      exhaustive: false,
      nonExhaustiveReasons: ["later-page"],
      source: { offset: 2, continuation: null, complete: true, observation: { reused: true } },
    });
    const all = await client.callTool({
      name: "progress_review",
      arguments: { owner: "owner-b", limit: 10 },
    });
    expect(all.structuredContent).toMatchObject({
      matchedCount: 0,
      hasMore: false,
      exhaustive: true,
      nonExhaustiveReasons: [],
      source: { observation: { reused: false, retention: "not-needed" } },
    });
  }, progressDefinitions);
});
