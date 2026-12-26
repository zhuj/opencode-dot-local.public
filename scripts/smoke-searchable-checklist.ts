import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dir, ".."),
  temporary = path.join(root, ".tmp/searchable-checklist");
await mkdir(temporary, { recursive: true });
const entry = path.join(temporary, "checklist-api.ts");
await Bun.write(
  entry,
  'export {createSearchableChecklist} from "../../src/diagrams/client/searchable-checklist.ts";\n',
);
const build = await Bun.build({
  entrypoints: [entry],
  outdir: temporary,
  target: "browser",
  format: "esm",
});
if (!build.success) throw new AggregateError(build.logs, "Cannot build checklist verification.");
const html =
  '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/checklist-api.css"></head><body><form id="form"></form>' +
  '<script type="module">import {createSearchableChecklist} from "/checklist-api.js"; window.changes=0; window.submits=0;' +
  'window.checklist=createSearchableChecklist({label:"Starting nodes",options:Array.from({length:240},(_,index)=>({value:"id-"+index,title:"Item "+String(index).padStart(3,"0"),path:["Nodes","Test subsystem","Object type"],detail:"Canonical id-"+index})),value:["id-237"],onChange(){window.changes++}});' +
  'document.getElementById("form").append(window.checklist.element); document.getElementById("form").addEventListener("submit",event=>{event.preventDefault();window.submits++}); window.ready=true;</script></body></html>';
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (!["/checklist-api.js", "/checklist-api.css"].includes(pathname))
      return new Response("Not found", { status: 404 });
    return new Response(Bun.file(path.join(temporary, path.basename(pathname))), {
      headers: { "content-type": pathname.endsWith(".css") ? "text/css" : "text/javascript" },
    });
  },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || Bun.which("chromium") || "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 700, height: 600 } });
const errors: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
interface FixtureWindow {
  ready: boolean;
  changes: number;
  submits: number;
  checklist: { value(): string[] };
}
const values = () => page.evaluate(() => (window as unknown as FixtureWindow).checklist.value());
try {
  await page.goto(server.url.href);
  await page.waitForFunction(() => (window as unknown as FixtureWindow).ready);
  const search = page.getByRole("searchbox", { name: "Filter Starting nodes by name" });
  const choices = page.locator("input[data-choice-id]");
  const selectedOnly = page.getByRole("checkbox", { name: "Selected only in Starting nodes" });
  assert.equal(await choices.count(), 100);
  assert.deepEqual(await values(), ["id-237"]);
  assert.ok((await page.getByRole("status").textContent())?.includes("Showing 100 of 240"));
  await search.fill("ITEM 237");
  assert.equal(await choices.count(), 1);
  assert.equal(await page.locator('[data-choice-id="id-237"]').isChecked(), true);
  await search.fill("Test subsystem");
  assert.equal(await choices.count(), 0);
  assert.deepEqual(await values(), ["id-237"], "Filtering cannot drop hidden selections.");
  await search.fill("ITEM 2");
  await page.getByRole("button", { name: "Select matches (40)", exact: true }).click();
  assert.equal((await values()).length, 40);
  await search.fill("item 20");
  await page.getByRole("button", { name: "Clear matches (10)", exact: true }).click();
  assert.equal((await values()).length, 30);
  assert.ok((await values()).includes("id-237"));
  await search.fill("");
  await page.getByRole("button", { name: "Select matches (240)", exact: true }).click();
  assert.equal(
    (await values()).length,
    240,
    "The bulk label explicitly covers matches on later pages.",
  );
  assert.equal(await choices.count(), 100);
  await page.getByRole("button", { name: "Show 100 more (140 remaining)", exact: true }).click();
  assert.equal(await choices.count(), 200);
  assert.equal(
    await page
      .locator('[data-choice-id="id-100"]')
      .evaluate((element) => document.activeElement === element),
    true,
  );
  await page.getByRole("button", { name: "Show 40 more (40 remaining)", exact: true }).click();
  assert.equal(await choices.count(), 240);
  await selectedOnly.check();
  await search.fill("item 237");
  await page.locator('[data-choice-id="id-237"]').focus();
  await page.keyboard.press("Space");
  assert.equal((await values()).length, 239);
  assert.equal(await choices.count(), 0);
  assert.equal(
    await search.evaluate((element) => document.activeElement === element),
    true,
    "Removing the final selected match restores search focus.",
  );
  await search.fill("");
  await page.getByRole("button", { name: "Clear matches (239)", exact: true }).click();
  assert.deepEqual(await values(), []);
  await selectedOnly.uncheck();
  await page.locator('[data-choice-id="id-0"]').focus();
  await page.keyboard.press("Space");
  assert.deepEqual(await values(), ["id-0"]);
  await search.fill("id-0");
  assert.equal(await choices.count(), 0, "Details and IDs do not match name searches.");
  await search.press("Enter");
  assert.equal(await page.evaluate(() => (window as unknown as FixtureWindow).submits), 0);
  await search.fill("");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.screenshot({ path: path.join(temporary, "checklist-narrow.png") });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
  );
  await page.locator(".searchable-checklist").evaluate((element) => {
    (element as HTMLFieldSetElement).disabled = true;
  });
  assert.equal(await page.locator('[data-choice-id="id-0"]').isDisabled(), true);
  await page.evaluate(async () => {
    const moduleUrl = "/checklist-api.js";
    const { createSearchableChecklist } = await import(moduleUrl);
    const grouped = createSearchableChecklist({
      label: "Shuffled catalog",
      value: [],
      onChange() {},
      options: [
        { value: "rel-b", title: "Zulu", path: ["Relationships", "Beta"] },
        { value: "node-b", title: "Alpha", path: ["Nodes", "Beta"] },
        { value: "node-z", title: "Zebra", path: ["Nodes", "Alpha"] },
        { value: "rel-a", title: "Alpha", path: ["Relationships", "Alpha"] },
        { value: "node-a", title: "Apple", path: ["Nodes", "Alpha"] },
        { value: "node-a", title: "Duplicate identity", path: ["Nodes", "Other"] },
      ],
    });
    grouped.element.id = "shuffled-checklist";
    document.body.append(grouped.element);
  });
  const grouped = page.locator("#shuffled-checklist");
  assert.deepEqual(
    await grouped
      .locator("input[data-choice-id]")
      .evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).value)),
    ["node-a", "node-z", "node-b", "rel-a", "rel-b"],
  );
  assert.deepEqual(
    await grouped.locator(".searchable-checklist-group").allTextContents(),
    ["Nodes", "Alpha", "Beta", "Relationships", "Alpha", "Beta"],
    "Shuffled paths form consolidated, alphabetically ordered groups.",
  );
  await grouped.getByRole("searchbox", { name: "Filter Shuffled catalog by name" }).fill("ALPHA");
  assert.deepEqual(
    await grouped
      .locator("input[data-choice-id]")
      .evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).value)),
    ["node-b", "rel-a"],
    "Ancestor labels do not match the title filter.",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Searchable checklist smoke passed: title-only search, hierarchy, persistent selections, explicit bulk scope, paging, keyboard/focus, narrow layout, and disabled state.",
  );
} finally {
  await browser.close();
  server.stop(true);
}
