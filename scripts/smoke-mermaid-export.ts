/** Pin/runtime verification and shared dialog behavior, independent of other editor feature bundles. */
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dir, ".."),
  directory = await mkdtemp(path.join(tmpdir(), "mermaid-export-browser-"));
const output = path.join(root, ".tmp/mermaid-export");
await mkdir(output, { recursive: true });
const built = await Bun.build({
  entrypoints: [path.join(root, "src/diagrams/__tests__/mermaid-export-browser.ts")],
  outdir: directory,
  target: "browser",
  format: "esm",
  minify: false,
});
if (!built.success) throw new AggregateError(built.logs, "Mermaid fixture browser build failed");
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/")
      return new Response(
        '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/mermaid-export-browser.css"><button id="open">Open export</button><script type="module" src="/mermaid-export-browser.js"></script>',
        { headers: { "Content-Type": "text/html" } },
      );
    if (!/^\/mermaid-export-browser\.(?:js|css)$/.test(url.pathname))
      return new Response("Not found", { status: 404 });
    return new Response(Bun.file(path.join(directory, url.pathname.slice(1))));
  },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(server.url.href);
  await page.waitForFunction(
    () => typeof Reflect.get(globalThis, "runMermaidFixtures") === "function",
  );
  const reports = await page.evaluate(async () => Reflect.get(globalThis, "runMermaidFixtures")());
  await writeFile(path.join(output, "runtime-report.json"), JSON.stringify(reports, null, 2));
  for (const report of reports) {
    assert.equal(report.emitted, report.target, JSON.stringify(report));
    assert.equal(report.verification.syntax, "passed", JSON.stringify(report));
    assert.equal(report.verification.render, "passed", JSON.stringify(report));
    assert(report.previews > 0, JSON.stringify(report));
    assert.equal(report.unsafeMarkup, false);
    process.stdout.write(`PASS ${report.target}: parsed and rendered by Mermaid 12.4.1\n`);
  }
  await page.locator("#open").focus();
  await page.evaluate(() => Reflect.get(globalThis, "openMermaidFixtureUI")());
  await page.getByLabel("Snapshot", { exact: true }).selectOption("working");
  await page.getByRole("button", { name: "Preview export", exact: true }).click();
  await page.getByText(/Export ready ·/).waitFor({ timeout: 60_000 });
  assert.equal(
    await page
      .getByRole("button", { name: "Download complete bundle (JSON)", exact: true })
      .isDisabled(),
    false,
  );
  await page.getByLabel("Export review panel").selectOption("diagnostics");
  await page.getByText(/syntax passed, render passed/).waitFor();
  await page.screenshot({ path: path.join(output, "export-dialog.png"), fullPage: true });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog").count(), 0);
  assert.equal(
    await page.locator("#open").evaluate((element) => element === document.activeElement),
    true,
  );
  assert.deepEqual(errors, []);
  process.stdout.write(
    "PASS export dialog working snapshot, diagnostics, enabled download, Escape, and focus restoration\n",
  );
} finally {
  await browser.close();
  await server.stop(true);
  await rm(directory, { recursive: true, force: true });
}
