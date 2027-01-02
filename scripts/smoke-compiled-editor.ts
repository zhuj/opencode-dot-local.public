import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

const snapshot = z.object({
  checksum: z.string().regex(/^[a-f0-9]{64}$/u),
  document: z.object({
    id: z.string(),
    revision: z.number().int(),
    views: z.record(z.string(), z.object({ name: z.string() })),
  }),
});

async function readListeningUrl(stdout: ReadableStream<Uint8Array>): Promise<URL> {
  const reader = stdout.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new Error("The compiled editor exited before reporting its address.");
      buffered += decoder.decode(value, { stream: true });
      const advertised = /^\[\d+\] dot-local GLSP editor: (http:\/\/127\.0\.0\.1:\d+)\r?\n/m.exec(
        buffered,
      );
      if (advertised?.[1]) return new URL(advertised[1]);
      if (buffered.length > 16_384)
        throw new Error("The editor did not report a loopback address.");
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

async function withEditor(project: string, work: (url: URL) => Promise<void>): Promise<void> {
  const entry = path.resolve(import.meta.dir, "../dist/editor-cli.js");
  const child = Bun.spawn(
    [process.execPath, entry, "--project", project, "--config", "smoke.json", "--port", "0"],
    { cwd: project, stdout: "pipe", stderr: "inherit", timeout: 30_000 },
  );
  try {
    await work(await readListeningUrl(child.stdout));
  } finally {
    child.kill();
    await child.exited;
  }
}

function call(base: URL, route: string, body?: object): Promise<Response> {
  return fetch(new URL(route, base), {
    signal: AbortSignal.timeout(5_000),
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
          body: JSON.stringify(body),
        }),
  });
}

async function smoke(): Promise<void> {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-compiled-editor-"));
  const route = "/api/models/compiled-smoke";
  try {
    await writeFile(
      path.join(project, "smoke.json"),
      JSON.stringify({
        embeddings: { provider: "disabled" },
        sqlite: { driver: "bun" },
      }),
    );
    await withEditor(project, async (url) => {
      const page = await call(url, "/");
      assert.equal(page.status, 200);
      const icon = /<link\b[^>]*\brel="icon"[^>]*\bhref="([^"]+)"/u.exec(await page.text())?.[1];
      assert.equal(icon, "/assets/favicon.svg");
      const favicon = await call(url, icon);
      assert.equal(favicon.status, 200);
      assert.equal(favicon.headers.get("content-type"), "image/svg+xml");
      assert.equal(
        await favicon.text(),
        await readFile(path.resolve(import.meta.dir, "../src/diagrams/client/favicon.svg"), "utf8"),
      );
      const asset = await call(url, "/assets/main.js");
      assert.equal(asset.status, 200);
      assert.match(asset.headers.get("content-type") ?? "", /javascript/);
      assert.ok((await asset.arrayBuffer()).byteLength > 0);
      const created = await call(url, "/api/models", { id: "compiled-smoke", name: "Smoke model" });
      assert.equal(created.status, 201);
      const before = snapshot.parse(await created.json());
      const queried = await call(url, `${route}/query`, {
        expression: "{total: (reduce range(1;5) as $n (0; . + $n)), environment: env}",
        resultKind: "json",
        outputFormat: "yaml",
      });
      assert.equal(queried.status, 200);
      const query = z
        .object({
          values: z.array(z.unknown()),
          formatted: z.string(),
          diagnostics: z.object({
            engine: z.object({ language: z.literal("jq"), version: z.literal("1.8.2") }),
          }),
        })
        .parse(await queried.json());
      assert.deepEqual(query.values, [{ total: 10, environment: {} }]);
      assert.match(query.formatted, /total: 10/);
      const queryAsset = await call(url, "/assets/jq.wasm");
      assert.equal(queryAsset.status, 200);
      assert.equal(queryAsset.headers.get("content-type"), "application/wasm");
      const edit = {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations: [{ kind: "renameView", viewId: "main", name: "Saved in compiled GLSP" }],
      };
      const updated = await call(url, `${route}/changes`, edit);
      assert.equal(updated.status, 200);
      const committed = snapshot.parse(await updated.json());
      assert.equal(committed.document.revision, 1);
      const repeated = await call(url, `${route}/changes`, edit);
      assert.equal(repeated.status, 409);
      const conflicting = await call(url, `${route}/changes`, {
        ...edit,
        operations: [{ kind: "renameView", viewId: "main", name: "Competing rename" }],
      });
      assert.equal(conflicting.status, 409);
      const fresh = snapshot.parse(await (await call(url, route)).json());
      assert.deepEqual(fresh, committed);
      const reviewed = await call(url, `${route}/changes`, {
        expectedRevision: fresh.document.revision,
        expectedChecksum: fresh.checksum,
        operations: [{ kind: "renameView", viewId: "main", name: "Saved after fresh review" }],
      });
      assert.equal(reviewed.status, 200);
      assert.equal(snapshot.parse(await reviewed.json()).document.revision, 2);
    });
    await withEditor(project, async (url) => {
      const reopened = await call(url, route);
      assert.equal(reopened.status, 200);
      const saved = snapshot.parse(await reopened.json());
      assert.equal(saved.document.revision, 2);
      assert.equal(saved.document.views.main?.name, "Saved after fresh review");
    });
    console.log(
      "Compiled managed editor: assets, jq worker/YAML output, favicon, guarded edit, stale-token rejection, fresh retry, and restart passed.",
    );
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

if (import.meta.main) await smoke();
