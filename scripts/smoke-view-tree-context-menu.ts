/** Build first, then CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-view-tree-context-menu.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.VIEW_TREE_MENU_ARTIFACTS ??
  path.join(repository, ".tmp/view-tree-context-menu-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "view-tree-context-menu-"));
const modelId = "view-tree-menu";
const errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";

try {
  const server = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  app = server;
  const service = server.service;
  const created = await service.createModel({
    id: modelId,
    name: "View navigation review",
    profileId: "universal",
  });
  const apply = async (operations: Operation[]) => {
    const base = await service.getModel(modelId);
    return service.apply(modelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  const seeded = await apply([
    { kind: "renameView", viewId: "main", name: "Overview" },
    {
      kind: "createEntity",
      entity: { id: "shared", type: "concept", label: "Shared object", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "detail-only", type: "concept", label: "Detail object", properties: {} },
    },
    { kind: "includeObjects", viewId: "main", entityIds: ["shared"], includeRelations: false },
    { kind: "createView", viewId: "detail", name: "Detail & context", parentViewId: "main" },
    {
      kind: "includeObjects",
      viewId: "detail",
      entityIds: ["shared", "detail-only"],
      includeRelations: false,
    },
    { kind: "createView", viewId: "child", name: "Nested view", parentViewId: "detail" },
    {
      kind: "includeObjects",
      viewId: "child",
      entityIds: ["detail-only"],
      includeRelations: false,
    },
    { kind: "createView", viewId: "empty", name: "Empty view" },
  ]);
  assert(created.document.views.main);
  const sharedObjects = structuredClone(seeded.document.entities);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  const ui = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page = ui;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const branch = (id: string) => ui.locator(`#views [data-tree-view-id="${id}"]`).first();
  const row = (id: string) => branch(id).locator(":scope > .view-tree-row");
  const menu = () => ui.locator("#canvas-context-menu");
  const active = () => ui.locator("#views .view-item.active").getAttribute("data-view-id");
  const ready = () => ui.locator("#new-view:not(:disabled)").waitFor();
  const saved = () =>
    ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: "Saved locally" })
      .waitFor({ state: "attached" });
  const model = () => service.getModel(modelId);
  const waitModel = async (check: (snapshot: ModelSnapshot) => boolean): Promise<ModelSnapshot> => {
    const deadline = Date.now() + 15_000;
    do {
      const snapshot = await model();
      if (check(snapshot)) return snapshot;
      await Bun.sleep(25);
    } while (Date.now() < deadline);
    throw new Error(`The model did not reach its expected state during ${phase}.`);
  };
  const openMenu = async (id: string) => {
    await ready();
    await row(id).locator(".view-item").click({ button: "right" });
    await menu().waitFor({ state: "visible" });
  };
  const focusedView = () =>
    ui.evaluate(
      () => document.activeElement?.closest<HTMLElement>("[data-tree-view-id]")?.dataset.treeViewId,
    );
  const visibleMenuBounds = async () => {
    const bounds = await menu().boundingBox(),
      viewport = ui.viewportSize();
    assert(bounds && viewport);
    assert(bounds.x >= 0 && bounds.y >= 0, "The menu must remain inside the viewport.");
    assert(
      bounds.x + bounds.width <= viewport.width + 1 &&
        bounds.y + bounds.height <= viewport.height + 1,
      "Every menu action remains reachable at the viewport edge.",
    );
    return bounds;
  };

  await ui.goto(`${server.url}/?model=${modelId}&view=main`);
  await ready();
  await ui.locator(".workspace-node[data-node-id]").first().waitFor();
  assert.equal(await active(), "main");

  phase = "inactive view pointer and keyboard menu";
  const beforeMenu = (await model()).checksum;
  await openMenu("detail");
  assert.equal(await active(), "main", "Right-clicking an inactive view must not open it.");
  assert.equal(await menu().getAttribute("aria-label"), "Detail & context");
  assert.equal(await branch("detail").getAttribute("aria-haspopup"), "menu");
  assert.deepEqual(await menu().getByRole("menuitem").allTextContents(), [
    "Open view",
    "Open in new window",
    "Rename…",
    "Duplicate…",
    "View properties…",
    "View sources…",
    "Delete view…",
  ]);
  await ui.keyboard.press("End");
  assert.equal(await ui.locator(":focus").getAttribute("data-action-id"), "view-tree-delete");
  await ui.keyboard.press("Home");
  assert.equal(await ui.locator(":focus").getAttribute("data-action-id"), "view-tree-open");
  await ui.keyboard.press("ArrowDown");
  assert.equal(
    await ui.locator(":focus").getAttribute("data-action-id"),
    "view-tree-open-new-window",
  );
  await ui.keyboard.press("ArrowDown");
  assert.equal(await ui.locator(":focus").getAttribute("data-action-id"), "view-tree-rename");
  await visibleMenuBounds();
  await ui.screenshot({ path: path.join(artifacts, "desktop-menu.png") });
  await ui.keyboard.press("Escape");
  await menu().waitFor({ state: "hidden" });
  assert.equal(
    await branch("detail").getAttribute("aria-expanded"),
    "true",
    "Closing the menu must not overwrite the tree’s expansion state.",
  );
  assert(await row("child").isVisible());
  assert.equal(await focusedView(), "detail", "Escape returns focus to the invoked tree row.");
  await ui.keyboard.press("Shift+F10");
  await menu().waitFor({ state: "visible" });
  assert.equal(await active(), "main");
  await ui.keyboard.press("Escape");
  await branch("detail").dispatchEvent("keydown", { key: "ContextMenu", bubbles: true });
  await menu().waitFor({ state: "visible" });
  await ui.keyboard.press("Tab");
  await menu().waitFor({ state: "hidden" });
  await openMenu("child");
  assert.equal(
    await menu().getAttribute("aria-label"),
    "Nested view",
    "Nested rows must not invoke their ancestor’s menu.",
  );
  await ui.locator("#canvas-wrap").click({ position: { x: 12, y: 12 } });
  await menu().waitFor({ state: "hidden" });
  assert.equal(
    (await model()).checksum,
    beforeMenu,
    "Opening, navigating and closing menus must not edit the model.",
  );
  observations.navigation =
    "Pointer, Shift+F10, ContextMenu, arrow keys, Tab, Escape and outside click preserve the active view and model.";

  phase = "rename inactive view";
  await openMenu("detail");
  await menu().getByRole("menuitem", { name: "Rename…", exact: true }).click();
  await ui.locator("#view-dialog[open]").waitFor();
  assert.equal(await ui.locator("#view-name").inputValue(), "Detail & context");
  await ui.locator("#view-name").fill("Renamed detail");
  await ui.locator("#view-submit").click();
  await waitModel((snapshot) => snapshot.document.views.detail?.name === "Renamed detail");
  await ui.locator("#view-dialog").waitFor({ state: "hidden" });
  await saved();
  assert.equal(await active(), "main", "Rename must not activate the renamed view.");
  assert.equal(
    await focusedView(),
    "detail",
    "Rename restores focus after the tree is rerendered.",
  );
  assert.equal((await model()).document.views.main?.name, "Overview");
  observations.rename =
    "Only the clicked view changes; the active canvas and keyboard focus are preserved.";

  phase = "inactive properties and source review";
  await openMenu("detail");
  await menu().getByRole("menuitem", { name: "View properties…", exact: true }).click();
  await ui.locator("#view-manager-dialog[open]").waitFor();
  assert.equal(await ui.locator("#view-property-name").inputValue(), "Renamed detail");
  assert.equal(await active(), "main");
  await ui.locator("#view-property-name").fill("Detailed context");
  await ui.locator("#save-view-properties").click();
  await waitModel((snapshot) => snapshot.document.views.detail?.name === "Detailed context");
  await saved();
  await ui.locator("#view-manager-close").click();
  await ui.locator("#view-manager-dialog").waitFor({ state: "detached" });
  assert.equal(await active(), "main");
  assert.equal(
    await focusedView(),
    "detail",
    "Closing properties resolves the fresh tree row after saving.",
  );
  const beforeSources = (await model()).checksum;
  await openMenu("detail");
  await menu().getByRole("menuitem", { name: "View sources…", exact: true }).click();
  const review = ui.locator("#view-evolution-dialog[open]");
  await review.waitFor();
  assert.equal(await review.getByTestId("view-update-view").inputValue(), "detail");
  assert.equal(
    await review
      .getByRole("tab", { name: "Sources & policy", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  assert.equal(await active(), "main");
  await review.getByRole("button", { name: "Skip for now", exact: true }).click();
  await review.waitFor({ state: "detached" });
  assert.equal(
    (await model()).checksum,
    beforeSources,
    "Inspecting source rules must remain read-only.",
  );
  observations.properties =
    "Properties and source review target the clicked view without activating it.";

  phase = "duplicate then delete only clicked view";
  const source = (await model()).document.views.detail;
  assert(source);
  await openMenu("detail");
  await menu().getByRole("menuitem", { name: "Duplicate…", exact: true }).click();
  await ui.locator("#view-dialog[open]").waitFor();
  await ui.locator("#view-name").fill("Independent copy");
  await ui.locator("#view-submit").click();
  const copied = await waitModel((snapshot) =>
    Object.values(snapshot.document.views).some((view) => view.name === "Independent copy"),
  );
  const copy = Object.values(copied.document.views).find(
    (view) => view.name === "Independent copy",
  );
  assert(copy);
  await ui.waitForFunction(
    (id) => document.querySelector("#views .view-item.active")?.getAttribute("data-view-id") === id,
    copy.id,
  );
  await saved();
  assert.deepEqual(
    Object.values(copy.nodes)
      .map((node) => node.entityId)
      .sort(),
    Object.values(source.nodes)
      .map((node) => node.entityId)
      .sort(),
  );
  await row("main").locator(".view-item").click();
  await ready();
  await ui.waitForFunction(
    () =>
      document.querySelector("#views .view-item.active")?.getAttribute("data-view-id") === "main",
  );
  const withCopy = (await model()).checksum;
  await openMenu(copy.id);
  await menu().getByRole("menuitem", { name: "Delete view…", exact: true }).click();
  const confirmation = ui.getByTestId("confirm-action-dialog");
  await confirmation.waitFor();
  await confirmation.getByTestId("confirm-action-cancel").click();
  await confirmation.waitFor({ state: "hidden" });
  assert.equal((await model()).checksum, withCopy, "Cancelling deletion must not change the view.");
  await openMenu(copy.id);
  await menu().getByRole("menuitem", { name: "Delete view…", exact: true }).click();
  await confirmation.waitFor();
  assert.match((await confirmation.textContent()) ?? "", /Independent copy/);
  await confirmation.getByTestId("confirm-action-confirm").click();
  const afterDelete = await waitModel((snapshot) => !snapshot.document.views[copy.id]);
  await saved();
  assert.equal(await active(), "main", "Deleting an inactive view must preserve the active view.");
  assert.deepEqual(
    afterDelete.document.entities,
    sharedObjects,
    "View commands never delete shared model objects.",
  );
  assert(afterDelete.document.views.detail && afterDelete.document.views.child);
  observations.duplicateDelete =
    "Duplicate opens an independent copy; confirmed deletion targets only that view and preserves shared objects.";

  phase = "all model restrictions and explicit open";
  await openMenu("@all");
  for (const name of ["Rename…", "View sources…", "Delete view…"])
    assert(
      await menu().getByRole("menuitem", { name, exact: true }).isDisabled(),
      `${name} is unavailable on automatic All model.`,
    );
  assert.equal(
    await menu().getByRole("menuitem", { name: "Duplicate…", exact: true }).isDisabled(),
    false,
  );
  assert.match(
    (await menu().textContent()) ?? "",
    /All model is automatic|All model always includes/,
  );
  await ui.keyboard.press("Escape");
  await openMenu("child");
  await menu().getByRole("menuitem", { name: "Open view", exact: true }).click();
  await ui.waitForFunction(
    () =>
      document.querySelector("#views .view-item.active")?.getAttribute("data-view-id") === "child",
  );
  await ready();
  await row("main").locator(".view-item").click();
  await ui.waitForFunction(
    () =>
      document.querySelector("#views .view-item.active")?.getAttribute("data-view-id") === "main",
  );
  await ready();
  observations.protections =
    "Protected All model commands are visibly explained; only explicit Open changes the active view.";

  phase = "stale menu and viewport bounds";
  await openMenu("detail");
  await apply([{ kind: "renameView", viewId: "detail", name: "Updated by another writer" }]);
  await menu().waitFor({ state: "hidden" });
  await row("detail")
    .locator(".view-item")
    .filter({ hasText: "Updated by another writer" })
    .waitFor();
  await ready();
  await row("detail").locator(".view-tree-menu-trigger").click();
  await menu().waitFor({ state: "visible" });
  assert.equal(await menu().getAttribute("aria-label"), "Updated by another writer");
  await ui.keyboard.press("Escape");
  await ui.setViewportSize({ width: 780, height: 620 });
  if (!(await ui.locator("#views").isVisible())) {
    const rail = ui.locator('[data-right-rail-toggle="views"]');
    if (await rail.isVisible()) await rail.click();
    else if ((await ui.locator("#toggle-views-section").getAttribute("aria-expanded")) !== "true")
      await ui.locator("#toggle-views-section").click();
  }
  await openMenu("empty");
  observations.narrowBounds = await visibleMenuBounds();
  assert.equal(await ui.locator(":focus").getAttribute("role"), "menuitem");
  await ui.screenshot({ path: path.join(artifacts, "narrow-menu.png") });
  await ui.keyboard.press("Escape");
  assert.equal(await focusedView(), "empty");
  assert.equal(await active(), "main");
  await openMenu("empty");
  await ui.locator("#views-section-content").evaluate((element) => {
    if (element.scrollHeight <= element.clientHeight)
      throw new Error("The narrow fixture must have a scrollable view tree.");
    element.scrollTop = element.scrollTop > 0 ? 0 : element.scrollHeight;
  });
  await menu().waitFor({ state: "hidden" });
  observations.staleAndResponsive =
    "Concurrent edits invalidate the menu; narrow positioning and focus survive a preceding scroll, while subsequent scrolling dismisses it.";

  phase = "combined view and layout UX review";
  await ui.setViewportSize({ width: 1440, height: 1000 });
  await row("detail").locator(".view-item").click();
  await ui.waitForFunction(
    () =>
      document.querySelector("#views .view-item.active")?.getAttribute("data-view-id") === "detail",
  );
  await ready();
  const beforeReview = (await model()).checksum;
  assert.equal(
    await ui.locator("#toggle-diagram-tools").count(),
    0,
    "View settings replace the redundant Settings dropdown.",
  );
  for (const id of ["auto-edge", "layout-view"]) {
    assert(await ui.locator(`#${id}`).getAttribute("aria-label"));
    assert(await ui.locator(`#${id}`).getAttribute("title"));
  }
  await ui.locator("#view-menu > summary").click();
  assert.deepEqual(await ui.locator("#edge-overlap option").allTextContents(), [
    "Use padding",
    "Allow same type overlap",
    "Allow overlap",
  ]);
  assert.equal(await ui.locator("#connection-routing").inputValue(), "smooth");
  await ui.screenshot({ path: path.join(artifacts, "desktop-view-settings.png") });
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#layout-view").click();
  await menu().getByRole("menuitem", { name: "Tidy hierarchy…", exact: true }).click();
  const layout = ui.locator(".layout-dialog[open]");
  await layout.waitFor();
  await layout.locator('.layout-preview[data-layout-state="ready"]').waitFor();
  for (const [option, value] of [
    ["node-to-node-distance", "24"],
    ["node-to-edge-distance", "10"],
    ["edge-to-edge-distance", "18"],
  ] as const)
    assert.equal(await layout.locator(`[data-layout-option="${option}"]`).inputValue(), value);
  assert.equal(
    await layout.locator('[data-layout-option="respect-pinned-nodes"]').isChecked(),
    false,
  );
  assert.equal(
    await layout.locator('[data-layout-option="preserve-manual-routes"]').isChecked(),
    false,
  );
  await ui.screenshot({ path: path.join(artifacts, "desktop-layout.png") });
  await ui.setViewportSize({ width: 780, height: 620 });
  assert(
    await layout.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    "The narrow layout dialog must not overflow horizontally.",
  );
  const narrowApply = await layout
    .getByRole("button", { name: "Apply layout", exact: true })
    .boundingBox();
  assert(
    narrowApply && narrowApply.y >= 0 && narrowApply.y + narrowApply.height <= 620,
    "The layout action remains reachable while the narrow dialog scrolls.",
  );
  await ui.screenshot({ path: path.join(artifacts, "narrow-layout.png") });
  await layout.getByRole("button", { name: "Cancel", exact: true }).click();
  await layout.waitFor({ state: "detached" });
  await ui.setViewportSize({ width: 780, height: 620 });
  await ui.locator("#view-menu > summary").click();
  await ui.screenshot({ path: path.join(artifacts, "narrow-view-settings.png") });
  await ui.locator("#view-menu > summary").click();
  assert.equal(
    (await model()).checksum,
    beforeReview,
    "Reviewing view defaults and cancelling layout preview must not change the model.",
  );
  observations.combinedUX =
    "One scoped View settings surface, concise accessible toolbar icons, exact overlap labels, adjacent distance controls, and explicit layout protections.";

  phase = "locate a distant active view without reopening it";
  await ui.setViewportSize({ width: 1440, height: 1000 });
  const nesting = ["locate-root", "locate-level-1", "locate-level-2", "locate-leaf"];
  const target = "locate-leaf";
  await apply([
    ...Array.from(
      { length: 45 },
      (_, index): Operation => ({
        kind: "createView",
        viewId: `locate-pad-${index}`,
        name: `Padding view ${index}`,
      }),
    ),
    ...nesting.map((viewId, index): Operation => {
      const parentViewId = nesting[index - 1];
      return {
        kind: "createView",
        viewId,
        name: `ZZ Locate level ${index}`,
        ...(parentViewId === undefined ? {} : { parentViewId }),
      };
    }),
    {
      kind: "addNodeOccurrence",
      viewId: target,
      includeRelations: false,
      occurrence: {
        id: "locate-object",
        entityId: "detail-only",
        x: 80,
        y: 80,
        width: 140,
        height: 70,
      },
    },
  ]);
  const home = `${server.url}/?model=${modelId}`;
  await ui.goto(`${home}&view=main`);
  await ready();
  const collapse = async (id: string) => {
    if ((await branch(id).getAttribute("aria-expanded")) === "true")
      await row(id).locator(".view-tree-toggle").click();
    assert.equal(await branch(id).getAttribute("aria-expanded"), "false");
  };
  await collapse("main");
  await collapse("locate-root");
  await ui.goto(`${home}&view=${target}&select=node%3Alocate-object`);
  await row(target).waitFor({ state: "attached" });
  assert.equal(await active(), target);
  assert.equal(await branch("main").getAttribute("aria-expanded"), "false");
  const selection = ui.locator('.workspace-node.selected[data-node-id="node:locate-object"]');
  await selection.waitFor();
  await ui.setViewportSize({ width: 780, height: 620 });
  if (!(await ui.locator("#views").isVisible())) {
    const rail = ui.locator('[data-right-rail-toggle="views"]');
    if (await rail.isVisible()) await rail.click();
    else await ui.locator("#toggle-views-section").click();
  }
  await collapse("locate-root");
  await apply([{ kind: "renameView", viewId: "locate-pad-0", name: "Padding view 00" }]);
  await row("locate-pad-0")
    .getByText("Padding view 00", { exact: true })
    .waitFor({ state: "attached" });
  assert.equal(await row(target).count(), 0);
  const scroller = ui.locator("#views-section-content");
  await scroller.evaluate((element) => {
    element.scrollTop = 0;
  });
  const navigationState = () =>
    ui.evaluate(() => ({ url: location.href, entries: history.length }));
  const beforeLocate = await navigationState();
  await ui.locator("#locate-current-view").click();
  const viewportPosition = async () => {
    const content = await scroller.boundingBox(),
      located = await row(target).boundingBox();
    assert(content && located);
    assert(
      located.y >= content.y - 1 && located.y + located.height <= content.y + content.height + 1,
    );
    assert.equal(await focusedView(), target);
    return scroller.evaluate((element) => element.scrollTop);
  };
  const locatedPosition = await viewportPosition();
  assert(locatedPosition > 0);
  assert.equal(await branch("main").getAttribute("aria-expanded"), "false");
  await apply([{ kind: "renameView", viewId: "locate-pad-0", name: "Padding view 00 updated" }]);
  await row("locate-pad-0").getByText("Padding view 00 updated").waitFor({ state: "attached" });
  assert.equal(await viewportPosition(), locatedPosition, "An ordinary redraw preserves scroll.");
  assert.deepEqual(await navigationState(), beforeLocate);
  assert.equal(await selection.count(), 1);
  observations.locate =
    "Deep links reveal only their ancestors; locating in the compact drawer preserves the active view, selection, and history through a redraw.";

  assert.deepEqual(errors, [], "The view menu must not produce browser errors.");
  assert.deepEqual(
    cspViolations,
    [],
    "The view menu must preserve the application content security policy.",
  );
  await rm(path.join(artifacts, "failure.json"), { force: true });
  await rm(path.join(artifacts, "failure.png"), { force: true });
  await writeFile(
    path.join(artifacts, "results.json"),
    `${JSON.stringify({ status: "passed", observations, errors, cspViolations }, null, 2)}\n`,
  );
  process.stdout.write(
    `${JSON.stringify({ status: "passed", observations, artifacts }, null, 2)}\n`,
  );
} catch (error) {
  await page?.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify({ phase, error: String(error), observations, errors, cspViolations }, null, 2)}\n`,
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
