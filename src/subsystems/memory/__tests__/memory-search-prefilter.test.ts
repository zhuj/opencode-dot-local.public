import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { memoryObject } from "../../../../test/helpers/memory-fixture.ts";
import { timestamp } from "../../../../test/helpers/object-fields-fixture.ts";
import { defineConfig, type FrameworkConfigInput } from "../../../lib/config.ts";
import { ObjectFramework } from "../../../lib/framework.ts";
import { createSourceAccess } from "../../../lib/source-access/index.ts";
import type { EmbeddingProvider, ObjectFacade } from "../../../lib/types.ts";
import { createWorkflowRuntime } from "../../workflows/workflow-profiles.ts";
import { memoryDefinitions } from "../registry.ts";
import { memorySearch } from "../retrieval.ts";

async function withTmpDir<A>(prefix: string, run: (directory: string) => Promise<A>): Promise<A> {
  const root = path.resolve(".tmp");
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
      console.error("Search fixture cleanup failed", error);
    });
  }
}

const query = "eligibilityword";
const combined = { query, category: "rules", label: "Exact Label", topN: 1 } as const;
const prefiltered = { stage: "before-ranking", refill: false, exhaustive: false, candidates: 1 };
const provider: EmbeddingProvider = {
  fingerprint: "memory-search-prefilter-v1",
  dimensions: 2,
  async embed(texts, purpose) {
    return texts.map((text) =>
      Float32Array.from(purpose === "document" && text.includes("farplane") ? [0, 1] : [1, 0]),
    );
  },
  async close() {},
};
const config: FrameworkConfigInput = {
  root: "objects",
  sqlite: { path: "cache/index.sqlite" },
  embeddings: { provider: "disabled" },
  sync: { watch: false, rescanIntervalMs: 0 },
  search: { candidateMultiplier: 1 },
};

async function seed(facade: ObjectFacade) {
  const fields = { category: "rules", labels: ["Exact Label"] };
  const strongMatch = `${query} `.repeat(55);
  for (const [id, overrides, body] of [
    ["draft", { status: "draft" }, strongMatch + " defaultsword ".repeat(25)],
    ["retired", { retiredAt: timestamp }, strongMatch + " defaultsword ".repeat(25)],
    ["wrong-category", { category: "lessons" }, strongMatch],
    ["label-prefix", { labels: ["Exact Label extended"] }, strongMatch],
    ["label-case", { labels: ["exact label"] }, strongMatch],
    ["eligible", { labels: ["unrelated", "Exact Label"] }, `${query} defaultsword farplane`],
  ] as const) {
    await facade.create("memory", memoryObject({ ...fields, ...overrides, id }), body);
  }
}

for (const mode of ["fulltext", "semantic", "hybrid"] as const) {
  test(`indexed ${mode} applies combined eligibility before topN`, async () => {
    await withTmpDir("memory-index-prefilter-", async (baseDirectory) => {
      const framework = await ObjectFramework.create({
        baseDirectory,
        config,
        definitions: memoryDefinitions,
        embeddingProvider: provider,
      });
      try {
        await seed(framework);
        await framework.resync();
        const raw = await framework.search({ query, mode, types: ["memory"], topN: 1 });
        expect(raw.hits[0]?.id).not.toBe("eligible");
        if (mode !== "fulltext") expect(raw.hits[0]?.semanticDistance).toBe(0);
        const result = await memorySearch(framework, { ...combined, mode });
        expect(result).toMatchObject({
          mode,
          hits: [
            {
              id: "eligible",
              fulltextRank: mode === "semantic" ? null : 1,
              semanticDistance: mode === "fulltext" ? null : 1,
              score: expect.any(Number),
            },
          ],
          diagnostics: [],
          filtering: prefiltered,
        });
      } finally {
        await framework.close();
      }
    });
  });
}

test("indexed lifecycle defaults exclude stronger draft and retired matches", async () => {
  await withTmpDir("memory-default-prefilter-", async (baseDirectory) => {
    const framework = await ObjectFramework.create({
      baseDirectory,
      config,
      definitions: memoryDefinitions,
    });
    try {
      await seed(framework);
      const defaults = { query: "defaultsword", topN: 1 };
      const raw = await framework.search({ ...defaults, mode: "fulltext" });
      expect(raw.hits[0]?.id).toMatch(/^(draft|retired)$/);
      expect(await memorySearch(framework, defaults)).toHaveProperty("hits.0.id", "eligible");
      expect(await memorySearch(framework, { ...defaults, includeRetired: true })).toHaveProperty(
        "hits.0.id",
        "retired",
      );
      expect(await memorySearch(framework, { ...defaults, status: "draft" })).toHaveProperty(
        "hits.0.id",
        "draft",
      );
      expect(await memorySearch(framework, { ...combined, label: "Exact" })).toHaveProperty(
        "hits",
        [],
      );
    } finally {
      await framework.close();
    }
  });
});

test("source fallback filters before ranking but preserves scan observations and partial diagnostics", async () => {
  await withTmpDir("memory-source-prefilter-", async (baseDirectory) => {
    const framework = await ObjectFramework.create({
      baseDirectory,
      config,
      definitions: memoryDefinitions,
    });
    try {
      await seed(framework);
    } finally {
      await framework.close();
    }
    const sourceConfig = defineConfig(config, baseDirectory);
    const memories = path.join(sourceConfig.root, "memories");
    await writeFile(path.join(memories, "unreadable.md"), Buffer.from([0xff, 0xfe]));
    await writeFile(
      path.join(memories, "partial.md"),
      "---\nid: partial\nstatus: active\ncategory: rules\nlabels: [Exact Label]\nretiredAt: null\n---\nDiagnosticsignal\n",
    );
    await writeFile(
      path.join(memories, "partial-missing-retirement.md"),
      "---\nid: partial-missing-retirement\nstatus: active\ncategory: rules\nlabels: [Exact Label]\n---\n" +
        `${query} `.repeat(80),
    );
    const facade = await createSourceAccess({
      config: sourceConfig,
      definitions: memoryDefinitions,
    });
    try {
      const raw = await facade.search({ query, topN: 1, types: ["memory"] });
      expect(raw.hits[0]?.id).toBe("partial-missing-retirement");
      const result = await memorySearch(facade, combined);
      expect(result).toMatchObject({
        mode: "source",
        requestedMode: "fulltext",
        complete: false,
        observedCount: 8,
        indexGeneration: null,
        recovery: { code: "SOURCE_ONLY" },
        hits: [{ id: "eligible", fulltextRank: null, memory: { currentGuidance: false } }],
        diagnostics: [],
        filtering: prefiltered,
      });
      expect(result).toHaveProperty(
        "issues",
        expect.arrayContaining([
          expect.objectContaining({ path: "memories/unreadable.md", code: "ENCODING" }),
          expect.objectContaining({ path: "memories/partial.md" }),
          expect.objectContaining({ path: "memories/partial-missing-retirement.md" }),
        ]),
      );
      expect(await memorySearch(facade, { ...combined, query: "diagnosticsignal" })).toMatchObject({
        hits: [],
        diagnostics: [{ id: "partial", partial: true }],
        filtering: prefiltered,
      });
    } finally {
      await facade.close();
    }
  });
});

test("ready source access forwards filters to its indexed search capability", async () => {
  await withTmpDir("memory-ready-prefilter-", async (baseDirectory) => {
    const framework = await ObjectFramework.create({
      baseDirectory,
      config,
      definitions: memoryDefinitions,
    });
    try {
      await seed(framework);
      await framework.resync();
      const facade = await createSourceAccess({
        config: defineConfig(config, baseDirectory),
        definitions: memoryDefinitions,
        factory: async () => framework,
      });
      try {
        await facade.whenReady();
        expect(await memorySearch(facade, combined)).toMatchObject({
          mode: "fulltext",
          indexGeneration: expect.any(Number),
          hits: [{ id: "eligible", fulltextRank: 1 }],
          filtering: prefiltered,
        });
      } finally {
        await facade.close();
      }
    } finally {
      await framework.close();
    }
  });
});

test("strict read-only workflow forwards filters to source ranking", async () => {
  await withTmpDir("memory-strict-prefilter-", async (baseDirectory) => {
    const framework = await ObjectFramework.create({
      baseDirectory,
      config,
      definitions: memoryDefinitions,
    });
    try {
      await seed(framework);
    } finally {
      await framework.close();
    }
    const facade = await createWorkflowRuntime({
      profile: "strict-read-only",
      config: defineConfig(config, baseDirectory),
      definitions: memoryDefinitions,
    });
    try {
      expect(await memorySearch(facade, combined)).toMatchObject({
        mode: "source",
        recovery: { code: "SOURCE_ONLY" },
        hits: [{ id: "eligible" }],
        filtering: prefiltered,
      });
      await expect(memorySearch(facade, { ...combined, mode: "semantic" })).rejects.toMatchObject({
        code: "PROFILE_OPERATION_UNAVAILABLE",
      });
    } finally {
      await facade.close();
    }
  });
});
