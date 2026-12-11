import { afterEach, describe, expect, test } from "bun:test";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "../../lib/config.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })));
});

for (const kind of ["memory", "progress"] as const)
  describe(`${kind} lexical operation isolation`, () => {
    test("listing, fulltext, cache refresh and health do not require a usable local model", async () => {
      const projectRoot = await mkdtemp(path.join(tmpdir(), `dot-local-${kind}-provider-`));
      directories.push(projectRoot);
      const model = path.join(projectRoot, "model-not-installed");
      const config = defineConfig(
        {
          embeddings: {
            provider: "onnx",
            model,
            localFilesOnly: true,
            cacheDir: "unused-model-cache",
          },
        },
        projectRoot,
      );
      const options = {
        projectRoot,
        embeddings: config.embeddings,
        chunking: config.chunking,
        search: config.search,
      };
      const service =
        kind === "memory"
          ? new MemoryFilesService(parseMemoryFilesConfig({ enabled: true }, projectRoot), options)
          : new ProgressFilesService(
              parseProgressFilesConfig({ enabled: true }, projectRoot),
              options,
            );
      try {
        expect(await service.indexStatus()).toMatchObject({
          searchReadiness: {
            lexical: { state: "not-indexed" },
            semantic: {
              providerState: "uninitialized",
              inferenceAssessed: false,
              coverage: { validated: false, coveredDocuments: null, missingDocuments: null },
            },
          },
        });
        expect((await service.list({})).records).toEqual([]);
        await expect(service.search({ query: "anything", mode: "fulltext" })).rejects.toMatchObject(
          {
            code: "CAPABILITY_UNAVAILABLE",
            details: {
              reason: "FILE_INDEX_NOT_READY",
              recovery: { tool: `${kind}_files_refresh`, arguments: {} },
            },
          },
        );
        expect(await service.refreshIndex({ withEmbeddings: false })).toMatchObject({
          complete: true,
        });
        expect(await service.search({ query: "anything", mode: "fulltext" })).toMatchObject({
          effectiveMode: "fulltext",
          hits: [],
        });
        expect(await service.fingerprintIfProvider()).toBeUndefined();
        expect(await service.indexStatus()).toMatchObject({
          searchReadiness: {
            lexical: { state: "indexed", indexedDocuments: 0, sourceComplete: true },
            semantic: { providerState: "uninitialized" },
          },
        });
        await expect(access(model)).rejects.toMatchObject({ code: "ENOENT" });
        // The fixture deliberately cannot initialize a provider, so eager initialization would fail above.
        const initialization = service.providerFor();
        expect(service.providerState()).toBe("initializing");
        await expect(initialization).rejects.toThrow();
        expect(await service.indexStatus()).toMatchObject({
          searchReadiness: { semantic: { providerState: "failed", inferenceAssessed: false } },
        });
      } finally {
        await service.close();
      }
    });
  });
