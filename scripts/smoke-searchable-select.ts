import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dir, "..");
const temporary = path.join(root, ".tmp/searchable-select");
await mkdir(temporary, { recursive: true });
const entry = path.join(temporary, "picker-api.ts");
await Bun.write(
  entry,
  'export {enhanceSearchableSelect} from "../../src/diagrams/client/searchable-select.ts";\n' +
    'export {typeSelectOptions} from "../../src/diagrams/client/type-select-options.ts";\n',
);
const build = await Bun.build({
  entrypoints: [entry],
  outdir: temporary,
  target: "browser",
  format: "esm",
});
if (!build.success) throw new AggregateError(build.logs, "Cannot build dropdown verification.");
const html =
  '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/picker-api.css"></head>' +
  '<body><dialog id="dialog"><form><label for="types">Find in view type</label><fieldset id="outer-fieldset"><fieldset id="fieldset"><select id="types" name="type"></select></fieldset></fieldset><button type="button" id="next">Next</button><label>Wrapped field<select id="wrapped"><option value="alpha">Alpha choice</option><option value="beta">Beta choice</option></select><button type="button">?</button><span aria-hidden="true">Help icon</span></label></form></dialog>' +
  '<script type="module">import {enhanceSearchableSelect,typeSelectOptions} from "/picker-api.js";' +
  'const select=document.getElementById("types"); select.append(new Option("All types",""),' +
  '...typeSelectOptions([{id:"archimate:application",label:"Application component",systemId:"archimate",systemLabel:"ArchiMate"},{id:"archimate:task",label:"Task",systemId:"archimate",systemLabel:"ArchiMate"},{id:"archimate:Task",label:"Task",systemId:"archimate",systemLabel:"ArchiMate"},{id:"safe:task",label:"Task",systemId:"safe",systemLabel:"SAFe"}],{kind:"node"}),' +
  '...typeSelectOptions([{id:"safe:relationship",label:"Depends on",systemId:"safe",systemLabel:"SAFe"}],{kind:"edge"}));' +
  'window.changes=0; select.addEventListener("change",()=>window.changes++); enhanceSearchableSelect(select); enhanceSearchableSelect(document.getElementById("wrapped")); document.getElementById("dialog").showModal(); window.ready=true;' +
  "</script></body></html>";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (!["/picker-api.js", "/picker-api.css"].includes(pathname))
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
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const errors: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.goto(server.url.href);
  await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
  const select = page.locator("#types"),
    search = page.getByRole("combobox", { name: "Filter Find in view type by name" });
  const popup = page.locator(".searchable-select-popup");
  const choices = popup.getByRole("option");
  await select.click();
  await search.waitFor({ state: "visible" });
  assert.deepEqual(await page.locator(".searchable-select-group").allTextContents(), [
    "Nodes",
    "ArchiMate",
    "SAFe",
    "Relationships",
    "SAFe",
  ]);
  await page.screenshot({ path: path.join(temporary, "dropdown-desktop.png") });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.screenshot({ path: path.join(temporary, "dropdown-narrow.png") });
  const narrowBox = await popup.boundingBox();
  assert.ok(
    narrowBox && narrowBox.x >= 0 && narrowBox.x + narrowBox.width <= 360,
    "Picker remains inside a narrow viewport.",
  );
  await page.setViewportSize({ width: 800, height: 600 });
  await search.fill("aPpLi");
  assert.deepEqual(await choices.allTextContents(), ["Application component"]);
  assert.equal(await select.inputValue(), "", "Typing must not commit the first result.");
  await search.press("Enter");
  assert.equal(await select.inputValue(), "archimate:application");
  assert.equal(await page.evaluate(() => (window as unknown as { changes: number }).changes), 1);
  assert.equal(await select.evaluate((element) => document.activeElement === element), true);
  await select.press("Enter");
  await search.fill("task");
  assert.equal(await choices.count(), 3);
  assert.deepEqual(
    new Set(
      await choices.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("aria-label")),
      ),
    ),
    new Set([
      "Nodes › ArchiMate › Task › archimate:task",
      "Nodes › ArchiMate › Task › archimate:Task",
      "Nodes › SAFe › Task",
    ]),
  );
  await search.press("Escape");
  assert.equal(await popup.count(), 0);
  assert.equal(
    await page.locator("#dialog").evaluate((element) => (element as HTMLDialogElement).open),
    true,
    "Escape must not close the parent dialog.",
  );
  assert.equal(await select.inputValue(), "archimate:application");
  await select.evaluate((element) => {
    (element as HTMLSelectElement).value = "safe:task";
  });
  await select.press("ArrowDown");
  assert.equal(
    await popup.getByRole("option", { selected: true }).getAttribute("aria-label"),
    "Nodes › SAFe › Task",
  );
  await search.fill("safe");
  assert.equal(await choices.count(), 0, "Subsystem names must not match type names.");
  assert.equal(await page.getByRole("status").textContent(), "No matching names");
  await search.press("Enter");
  assert.equal(await select.inputValue(), "safe:task");
  await search.fill("depends");
  await search.press("Enter");
  assert.equal(await select.inputValue(), "safe:relationship");
  assert.equal(await page.evaluate(() => (window as unknown as { changes: number }).changes), 2);
  await select.press("ArrowDown");
  await search.press("Tab");
  assert.equal(await popup.count(), 0);
  assert.equal(
    await page.locator("#next").evaluate((element) => document.activeElement === element),
    true,
  );
  await select.click();
  await page.mouse.click(10, 10);
  assert.equal(await popup.count(), 0, "Outside click closes the picker.");
  await select.click();
  await page.locator("#fieldset").evaluate((element) => {
    (element as HTMLFieldSetElement).disabled = true;
  });
  await popup.waitFor({ state: "detached" });
  await page.locator("#fieldset").evaluate((element) => {
    (element as HTMLFieldSetElement).disabled = false;
  });
  await select.click();
  await page.locator("#outer-fieldset").evaluate((element) => {
    (element as HTMLFieldSetElement).disabled = true;
  });
  await popup.waitFor({ state: "detached" });
  await page.locator("#outer-fieldset").evaluate((element) => {
    (element as HTMLFieldSetElement).disabled = false;
  });
  await select.click();
  await select.evaluate((element) => {
    element.replaceChildren(new Option("Fresh option", "fresh"));
  });
  await page.waitForFunction(() =>
    document.querySelector(".searchable-select-option")?.textContent?.includes("Fresh option"),
  );
  assert.equal(await select.inputValue(), "fresh");
  await select.evaluate((element) => {
    (element as HTMLSelectElement).multiple = true;
  });
  await popup.waitFor({ state: "detached" });
  await select.press("ArrowDown");
  assert.equal(await popup.count(), 0, "A select converted to a listbox stays native.");
  await select.evaluate((element) => {
    (element as HTMLSelectElement).multiple = false;
  });
  await select.click();
  await select.evaluate((element) => element.remove());
  await popup.waitFor({ state: "detached" });
  await page.locator("#wrapped").click();
  await page
    .getByRole("combobox", { name: "Filter Wrapped field by name", exact: true })
    .waitFor({ state: "visible" });
  assert.equal(
    await popup.getAttribute("aria-label"),
    "Choose Wrapped field",
    "Nested labels exclude option captions and help controls.",
  );
  await page
    .getByRole("combobox", { name: "Filter Wrapped field by name", exact: true })
    .press("Escape");
  assert.deepEqual(errors, []);
  console.log(
    "Searchable dropdown smoke passed: hierarchy, name search, manual commits, native value updates, keyboard, modal focus, disabled state, option replacement, listbox conversion and cleanup.",
  );
} finally {
  await browser.close();
  server.stop(true);
}
