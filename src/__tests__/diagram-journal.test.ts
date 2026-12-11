import "reflect-metadata";
import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sourceText, sourceWithModel } from "#diagram/dot-local/config.js";
import { runDiagramRecovery } from "#diagram/dot-local/recover-cli.js";
import { hashSource, SourceFiles } from "#diagram/dot-local/source-files.js";
import { startServer } from "#diagram/server/api.js";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

test("HTTP retains its settled database projection while an interrupted source journal blocks rebuilding", async () => {
  const fixture = await workflowFixture();
  let close: (() => Promise<void>) | undefined;
  try {
    const host = await prepareDiagramHost({
      projectRoot: fixture.directory,
      config: fixture.framework.config,
      facade: fixture.framework,
    });
    const app = await startServer({ ...host, port: 0 });
    close = app.close;
    const before = await app.service.createModel({ id: "journal-test", name: "Journal test" });
    const storage = path.join(host.storageParent, "journal-test", ".local");
    const url = `${app.url}/api/storages/journal-test`;
    const model = `${app.url}/api/models/journal-test`;
    const post = (endpoint: string, body: object) =>
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify(body),
      });
    const settled = await (await fetch(`${url}/status`)).json();
    const originalRows = (
      await (await post(`${url}/index/query`, { table: "studio_views", columns: ["name"] })).json()
    ).rows;
    const publications: Array<[number, string | undefined]> = [];
    const stop = app.service.subscribe((id, snapshot) => {
      if (id === "journal-test")
        publications.push([snapshot.document.revision, snapshot.document.views.main?.name]);
    });
    try {
      const viewPath = "views/main.yaml";
      const manifestPath = ".local.yaml";
      const [oldView, oldManifest] = await Promise.all([
        readFile(path.join(storage, viewPath), "utf8"),
        readFile(path.join(storage, manifestPath), "utf8"),
      ]);
      const view = before.document.views.main;
      if (!view) throw new Error("Expected initial Main view");
      const files = new SourceFiles(storage, {
        existing: true,
        async onPhase(phase, index) {
          if (phase === "published" && index === 0) throw new Error("interrupted diagram write");
        },
      });
      await expect(
        files.withLock(() =>
          files.commit([
            {
              path: viewPath,
              expectedChecksum: hashSource(oldView),
              contents: sourceText({ ...view, name: "Recovered" }, viewPath),
            },
            {
              path: manifestPath,
              expectedChecksum: hashSource(oldManifest),
              contents: sourceWithModel(oldManifest, { ...before.document, revision: 1 }),
            },
          ]),
        ),
      ).rejects.toThrow("interrupted diagram write");

      const readable = await fetch(model);
      expect(readable.status).toBe(200);
      expect(await readable.json()).toMatchObject({
        document: before.document,
        checksum: before.checksum,
      });
      const query = await post(`${url}/index/query`, { table: "studio_views", columns: ["name"] });
      expect(query.status).toBe(200);
      expect((await query.json()).rows).toEqual(originalRows);
      const rejected = await post(`${url}/index/rebuild`, {});
      expect(rejected.status).toBe(409);
      expect(await rejected.json()).toMatchObject({ error: { code: "SOURCE_RECOVERY_REQUIRED" } });
      const blocked = (await (await fetch(`${url}/status`)).json()).index;
      expect(blocked).toMatchObject({ fresh: false, generation: settled.index.generation });
      expect(await files.hasPendingTransaction()).toBe(true);
      expect(publications).toEqual([]);

      await runDiagramRecovery(["--storage", storage]);
      const rebuilt = await post(`${url}/index/rebuild`, {});
      expect(rebuilt.status).toBe(200);
      expect(await rebuilt.json()).toMatchObject({ index: { fresh: true } });
      expect(await (await fetch(model)).json()).toMatchObject({
        document: { revision: 1, views: { main: { name: "Recovered" } } },
      });
      expect(publications).toEqual([[1, "Recovered"]]);
    } finally {
      stop();
    }
  } finally {
    await close?.();
    await fixture.close();
  }
});
