import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { graphQueryFixture } from "#diagram/__tests__/graph-query-fixtures.js";
import type { ViewSource } from "#diagram/contracts.js";
import { contentSecurityPolicy } from "#diagram/server/network.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

// Build the editor first. This exercises the real browser worker, not a mocked validator.
const root = path.resolve(import.meta.dir, "..");
const assets = path.join(root, "dist/editor/assets");
const temporary = path.join(root, ".tmp/jq-editors-smoke");
await mkdir(temporary, { recursive: true });
if (!(await Bun.file(path.join(assets, "query-worker.js")).exists()))
  throw new Error("Build the editor before running this smoke.");
const entry = path.join(temporary, "query-editor-api.ts");
await Bun.write(
  entry,
  [
    'import "../../src/diagrams/client/schema-runtime.ts";',
    'export {createJqEditor} from "../../src/diagrams/client/jq-editor.ts";',
    'export {openViewFilterDialog} from "../../src/diagrams/client/dynamic-view-ui.ts";',
  ].join("\n"),
);
const built = await Bun.build({
  entrypoints: [entry],
  outdir: temporary,
  target: "browser",
  format: "esm",
});
if (!built.success) throw new AggregateError(built.logs, "Cannot build focused jq editor harness.");
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    const headers = { "content-security-policy": contentSecurityPolicy(url.origin) };
    if (url.pathname === "/")
      return new Response(
        '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/assets/query-editor-api.css"><title>jq editor checks</title></head><body><button id="return-focus">Open editor</button><main id="fixture"></main></body></html>',
        { headers: { ...headers, "content-type": "text/html" } },
      );
    if (!/^\/assets\/[a-zA-Z0-9._-]+$/.test(url.pathname))
      return new Response("Not found", { status: 404 });
    const name = path.basename(url.pathname);
    const filename = name.startsWith("query-editor-api.")
      ? path.join(temporary, name)
      : path.join(assets, name);
    return new Response(Bun.file(filename), {
      headers: {
        ...headers,
        "content-type": name.endsWith(".css")
          ? "text/css"
          : name.endsWith(".wasm")
            ? "application/wasm"
            : "text/javascript",
      },
    });
  },
});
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
    await server.stop(true);
    throw error;
  });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors: string[] = [],
    csp: unknown[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(page, csp);
  const origin = `http://127.0.0.1:${server.port}`;
  await page.goto(origin);
  await page.evaluate(async (url) => {
    Reflect.set(window, "jqApi", await import(url));
  }, `${origin}/assets/query-editor-api.js`);

  await page.evaluate(() => {
    const api = Reflect.get(window, "jqApi");
    Reflect.set(window, "validationRequests", 0);
    const memo = api.createJqEditor({
      label: "Memo under test",
      value: ".nodes | map(.id)",
      help: "Raw expression.",
      onValidate() {
        Reflect.set(window, "validationRequests", Reflect.get(window, "validationRequests") + 1);
      },
    });
    Reflect.set(window, "memo", memo);
    const after = document.createElement("button");
    after.id = "after-memo";
    after.textContent = "After memo";
    const host = document.querySelector("#fixture");
    if (!host) throw new Error("Missing memo fixture host.");
    host.append(memo.element, after);
    memo.input.focus();
    memo.input.setSelectionRange(2, 7);
  });
  const memo = page.getByLabel("Memo under test", { exact: true });
  await page.getByRole("button", { name: "Expand Memo under test", exact: true }).click();
  assert.deepEqual(
    await memo.evaluate((input: HTMLTextAreaElement) => [
      input === document.activeElement,
      input.selectionStart,
      input.selectionEnd,
      input.value,
    ]),
    [true, 2, 7, ".nodes | map(.id)"],
  );
  await page.getByRole("button", { name: "Collapse Memo under test", exact: true }).click();
  await memo.press("Control+Enter");
  assert.equal(await page.evaluate(() => Reflect.get(window, "validationRequests")), 1);
  assert.equal(await memo.inputValue(), ".nodes | map(.id)");
  await memo.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "after-memo");
  await page.evaluate(() => {
    Reflect.get(window, "memo").setValidation({
      state: "error",
      message: "Actual evaluator diagnostic",
    });
  });
  assert.equal(await memo.getAttribute("aria-invalid"), "true");
  assert.equal(await memo.inputValue(), ".nodes | map(.id)");
  await page.evaluate(() => document.querySelector("#fixture")?.replaceChildren());

  const { profile, document: modelDocument } = graphQueryFixture();
  const fixture = {
    profile,
    snapshot: { document: modelDocument, checksum: "focused-editor-fixture" },
  };
  async function open(source: ViewSource) {
    await page.locator("#return-focus").focus();
    await page.evaluate((serialized) => {
      const { fixture, source } = JSON.parse(serialized) as {
        fixture: { profile: unknown; snapshot: unknown };
        source: unknown;
      };
      Reflect.get(window, "jqApi").openViewFilterDialog({
        ...fixture,
        viewId: "main",
        value: { mode: "select", sources: [source] },
        apply(value: unknown) {
          Reflect.set(window, "appliedFilter", value);
          return true;
        },
        clear() {},
      });
    }, JSON.stringify({ fixture, source }));
  }
  const dialog = page.getByRole("dialog", { name: "Filter this view" });
  const apply = dialog.getByRole("button", { name: "Apply filter", exact: true });
  async function validated() {
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLButtonElement>('dialog button[type="submit"]')?.disabled ===
        false,
    );
  }
  async function invalid() {
    await page.waitForFunction(
      () => !!document.querySelector('.jq-editor[data-validation="error"]'),
    );
    assert.equal(await apply.isDisabled(), true);
  }
  const source: ViewSource = {
    id: "filter",
    nodeFilters: [{ field: "title", operator: "contains", value: "Payments" }],
  };
  await open(source);
  await validated();
  await dialog.getByRole("button", { name: "Convert node condition 1 to jq", exact: true }).click();
  const predicate = dialog.getByLabel("Node condition 1 predicate", { exact: true });
  assert.match(await predicate.inputValue(), /Payments/);
  await validated();
  assert.match(
    (await dialog.locator(".dynamic-query-preview").textContent()) ?? "",
    /Payments API/,
  );
  await dialog.getByRole("button", { name: "Restore builder", exact: true }).click();
  assert.equal(
    await dialog.getByLabel("Node condition 1 value", { exact: true }).inputValue(),
    "Payments",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

  const authored = '{nodeIds:["b"],edgeIds:[]} # keep this raw draft';
  await open({ ...source, expression: authored });
  await validated();
  await dialog.getByRole("tab", { name: "Builder", exact: true }).click();
  await dialog.getByRole("button", { name: "Use builder rules instead", exact: true }).click();
  await dialog
    .locator(".dynamic-query-conversion")
    .getByRole("button", { name: "To jq", exact: true })
    .click();
  const query = dialog.getByLabel("Graph selection query (jq)", { exact: true });
  assert.equal(await query.evaluate((node) => node === document.activeElement), true);
  assert.notEqual(await query.inputValue(), authored);
  await validated();
  assert.match(
    (await dialog.locator(".dynamic-query-preview").textContent()) ?? "",
    /Payments API/,
  );
  await dialog.getByRole("button", { name: "Restore previous jq", exact: true }).click();
  assert.equal(await query.inputValue(), authored);
  await validated();
  assert.match(
    (await dialog.locator(".dynamic-query-preview").textContent()) ?? "",
    /Billing worker/,
  );

  await query.fill(".nodes | [");
  await invalid();
  assert.equal(await query.inputValue(), ".nodes | [");
  await query.fill("{nodeIds:[],edgeIds:[]}, {nodeIds:[],edgeIds:[]}");
  await invalid();
  assert.match((await dialog.locator(".dynamic-query-preview").textContent()) ?? "", /exactly one/);
  await query.fill("def forever: forever; forever");
  await page.waitForTimeout(250); // Let the real worker begin, then replace its non-terminating query.
  assert.equal(await apply.isDisabled(), true);
  await query.fill('{nodeIds:["a"],edgeIds:[]}');
  assert.equal(await apply.isDisabled(), true);
  await validated();
  assert.match(
    (await dialog.locator(".dynamic-query-preview").textContent()) ?? "",
    /Payments API/,
  );
  assert.equal(await query.getAttribute("aria-invalid"), "false");

  await query.fill(".nodes | [");
  await invalid();
  await dialog.getByLabel("Enable this source", { exact: true }).uncheck();
  await validated();
  assert.match(
    (await dialog.locator(".jq-editor-status").textContent()) ?? "",
    /excluded from the preview/,
  );
  assert.equal(await dialog.locator(".jq-editor").getAttribute("data-validation"), "idle");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "return-focus");

  await open({ ...source, expression: "def forever: forever; forever" });
  await page.waitForTimeout(250);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator("dialog").count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(csp, []);
  process.stdout.write(
    "PASS jq memo keyboard/focus; condition and source conversion; restore drafts; syntax/shape errors; stale validation; disabled source; close cancellation\n",
  );
} finally {
  await browser.close();
  await server.stop(true);
}
