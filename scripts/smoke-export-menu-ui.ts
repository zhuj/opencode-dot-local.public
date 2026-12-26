/** Real editor export menu: actual files, current-view scope, keyboard/focus and narrow toolbar. Build first. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const repository = path.resolve(import.meta.dir, "..");
const directory = await mkdtemp(path.join(tmpdir(), "export-menu-ui-"));
const artifacts =
  process.env.EXPORT_MENU_UI_ARTIFACTS ?? path.join(repository, ".tmp/export-menu-ui");
await mkdir(artifacts, { recursive: true });
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const downloads: { filename: string; bytes: number; viewId: string }[] = [];

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const created = await app.service.createModel({
    id: "export-menu-ui",
    name: "Export menu verification",
    profileId: "archimate4",
  });
  const operations: Operation[] = [
    { kind: "createView", viewId: "other", name: "Other export view" },
  ];
  for (const [id, label, viewId, x, y, width, height] of [
    ["first", "Prepare", "main", 70, 135, 110, 65],
    ["second", "Review", "main", 250, 210, 110, 65],
    ["owner", "Owner process", "main", 20, 20, 410, 320],
    ["other", "Other view only", "other", 80, 80, 240, 90],
  ] as const) {
    operations.push(
      { kind: "createEntity", entity: { id, label, type: "process", properties: {} } },
      { kind: "addNodeOccurrence", viewId, occurrence: { id, entityId: id, x, y, width, height } },
    );
  }
  for (const [id, type, sourceId, targetId] of [
    ["owns-first", "composition", "owner", "first"],
    ["owns-second", "aggregation", "owner", "second"],
    ["between", "flow", "first", "second"],
  ] as const) {
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type, sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: `edge:${id}`,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
        },
      },
    );
  }
  const before = await app.service.apply(created.document.id, {
    expectedRevision: created.document.revision,
    expectedChecksum: created.checksum,
    operations,
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${app.url}/?model=export-menu-ui&view=main`);
  await page.locator('[data-node-id="node:owner"]').waitFor();
  const trigger = page.locator("#export-view"),
    menu = page.locator("#canvas-context-menu");
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLButtonElement>("#layout-view")?.disabled === false &&
      document.querySelector<HTMLButtonElement>("#export-view")?.disabled === false,
  );
  const currentPage = page;
  const focused = (selector: string) =>
    currentPage.locator(selector).evaluate((element) => element === document.activeElement);
  const open = async () => {
    await trigger.click();
    await menu.waitFor({ state: "visible" });
    assert.equal(await menu.getAttribute("aria-label"), "Export");
    assert.deepEqual(await menu.getByRole("menuitem").allTextContents(), [
      "Export SVG",
      "Export Mermaid…",
    ]);
  };
  const download = async (file: string, viewId: string, action: () => Promise<unknown>) => {
    const [result] = await Promise.all([currentPage.waitForEvent("download"), action()]);
    assert.equal(await result.failure(), null);
    const target = path.join(artifacts, file);
    await result.saveAs(target);
    const content = await readFile(target, "utf8");
    downloads.push({
      filename: result.suggestedFilename(),
      bytes: Buffer.byteLength(content),
      viewId,
    });
    return { content, filename: result.suggestedFilename() };
  };

  phase = "keyboard and dismissal";
  assert.equal(
    await trigger.evaluate((element) => element.previousElementSibling?.id),
    "layout-view",
  );
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await focused('#canvas-context-menu [data-action-id="export-svg"]'), true);
  await page.keyboard.press("End");
  assert.equal(await focused('#canvas-context-menu [data-action-id="export-mermaid"]'), true);
  await page.keyboard.press("Home");
  assert.equal(await focused('#canvas-context-menu [data-action-id="export-svg"]'), true);
  await page.keyboard.press("Escape");
  assert.equal(await menu.isVisible(), false);
  assert.equal(await focused("#export-view"), true);
  await page.keyboard.press("ArrowUp");
  assert.equal(await focused('#canvas-context-menu [data-action-id="export-mermaid"]'), true);
  await page.keyboard.press("Tab");
  assert.equal(await menu.isVisible(), false);
  await open();
  await trigger.click();
  assert.equal(await menu.isVisible(), false);
  assert.equal(await focused("#export-view"), true);
  await open();
  await page.locator("#view-title").click();
  assert.equal(await menu.isVisible(), false);

  phase = "SVG download of current grouped view";
  await open();
  await page.screenshot({ path: path.join(artifacts, "export-menu-desktop.png") });
  const grouped = await download("main.svg", "main", () =>
    menu.getByRole("menuitem", { name: "Export SVG", exact: true }).click(),
  );
  assert.match(grouped.filename, /export-menu-ui.*main.*\.svg$/);
  assert.match(grouped.content, /<svg\b/);
  assert.match(grouped.content, /Owner process/);
  assert.match(grouped.content, /Prepare/);
  assert.match(grouped.content, /Review/);
  assert.doesNotMatch(grouped.content, /Other view only/);
  assert.equal(
    await page.evaluate(
      (svg) =>
        new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")
          ?.textContent ?? null,
      grouped.content,
    ),
    null,
  );
  assert.equal(await menu.isVisible(), false);
  assert.equal(await focused("#export-view"), true);

  phase = "SVG uses newly opened view";
  await page.goto(`${app.url}/?model=export-menu-ui&view=other`);
  await page.locator('[data-node-id="node:other"]').waitFor();
  await open();
  const other = await download("other.svg", "other", () =>
    menu.getByRole("menuitem", { name: "Export SVG", exact: true }).click(),
  );
  assert.match(other.filename, /export-menu-ui.*other.*\.svg$/);
  assert.match(other.content, /Other view only/);
  assert.doesNotMatch(other.content, /Owner process|Prepare|Review/);

  phase = "Mermaid reviewed download and focus restoration";
  await open();
  await menu.getByRole("menuitem", { name: "Export Mermaid…", exact: true }).click();
  const mermaid = page.locator(".mermaid-export-dialog[open]");
  await mermaid.waitFor();
  assert.equal(await menu.isVisible(), false);
  assert.equal(await mermaid.getByLabel("Scope", { exact: true }).inputValue(), "visible");
  await mermaid.getByLabel("Representation", { exact: true }).selectOption("flowchart");
  await mermaid.getByLabel("Target runtime", { exact: true }).selectOption("portable");
  await mermaid.getByRole("button", { name: "Preview export", exact: true }).click();
  await mermaid.getByText(/Export ready ·/).waitFor({ timeout: 60_000 });
  const artifact = await mermaid
    .getByLabel("Export artifact", { exact: true })
    .locator("option")
    .evaluateAll((options) =>
      options
        .map((option) => (option as HTMLOptionElement).value)
        .find((value) => value.endsWith(".mmd")),
    );
  assert(artifact, "Mermaid emits a downloadable source artifact.");
  await mermaid.getByLabel("Export artifact", { exact: true }).selectOption(artifact);
  const source = await download("other.mmd", "other", () =>
    mermaid.getByRole("button", { name: "Download selected file", exact: true }).click(),
  );
  assert.match(source.filename, /\.mmd$/);
  assert.match(source.content, /flowchart/);
  assert.match(source.content, /Other view only/);
  assert.doesNotMatch(source.content, /Owner process|Prepare|Review/);
  await page.keyboard.press("Escape");
  await mermaid.waitFor({ state: "hidden" });
  assert.equal(await focused("#export-view"), true);

  phase = "Actions and Workspace export peers";
  await page.locator("#edit-menu-trigger").click();
  await page.getByLabel("Search diagram actions", { exact: true }).fill("export");
  const actions = page.locator("#editor-actions-dialog[open]");
  assert.equal(await actions.locator('[data-action-id="export-svg"]').count(), 1);
  assert.equal(await actions.locator('[data-action-id="export-mermaid"]').count(), 1);
  await page.keyboard.press("Escape");
  await page.locator("#workspace-menu > summary").click();
  assert.equal(await page.locator("#export-svg").isVisible(), true);
  assert.equal(await page.locator("#export-mermaid").isVisible(), true);
  await page.locator("#workspace-menu > summary").click();

  phase = "narrow menu with selection";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#zoom-fit").click();
  await page.locator('[data-node-id="node:other"] .node-shell').click();
  await page.locator("#selected-actions").waitFor({ state: "visible" });
  await open();
  const dimensions = await page.evaluate(() => {
    const exportControl = document.getElementById("export-view");
    const exportMenu = document.getElementById("canvas-context-menu");
    const toolbar = document.getElementById("editing-toolbar");
    if (!exportControl || !exportMenu || !toolbar) throw new Error("Missing export controls.");
    const trigger = exportControl.getBoundingClientRect();
    const menu = exportMenu.getBoundingClientRect();
    return {
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      toolbarWidth: toolbar.clientWidth,
      toolbarScroll: toolbar.scrollWidth,
      trigger: { left: trigger.left, right: trigger.right },
      menu: { left: menu.left, right: menu.right, bottom: menu.bottom },
      height: innerHeight,
    };
  });
  assert(dimensions.scrollWidth <= dimensions.width, JSON.stringify(dimensions));
  assert(dimensions.toolbarScroll <= dimensions.toolbarWidth, JSON.stringify(dimensions));
  assert(
    dimensions.trigger.left >= 0 && dimensions.trigger.right <= dimensions.width,
    JSON.stringify(dimensions),
  );
  assert(
    dimensions.menu.left >= 0 &&
      dimensions.menu.right <= dimensions.width &&
      dimensions.menu.bottom <= dimensions.height,
    JSON.stringify(dimensions),
  );
  await page.screenshot({ path: path.join(artifacts, "export-menu-narrow.png") });
  await page.keyboard.press("Escape");
  assert.equal(await focused("#export-view"), true);
  phase = "SVG downloads without secure-context crypto APIs";
  // Loopback is a secure context: mask the APIs that ordinary HTTP lacks while
  // leaving the browser's real getRandomValues implementation available.
  await page.addInitScript(() => {
    Object.defineProperties(globalThis.crypto, {
      randomUUID: { value: undefined, configurable: true },
      subtle: { value: undefined, configurable: true },
    });
  });
  await page.goto(`${app.url}/?model=export-menu-ui&view=main`);
  await page.locator('[data-node-id="node:owner"]').waitFor();
  const httpCrypto = await page.evaluate(() => ({
    mode: "HTTP crypto capability simulation on loopback",
    isSecureContext,
    randomUUID: typeof crypto.randomUUID,
    subtle: typeof crypto.subtle,
    getRandomValues: typeof crypto.getRandomValues,
  }));
  assert.equal(httpCrypto.randomUUID, "undefined");
  assert.equal(httpCrypto.subtle, "undefined");
  assert.equal(httpCrypto.getRandomValues, "function");
  for (const attempt of [1, 2]) {
    await open();
    const exported = await download(`http-main-${attempt}.svg`, "main", () =>
      menu.getByRole("menuitem", { name: "Export SVG", exact: true }).click(),
    );
    assert.match(exported.content, /Owner process/);
    assert.match(exported.content, /Prepare/);
    assert.match(exported.content, /Review/);
    assert.equal(
      await page.evaluate(
        (svg) =>
          new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")
            ?.textContent ?? null,
        exported.content,
      ),
      null,
    );
  }
  assert.equal(
    (await app.service.getModel(created.document.id)).checksum,
    before.checksum,
    "Both exports and menus remain read-only.",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ downloads, dimensions, httpCrypto, errors }, null, 2),
  );
  process.stdout.write(
    "PASS Export toolbar: SVG and Mermaid actual downloads, current-view scope, Actions/Workspace peers, keyboard/dismissal/focus, read-only behavior, desktop/narrow menu, HTTP crypto fallback\n",
  );
} catch (error) {
  process.stderr.write(`Export menu phase: ${phase}\n`);
  await page?.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
