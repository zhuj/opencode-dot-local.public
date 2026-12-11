import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import {
  graphQueryFixture,
  graphQueryParityCases,
} from "#diagram/__tests__/graph-query-fixtures.js";
import type {
  GraphQueryRequest,
  GraphQueryResult,
  GraphQuerySnapshot,
} from "#diagram/graph-query.js";
import { createQueryRunner, type QueryRunner } from "#diagram/query-runner.js";
import { contentSecurityPolicy } from "#diagram/server/network.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const root = path.resolve(import.meta.dir, "..");
const assets = path.join(root, "dist/editor/assets");
const temporary = path.join(root, ".tmp/query-parity");
await mkdir(temporary, { recursive: true });
if (!(await Bun.file(path.join(assets, "query-worker.js")).exists()))
  throw new Error("Build the editor before running query parity smoke.");
const entry = path.join(temporary, "query-api.ts");
await Bun.write(
  entry,
  'import "../../src/diagrams/client/schema-runtime.ts";\n' +
    'export {createQueryRunner} from "../../src/diagrams/query-runner.ts";\n',
);
const build = await Bun.build({
  entrypoints: [entry],
  outdir: temporary,
  target: "browser",
  format: "esm",
  minify: true,
});
if (!build.success) throw new AggregateError(build.logs, "Cannot build the browser query API.");
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/")
      return new Response(
        '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>Query parity</title></head><body>Query engine verification</body></html>',
        {
          headers: {
            "content-type": "text/html",
            "content-security-policy": contentSecurityPolicy(url.origin),
          },
        },
      );
    if (url.pathname === "/assets/query-api.js")
      return new Response(Bun.file(path.join(temporary, "query-api.js")), {
        headers: { "content-type": "text/javascript" },
      });
    if (!/^\/assets\/[a-zA-Z0-9._-]+$/.test(url.pathname))
      return new Response("Not found", { status: 404 });
    return new Response(Bun.file(path.join(assets, path.basename(url.pathname))), {
      headers: {
        "content-type": url.pathname.endsWith(".wasm") ? "application/wasm" : "text/javascript",
        "content-security-policy": contentSecurityPolicy(url.origin),
      },
    });
  },
});
const runner = createQueryRunner();
const executablePath =
  process.env.CHROMIUM_PATH || Bun.which("chromium") || Bun.which("google-chrome");
const browser = await chromium
  .launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-zygote",
      "--use-gl=angle",
      "--use-angle=swiftshader",
    ],
  })
  .catch(async (error) => {
    runner.dispose();
    await server.stop(true);
    throw new Error(`Set CHROMIUM_PATH to a working Chromium executable. ${error.message}`);
  });

function normalized(result: GraphQueryResult) {
  const { queryId: _queryId, durationMs: _duration, ...diagnostics } = result.diagnostics;
  return { ...result, diagnostics };
}
function failure(error: unknown) {
  return {
    error: {
      code: error && typeof error === "object" ? Reflect.get(error, "code") : undefined,
      message: error instanceof Error ? error.message : String(error),
    },
  };
}

try {
  const page = await browser.newPage();
  const unexpected: string[] = [];
  page.on("pageerror", (error) => unexpected.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") unexpected.push(message.text());
  });
  const cspViolations: unknown[] = [];
  await observeContentSecurityPolicy(page, cspViolations);
  const origin = `http://127.0.0.1:${server.port}`;
  await page.goto(origin);
  await page.evaluate(async (url) => {
    const module = await import(url);
    Reflect.set(globalThis, "parityRunner", module.createQueryRunner());
  }, `${origin}/assets/query-api.js`);
  const { profile, snapshot } = graphQueryFixture();
  const cases = [
    ...graphQueryParityCases(profile),
    { name: "output cap", request: { expression: '"x" * 9000000', resultKind: "json" as const } },
  ];
  for (const fixture of cases) {
    const serverResult = await runner.run(snapshot, fixture.request).then(normalized, failure);
    // Pass the wire JSON, just as fetch does. Browser automation's object transport treats
    // own keys such as __proto__ specially and is not the application's JSON transport.
    const browserResult = await page.evaluate(
      async (wire) => {
        const { snapshot, request } = JSON.parse(wire) as {
          snapshot: GraphQuerySnapshot;
          request: GraphQueryRequest;
        };
        const runner = Reflect.get(globalThis, "parityRunner") as QueryRunner;
        try {
          const result = await runner.run(snapshot, request);
          const { queryId: _id, durationMs: _duration, ...diagnostics } = result.diagnostics;
          return { ...result, diagnostics };
        } catch (error) {
          return {
            error: {
              code: error && typeof error === "object" ? Reflect.get(error, "code") : undefined,
              message: error instanceof Error ? error.message : String(error),
            },
          };
        }
      },
      JSON.stringify({ snapshot, request: fixture.request }),
    );
    assert.deepEqual(browserResult, serverResult, fixture.name);
    process.stdout.write(`PASS browser/Bun: ${fixture.name}\n`);
  }
  const cancellation = await page.evaluate(async (wire) => {
    const snapshot = JSON.parse(wire) as GraphQuerySnapshot;
    const runner = Reflect.get(globalThis, "parityRunner") as QueryRunner;
    const controller = new AbortController();
    try {
      await runner.run(
        snapshot,
        { expression: "def loop: loop; loop", resultKind: "json" },
        {
          signal: controller.signal,
          onProgress(stage) {
            if (stage === "evaluating") setTimeout(() => controller.abort(), 10);
          },
        },
      );
      return "unexpected success";
    } catch (error) {
      return error && typeof error === "object" ? Reflect.get(error, "code") : String(error);
    }
  }, JSON.stringify(snapshot));
  assert.equal(cancellation, "QUERY_CANCELLED");
  const afterCancel = await page.evaluate(
    async (wire) =>
      (
        await (Reflect.get(globalThis, "parityRunner") as QueryRunner).run(JSON.parse(wire), {
          expression: "42",
          resultKind: "json",
        })
      ).values,
    JSON.stringify(snapshot),
  );
  assert.deepEqual(afterCancel, [42]);
  assert.deepEqual(unexpected, [], "No uncaught browser errors");
  assert.deepEqual(cspViolations, [], "No document or query worker CSP violations");
  await page.evaluate(() => (Reflect.get(globalThis, "parityRunner") as QueryRunner).dispose());
  process.stdout.write(
    "Verified " +
      cases.length +
      " browser/Bun cases, worker cancellation/recovery, and the production CSP.\n",
  );
} finally {
  runner.dispose();
  await browser.close();
  await server.stop(true);
}
