/**
 * Real-browser workspace checks against an isolated synthetic model.
 * Build first, then run: CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-workspace-ui.ts
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ChangeSet, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.WORKSPACE_UI_ARTIFACTS ?? path.join(repository, ".tmp/workspace-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "workspace-ui-browser-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const errorStacks: string[] = [];
const observations: Record<string, unknown> = {};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function until(check: () => Promise<boolean> | boolean, message: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(message);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const base = await app.service.createModel({
    id: "workspace-ui",
    name: "Workspace usability",
    profileId: "mindmap",
  });
  const profile = app.service.getModelProfile(base.document);
  const viewTypes = (profile.viewTypes ?? []).filter((type) => type.systemId);
  const subsystemTypes = [
    ...new Map(viewTypes.map((type) => [type.systemId, type])).values(),
  ].filter((type) => ["archimate", "dfd", "bpmn"].includes(type.systemId ?? ""));
  assert(subsystemTypes.length >= 2, "The fixture needs views from multiple subsystems.");
  const primaryType = subsystemTypes[0];
  assert(primaryType);
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: { id: "topic", type: "topic", label: "A shared model object", properties: {} },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "topic", entityId: "topic", x: 80, y: 80, width: 200, height: 80 },
    },
    {
      kind: "createView",
      viewId: "general-detail",
      name: "General detail",
      parentViewId: "main",
    },
    ...subsystemTypes.map(
      (type, index): Operation => ({
        kind: "createView",
        viewId: `view-${type.systemId}`,
        name: `${type.systemLabel} overview`,
        viewTypeId: type.id,
        ...(index === 0 ? { parentViewId: "general-detail" } : {}),
      }),
    ),
  ];
  operations.push(
    {
      kind: "createEntity",
      entity: { id: "peer", type: "topic", label: "Another shared object", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "shared-link",
        type: "parent",
        sourceId: "topic",
        targetId: "peer",
        properties: {},
      },
    },
  );
  for (const [id, name, parent] of [
    ["delete-parent", "Delete parent", "main"],
    ["delete-child", "Delete child", "delete-parent"],
    ["delete-active", "Delete active", "main"],
    ["delete-rejected", "Deletion can be rejected", "main"],
  ] as const) {
    operations.push(
      { kind: "createView", viewId: id, name, parentViewId: parent },
      {
        kind: "addNodeOccurrence",
        viewId: id,
        includeRelations: false,
        occurrence: { id: "topic", entityId: "topic", x: 80, y: 80, width: 200, height: 80 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: id,
        includeRelations: false,
        occurrence: { id: "peer", entityId: "peer", x: 360, y: 80, width: 200, height: 80 },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: id,
        occurrence: {
          id: "shared-link",
          relationshipId: "shared-link",
          sourceOccurrenceId: "topic",
          targetOccurrenceId: "peer",
        },
      },
    );
  }
  const seeded = await app.service.apply(base.document.id, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  let expectedHttp422 = 0;
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (
      message.type() !== "error" ||
      message.text().includes("Deliberate view deletion rejection.")
    )
      return;
    if (
      expectedHttp422 &&
      /Failed to load resource: the server responded with a status of 422/.test(message.text())
    ) {
      expectedHttp422--;
      return;
    }
    errors.push(message.text());
    for (const argument of message.args())
      void argument
        .evaluate((value) => (value instanceof Error ? value.stack : undefined))
        .then((stack) => {
          if (stack) errorStacks.push(stack);
        })
        .catch(() => {});
  });
  let holdWrites = false;
  const posts: ChangeSet[] = [];
  const writes: {
    body: ChangeSet;
    decision: ReturnType<typeof deferred<"commit" | "reject">>;
    done: ReturnType<typeof deferred<void>>;
  }[] = [];
  await ui.route("**/api/models/workspace-ui/changes", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as ChangeSet;
    posts.push(body);
    if (!holdWrites) return route.continue();
    const write = { body, decision: deferred<"commit" | "reject">(), done: deferred<void>() };
    writes.push(write);
    try {
      if ((await write.decision.promise) === "reject") {
        expectedHttp422++;
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "VALIDATION",
              message: "Deliberate view deletion rejection.",
              details: [],
            },
          }),
        });
      } else await route.fulfill({ response: await route.fetch() });
    } finally {
      write.done.resolve();
    }
  });
  const url = app.url;
  const model = async (): Promise<ModelSnapshot> =>
    (await ui.request.get(`${url}/api/models/workspace-ui`)).json();
  const width = async (selector: string) => {
    const bounds = await ui.locator(selector).boundingBox();
    assert(bounds, `${selector} must be visible.`);
    return bounds.width;
  };
  const height = async (selector: string) => {
    const bounds = await ui.locator(selector).boundingBox();
    assert(bounds, `${selector} must be visible.`);
    return bounds.height;
  };
  const drag = async (selector: string, dx: number, dy: number) => {
    const bounds = await ui.locator(selector).boundingBox();
    assert(bounds, `${selector} must be reachable.`);
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await ui.mouse.move(x, y);
    await ui.mouse.down();
    await ui.mouse.move(x + dx, y + dy, { steps: 8 });
    await ui.mouse.up();
  };
  const expanded = async (selector: string, value: boolean) => {
    await ui.waitForFunction(
      ({ selector, value }) =>
        document.querySelector(selector)?.getAttribute("aria-expanded") === String(value),
      { selector, value },
    );
  };
  // Two zones on the left: the very-left rail lists the collapsed
  // sections (shown whenever at least one section is collapsed), and the
  // opened panel beside it shows only the open sections. Sections toggle
  // independently, so several may be open at once; expanding one never
  // collapses another.
  const collapseAllSections = async () => {
    for (const section of ["models", "views", "palette"]) {
      const toggle = ui.locator(`#toggle-${section}-section`);
      if ((await toggle.getAttribute("aria-expanded")) === "true") await toggle.click();
    }
    await ui.waitForFunction(
      () => document.querySelector("#sidebar")?.getAttribute("data-collapsed") === "true",
    );
  };
  const expandSection = async (section: string) => {
    const toggle = ui.locator(`#toggle-${section}-section`);
    if ((await toggle.getAttribute("aria-expanded")) === "true") return;
    const rail = ui.locator(`#toggle-${section}-section-rail`);
    if (await rail.isVisible()) await rail.click();
    else await toggle.click();
    await expanded(`#toggle-${section}-section`, true);
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  const confirmDelete = async (
    id: string,
    accept: boolean,
    expectedName: string,
    ownDraft = false,
  ) => {
    const clicked = ui
      .locator(`#view-manager-table tr[data-view-id="${id}"] [data-action="delete"]`)
      .click();
    const dialog = ui.getByTestId("confirm-action-dialog");
    await dialog.waitFor();
    const message = (await dialog.textContent()) ?? "";
    assert(message.includes(`“${expectedName}”`));
    assert.match(message, /All shared objects and relationships remain/);
    assert.equal(message.includes("Unsaved property changes"), ownDraft);
    await (accept
      ? dialog.getByTestId("confirm-action-confirm")
      : dialog.getByTestId("confirm-action-cancel")
    ).click();
    await clicked;
  };
  const releaseWrite = async (index: number, decision: "commit" | "reject" = "commit") => {
    await until(() => writes.length > index, `Queued write ${index + 1} was not sent.`);
    const write = writes[index];
    assert(write);
    write.decision.resolve(decision);
    await write.done.promise;
  };

  phase = "centered model loading";
  const loadingGate = deferred<void>();
  const loadingRoute = "**/api/models/workspace-ui";
  await ui.route(loadingRoute, async (route) => {
    await loadingGate.promise;
    await route.continue();
  });
  await ui.emulateMedia({ reducedMotion: "no-preference" });
  await ui.goto(`${app.url}/?model=workspace-ui&view=main`, { waitUntil: "domcontentloaded" });
  const loading = ui.locator('.layout-progress-overlay[data-appearance="plain"]');
  await loading.waitFor();
  const loadingContent = loading.locator(".layout-progress-content");
  const canvasBounds = await ui.locator("#canvas-wrap").boundingBox();
  const loadingBounds = await loadingContent.boundingBox();
  assert(canvasBounds && loadingBounds);
  assert(
    Math.abs(loadingBounds.x + loadingBounds.width / 2 - canvasBounds.x - canvasBounds.width / 2) <
      2,
  );
  assert(
    Math.abs(
      loadingBounds.y + loadingBounds.height / 2 - canvasBounds.y - canvasBounds.height / 2,
    ) < 2,
  );
  assert(await loading.locator(".layout-progress-label").isVisible());
  assert.match((await loading.locator(".layout-progress-label").textContent()) ?? "", /Loading/);
  assert(await loading.locator(".layout-progress-track").isVisible());
  assert.equal(await ui.locator("#canvas-wrap").getAttribute("aria-busy"), "true");
  const loadingStyle = await loadingContent.evaluate((content) => {
    const style = getComputedStyle(content);
    return {
      borders: [
        style.borderTopWidth,
        style.borderRightWidth,
        style.borderBottomWidth,
        style.borderLeftWidth,
      ],
      shadow: style.boxShadow,
    };
  });
  assert(loadingStyle.borders.every((width) => Number.parseFloat(width) === 0));
  assert.equal(loadingStyle.shadow, "none");
  const animatedFill = loading.locator(".layout-progress-fill");
  assert.equal(
    await animatedFill.evaluate((fill) => getComputedStyle(fill).animationIterationCount),
    "infinite",
  );
  const firstTransform = await animatedFill.evaluate((fill) => getComputedStyle(fill).transform);
  await ui.waitForFunction((before) => {
    const fill = document.querySelector(
      '.layout-progress-overlay[data-appearance="plain"] .layout-progress-fill',
    );
    return fill && getComputedStyle(fill).transform !== before;
  }, firstTransform);
  await ui.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await animatedFill.evaluate((fill) => getComputedStyle(fill).animationName), "none");
  await screenshot("loading-centered");
  await ui.emulateMedia({ reducedMotion: "no-preference" });
  loadingGate.resolve();
  await ui.unroute(loadingRoute);

  phase = "desktop startup";
  await ui.locator('[data-node-id="node:topic"]').waitFor();
  await loading.waitFor({ state: "detached" });
  assert.equal(
    await ui.locator(".sprotty-status").count(),
    0,
    "The old upper-left loading overlay is absent.",
  );
  assert.notEqual(await ui.locator("#canvas-wrap").getAttribute("aria-busy"), "true");
  observations.loading = { centered: true, borderless: true, animated: true, reducedMotion: true };
  await ui.locator("#sidebar-resizer").waitFor();
  const initialLeft = await width("#sidebar");
  const initialRight = await width("#inspector");
  const initialPalette = await height("#palette-section-content");
  observations.initial = { initialLeft, initialRight, initialPalette };

  phase = "pointer resizing";
  await drag("#sidebar-resizer", 68, 0);
  assert((await width("#sidebar")) >= initialLeft + 55, "Left drag must expand the panel.");
  await drag("#inspector-resizer", -58, 0);
  assert((await width("#inspector")) >= initialRight + 45, "Right drag must expand the panel.");
  // Separators sit at the end of each section except the last visible one:
  // with every section open, Models and Views have one, the palette (last)
  // has none, and there is no top-of-palette divider any more.
  assert.equal(await ui.locator("#palette-resizer").count(), 0);
  assert.equal(await ui.locator("#models-resizer").isVisible(), true);
  assert.equal(await ui.locator("#views-resizer").isVisible(), true);
  const viewsSection = '[data-panel-section="views"]';
  const initialViews = await height(viewsSection);
  await drag("#views-resizer", 0, 54);
  assert(
    (await height(viewsSection)) >= initialViews + 40,
    "Moving the Views end separator down must make Views taller.",
  );
  assert(
    (await height("#palette-section-content")) <= initialPalette - 40,
    "Growing Views must shrink the flexing palette inversely.",
  );
  const savedLeft = await width("#sidebar");
  const savedRight = await width("#inspector");
  const savedViews = await height(viewsSection);
  const savedPalette = await height("#palette-section-content");

  phase = "collapse and restore";
  const canvasBefore = await width(".canvas-wrap");
  await collapseAllSections();
  await expanded("#toggle-palette-section", false);
  assert((await width("#sidebar")) <= 48, "Collapsed navigation must leave a compact rail.");
  assert((await width(".canvas-wrap")) > canvasBefore + 100);
  await ui.locator("#toggle-inspector").click();
  await expanded("#toggle-inspector", false);
  assert((await width("#inspector")) <= 48);
  await screenshot("canvas-focus");
  await expandSection("models");
  // Models is now the last (only) visible section: it flexes and has no
  // end separator, and neither does the closed Views section.
  assert.equal(await ui.locator("#models-resizer").isVisible(), false);
  assert.equal(await ui.locator("#views-resizer").isVisible(), false);
  await ui.locator("#toggle-inspector").click();
  // Only Models was reopened: the content keeps its saved width and the
  // very-left rail (36px) now sits beside it for the collapsed sections.
  assert(Math.abs((await width("#sidebar")) - (savedLeft + 36)) <= 1);
  assert(Math.abs((await width("#inspector")) - savedRight) <= 1);

  phase = "section collapse and persistence";
  // Expanding from the rail leaves the already-open sections open; the
  // still-collapsed section is absent from the panel but listed in the rail.
  await expandSection("views");
  assert.equal(await ui.locator("#models-section-content").isVisible(), true);
  assert.equal(await ui.locator("#views-section-content").isVisible(), true);
  assert.equal(await ui.locator("#palette-section-content").isVisible(), false);
  assert.equal(await ui.locator("#toggle-palette-section-rail").isVisible(), true);
  assert.equal(await ui.locator("#toggle-models-section-rail").isVisible(), false);
  await expandSection("palette");
  for (const section of ["models", "views", "palette"])
    assert.equal(await ui.locator(`#${section}-section-content`).isVisible(), true);
  // Every section open: the rail disappears entirely.
  assert.equal(await ui.locator("#sidebar-rail").isVisible(), false);
  for (const section of ["models", "views", "palette"]) {
    const control = `#toggle-${section}-section`;
    await ui.locator(control).click();
    await expanded(control, false);
    assert.equal(await ui.locator(`#${section}-section-content`).isVisible(), false);
    // Collapsing one section leaves the others open in the panel, with
    // the collapsed section named only in the rail.
    assert.equal(await ui.locator(`#toggle-${section}-section-rail`).isVisible(), true);
    for (const other of ["models", "views", "palette"].filter((name) => name !== section))
      if ((await ui.locator(`#toggle-${other}-section`).getAttribute("aria-expanded")) === "true")
        assert.equal(await ui.locator(`#${other}-section-content`).isVisible(), true);
  }
  // Collapsing the last open section leaves the rail up; expand the palette
  // alone for the reload below: as the only (last) visible section it
  // flexes to fill the panel and has no end separator.
  await expandSection("palette");
  await ui.reload();
  await ui.locator('[data-node-id="node:topic"]').waitFor();
  await expanded("#toggle-palette-section", true);
  await expanded("#toggle-models-section", false);
  // Only the palette survived open: content keeps the saved width, plus
  // the 36px rail listing Models and Views beside it.
  assert(
    Math.abs((await width("#sidebar")) - (savedLeft + 36)) <= 1,
    "Left width survives reload.",
  );
  assert(Math.abs((await width("#inspector")) - savedRight) <= 1, "Right width survives reload.");
  assert.equal(await ui.locator("#models-resizer").isVisible(), false);
  assert.equal(await ui.locator("#views-resizer").isVisible(), false);
  assert(
    (await height("#palette-section-content")) > savedPalette + 100,
    "The lone palette section flexes to fill the panel after reload.",
  );
  // Reopening Models and Views restores the saved per-section heights:
  // Views returns to its dragged height and the palette flexes inversely
  // back to the height it had when the drag was saved.
  await expandSection("models");
  await expandSection("views");
  assert.equal(await ui.locator("#models-resizer").isVisible(), true);
  assert.equal(await ui.locator("#views-resizer").isVisible(), true);
  assert(Math.abs((await height(viewsSection)) - savedViews) <= 2, "Views height survives reload.");
  assert(
    Math.abs((await height("#palette-section-content")) - savedPalette) <= 2,
    "Palette height is restored inversely by the saved Views height.",
  );

  phase = "keyboard resize without editing the diagram";
  await ui.locator('[data-node-id="node:topic"] .node-shell').click();
  for (const [separator, key, dimension] of [
    ["#sidebar-resizer", "ArrowRight", "#sidebar"],
    ["#inspector-resizer", "ArrowLeft", "#inspector"],
  ] as const) {
    const before = await width(dimension);
    await ui.locator(separator).focus();
    await ui.keyboard.press(key);
    assert((await width(dimension)) > before, `${separator} supports arrow keys.`);
    await ui.keyboard.press("Home");
    const minimum = Number(await ui.locator(separator).getAttribute("aria-valuemin"));
    assert(
      Math.abs(Number(await ui.locator(separator).getAttribute("aria-valuenow")) - minimum) <= 1,
    );
    await ui.keyboard.press("End");
    const maximum = Number(await ui.locator(separator).getAttribute("aria-valuemax"));
    assert(
      Math.abs(Number(await ui.locator(separator).getAttribute("aria-valuenow")) - maximum) <= 1,
    );
    await ui.locator(separator).dblclick();
  }
  // The Views end separator owns the space above the palette: ArrowUp
  // shrinks Views and the flexing palette grows inversely.
  await ui.locator("#views-resizer").focus();
  const beforePaletteKey = await height("#palette-section-content");
  await ui.keyboard.press("ArrowUp");
  assert((await height("#palette-section-content")) > beforePaletteKey);
  await ui.keyboard.press("Delete");
  const afterPanels = await model();
  assert.equal(afterPanels.checksum, seeded.checksum, "Panel keys must never edit selected nodes.");

  phase = "find shortcut leaves settings collapsed";
  if ((await ui.locator("#toggle-diagram-tools").getAttribute("aria-expanded")) === "true")
    await ui.locator("#toggle-diagram-tools").click();
  await expanded("#toggle-diagram-tools", false);
  await ui.keyboard.press("Control+f");
  await expanded("#toggle-diagram-tools", false);
  assert.equal(
    await ui.locator("#find-query").evaluate((element) => element === document.activeElement),
    true,
    "Find remains reachable without opening occasional diagram settings.",
  );

  phase = "object tabs and palette disclosures";
  await ui.locator("#create-tab").focus();
  await ui.keyboard.press("ArrowRight");
  assert.equal(await ui.locator("#browse-tab").getAttribute("aria-selected"), "true");
  assert(await ui.locator("#model-browser").isVisible());
  await ui.keyboard.press("Home");
  assert.equal(await ui.locator("#create-tab").getAttribute("aria-selected"), "true");
  const search = ui.getByRole("searchbox", { name: "Search palette", exact: true });
  await search.fill("no-such-palette-type-12345");
  assert(await ui.locator("#palette .palette-no-results").isVisible());
  await search.fill("");

  phase = "action dialog keyboard focus";
  await ui.locator("#edit-menu-trigger").click();
  await ui.locator("#editor-actions-dialog").waitFor();
  await ui.keyboard.press("Escape");
  assert.equal(await ui.locator("#editor-actions-dialog").isVisible(), false);
  assert.equal(
    await ui
      .locator("#edit-menu-trigger")
      .evaluate((element) => element === document.activeElement),
    true,
  );
  await ui.locator("#edit-menu-trigger").click();
  await ui.keyboard.press("Tab");
  assert.equal(await ui.locator("#editor-actions-dialog").isVisible(), true);
  assert.equal(
    await ui
      .locator("#editor-actions-dialog")
      .evaluate((element) => element.contains(document.activeElement)),
    true,
    "Tab keeps focus inside the native action dialog.",
  );
  await ui.keyboard.press("Escape");

  phase = "sidebar view tree";
  const grandchildId = `view-${primaryType.systemId}`;
  const sidebarView = (id: string) => ui.locator(`#views [data-tree-view-id="${id}"]`);
  assert.equal(await ui.locator('#views [role="tree"]').count(), 1);
  assert.equal(
    await sidebarView("general-detail")
      .locator(`:scope > [role="group"] > [data-tree-view-id="${grandchildId}"]`)
      .count(),
    1,
    "Subviews are nested beneath their actual parent, across subsystem boundaries.",
  );
  await sidebarView("general-detail").focus();
  await ui.keyboard.press("Delete");
  await ui.keyboard.press("ArrowLeft");
  assert.equal(await sidebarView("general-detail").getAttribute("aria-expanded"), "false");
  assert.equal(await sidebarView(grandchildId).isVisible(), false);
  assert.equal(
    await ui.locator('#views .view-item[aria-current="page"]').getAttribute("data-view-id"),
    "main",
  );
  await ui.keyboard.press("ArrowRight");
  assert.equal(await sidebarView(grandchildId).isVisible(), true);
  await ui.keyboard.press("ArrowRight");
  assert(await sidebarView(grandchildId).evaluate((row) => row === document.activeElement));
  await ui.keyboard.press("ArrowLeft");
  assert(await sidebarView("general-detail").evaluate((row) => row === document.activeElement));
  await ui.keyboard.press("ArrowLeft");
  await ui.reload();
  await ui.locator('[data-node-id="node:topic"]').waitFor();
  assert.equal(await sidebarView("general-detail").getAttribute("aria-expanded"), "false");
  assert.equal(
    await sidebarView(grandchildId).isVisible(),
    false,
    "Collapsed subtrees survive reload.",
  );
  await ui.locator('#views [data-tree-action="expand"]').click();
  assert(await sidebarView(grandchildId).isVisible());
  await ui.locator('#views [data-tree-action="collapse"]').click();
  assert.equal(await sidebarView("general-detail").isVisible(), false);
  assert(await sidebarView("main").isVisible());
  await ui.locator('#views [data-tree-action="expand"]').click();
  assert.equal(
    (await model()).checksum,
    afterPanels.checksum,
    "View-tree controls only change local presentation.",
  );
  observations.sidebarViewTree = {
    nestedHierarchy: true,
    keyboardTraversal: true,
    collapseSurvivesReload: true,
  };

  phase = "view hierarchy dialog";
  await ui.locator("#manage-views").click();
  await ui.locator("#view-manager-dialog").waitFor();
  const viewCount = Object.keys(seeded.document.views).length + 1;
  const grouping = ui.locator("#view-manager-grouping");
  assert.equal(await grouping.inputValue(), "hierarchy", "Views opens in hierarchy mode.");
  assert.equal(await ui.locator("#view-manager-table").getAttribute("role"), "treegrid");
  const viewRow = (id: string) => ui.locator(`#view-manager-table tr[data-view-id="${id}"]`);
  const hierarchyRows = await ui
    .locator("#view-manager-table tr[data-view-id]")
    .evaluateAll((rows) =>
      rows.map((row) => {
        const id = (row as HTMLElement).dataset.viewId;
        if (!id) throw new Error("A view hierarchy row has no identity.");
        return { id, depth: Number((row as HTMLElement).dataset.viewDepth) };
      }),
    );
  assert.equal(hierarchyRows.length, viewCount);
  assert.equal(
    new Set(hierarchyRows.map((row) => row.id)).size,
    viewCount,
    "Each view appears once.",
  );
  assert.equal(hierarchyRows[0]?.id, "@all");
  for (const row of hierarchyRows) {
    const parentId = seeded.document.views[row.id]?.parentViewId;
    const parentIndex = hierarchyRows.findIndex((candidate) => candidate.id === parentId);
    const rowIndex = hierarchyRows.indexOf(row);
    if (parentId) {
      assert(parentIndex >= 0 && parentIndex < rowIndex, `${row.id} follows its parent.`);
      const parent = hierarchyRows[parentIndex];
      assert(parent);
      assert.equal(row.depth, parent.depth + 1);
    } else assert.equal(row.depth, 0, `${row.id} remains an independent root.`);
  }
  const detailIndex = hierarchyRows.findIndex((row) => row.id === "general-detail");
  assert.equal(
    hierarchyRows[detailIndex + 1]?.id,
    grandchildId,
    "The cross-subsystem grandchild follows its actual parent in preorder.",
  );
  assert.equal(hierarchyRows[detailIndex]?.depth, 1);
  assert.equal(hierarchyRows[detailIndex + 1]?.depth, 2);
  await screenshot("views-hierarchy");

  phase = "hierarchy collapse and search context";
  const detailToggle = viewRow("general-detail").locator('[data-action="toggle-children"]');
  assert.equal(await detailToggle.getAttribute("aria-expanded"), "true");
  await detailToggle.click();
  assert.equal(await detailToggle.getAttribute("aria-expanded"), "false");
  assert.equal(await viewRow(grandchildId).isVisible(), false);
  assert(await viewRow("main").isVisible());
  const unrelatedView = subsystemTypes[1];
  assert(unrelatedView);
  assert(await viewRow(`view-${unrelatedView.systemId}`).isVisible());
  await ui.locator("#view-manager-search").fill(grandchildId);
  const matchingPath = await ui
    .locator("#view-manager-table tr[data-view-id]:visible")
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.viewId));
  assert.deepEqual(matchingPath, ["main", "general-detail", grandchildId]);
  assert.equal(await viewRow("main").evaluate((row) => row.classList.contains("is-context")), true);
  assert.equal(
    await viewRow("general-detail").evaluate((row) => row.classList.contains("is-context")),
    true,
  );
  assert.equal(
    await viewRow(grandchildId).evaluate((row) => row.classList.contains("is-context")),
    false,
  );
  assert.equal(await detailToggle.getAttribute("aria-expanded"), "true");
  await screenshot("views-hierarchy-search");
  await ui.locator("#view-manager-search").fill("");
  assert.equal(
    await detailToggle.getAttribute("aria-expanded"),
    "false",
    "Clearing search restores the branch's prior collapsed state.",
  );
  assert.equal(await viewRow(grandchildId).isVisible(), false);
  observations.viewHierarchy = {
    crossSubsystemGrandchild: grandchildId,
    uniquePreorderRows: hierarchyRows,
    searchAncestorPath: matchingPath,
    collapseRestoredAfterSearch: true,
  };

  phase = "view tree dialog persistence and keyboard navigation";
  await ui.locator("#view-manager-close").click();
  await ui.locator("#manage-views").click();
  assert.equal(await detailToggle.getAttribute("aria-expanded"), "false");
  assert.equal(
    await viewRow(grandchildId).isVisible(),
    false,
    "Reopening Views preserves collapsed subtrees.",
  );
  await viewRow("general-detail").locator('[data-action="open"]').focus();
  await ui.keyboard.press("ArrowRight");
  assert.equal(await detailToggle.getAttribute("aria-expanded"), "true");
  await ui.keyboard.press("ArrowRight");
  assert(
    await viewRow(grandchildId)
      .locator('[data-action="open"]')
      .evaluate((button) => button === document.activeElement),
  );
  await ui.keyboard.press("ArrowLeft");
  assert(
    await viewRow("general-detail")
      .locator('[data-action="open"]')
      .evaluate((button) => button === document.activeElement),
  );
  await ui.keyboard.press("ArrowLeft");
  assert.equal(await detailToggle.getAttribute("aria-expanded"), "false");
  observations.dialogViewTree = { collapseSurvivesReopen: true, keyboardTraversal: true };

  phase = "grouped views dialog";
  await grouping.selectOption("subsystem");
  assert.equal(await ui.locator("#view-manager-table tr[data-view-id]").count(), viewCount);
  assert.equal(
    await ui.locator('#view-manager-table tr[data-view-id="@all"] [data-action="delete"]').count(),
    0,
  );
  assert.equal(
    await ui.locator('#view-manager-table [data-action="delete"]').count(),
    viewCount - 1,
    "Every saved view has a named Delete action.",
  );
  assert(await ui.locator('#view-manager-table tbody[data-system-id="@general"]').isVisible());
  for (const type of subsystemTypes) {
    assert(
      await ui.locator(`#view-manager-table tbody[data-system-id="${type.systemId}"]`).isVisible(),
      `${type.systemLabel} is a distinct view group.`,
    );
  }
  await screenshot("views-manager");
  await ui.locator("#view-manager-search").fill("general-detail");
  assert.equal(await ui.locator("#view-manager-table tr[data-view-id]:visible").count(), 1);
  await ui.locator("#view-manager-search").fill("no-such-view-12345");
  assert.equal(await ui.locator("#view-manager-table tr[data-view-id]:visible").count(), 0);
  await ui.locator("#view-manager-search").fill("");

  phase = "cancel view property edit";
  const detailRow = ui.locator('#view-manager-table tr[data-view-id="general-detail"]');
  await detailRow.locator('[data-action="edit"]').click();
  await ui.locator("#view-property-name").fill("This change is cancelled");
  await ui.locator("#cancel-view-properties").click();
  assert.equal((await model()).document.views["general-detail"]?.name, "General detail");

  phase = "save view properties";
  await detailRow.locator('[data-action="edit"]').click();
  await ui.locator("#view-property-name").fill("Edited overview");
  await ui.locator("#view-property-type").selectOption(primaryType.id);
  await ui.locator(".view-properties-layout > summary").click();
  assert.deepEqual(
    await ui
      .locator("#view-property-direction option")
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)),
    ["", "right", "left", "down", "up"],
  );
  await ui.locator("#view-property-caption").selectOption("both");
  await ui.locator("#view-property-direction").selectOption("right");
  await ui.locator("#view-property-arrangement").selectOption("banded");
  await ui.locator("#view-property-spacing").fill("96");
  await screenshot("views-properties");
  await ui.locator("#save-view-properties").click();
  await ui.waitForFunction(() =>
    document
      .querySelector('#view-manager-table tr[data-view-id="general-detail"]')
      ?.textContent?.includes("Edited overview"),
  );
  await until(
    async () => (await model()).document.views["general-detail"]?.name === "Edited overview",
    "View properties were not committed.",
  );
  const edited = (await model()).document.views["general-detail"];
  assert(edited);
  assert.equal(edited.name, "Edited overview");
  assert.equal(edited.viewTypeId, primaryType.id);
  assert.equal(edited.parentViewId, "main", "Editing preserves view lineage.");
  assert.equal(edited.layout?.caption, "both");
  assert.equal(edited.layout?.direction, "right");
  assert.equal(edited.layout?.arrangement, "banded");
  assert.equal(edited.layout?.spacing, 96);
  assert.equal((await model()).document.views.main?.name, "Main");
  for (const [direction, label] of [
    ["left", "Right → left"],
    ["up", "Bottom → top"],
    ["down", "Top → bottom"],
    ["right", "Left → right"],
  ] as const) {
    await ui.locator(".view-properties-layout > summary").click();
    await ui.locator("#view-property-direction").selectOption(direction);
    await ui.locator("#save-view-properties").click();
    await until(
      async () => (await model()).document.views["general-detail"]?.layout?.direction === direction,
      `View direction ${direction} did not persist.`,
    );
    assert(
      (await detailRow.textContent())?.includes(label),
      "The view table names the saved direction.",
    );
  }
  observations.directions = ["right", "left", "down", "up"];
  await ui.locator("#view-manager-close").click();
  await ui.reload();
  await ui.locator('[data-node-id="node:topic"]').waitFor();
  await ui.locator("#manage-views").click();
  assert(
    (
      await ui.locator('#view-manager-table tr[data-view-id="general-detail"]').textContent()
    )?.includes("Edited overview"),
    "A view edit survives reload.",
  );

  phase = "cancel deletion with an unsaved property draft";
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-parent"] [data-action="edit"]')
    .click();
  await ui.locator("#view-property-name").fill("Unsubmitted parent name");
  const beforeCancellation = posts.length;
  for (const mode of ["subsystem", "hierarchy"] as const) {
    await grouping.selectOption(mode);
    assert.equal(
      await ui.locator("#view-property-name").inputValue(),
      "Unsubmitted parent name",
      "Switching grouping preserves the unsaved property draft.",
    );
  }
  assert.equal(posts.length, beforeCancellation, "Switching grouping does not save the draft.");
  await confirmDelete("delete-parent", false, "Delete parent", true);
  assert.equal(posts.length, beforeCancellation, "Cancelling a view deletion sends no mutation.");
  assert.equal(await ui.locator("#view-property-name").inputValue(), "Unsubmitted parent name");
  assert((await model()).document.views["delete-parent"]);
  await ui.locator("#cancel-view-properties").click();

  phase = "inactive deletion behind a held property save";
  holdWrites = true;
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-rejected"] [data-action="edit"]')
    .click();
  await ui.locator("#view-property-name").fill("Pending renamed view");
  await ui.locator("#save-view-properties").click();
  await until(() => writes.length === 1, "The property save was not held.");
  assert(
    (
      await ui.locator('#view-manager-table tr[data-view-id="delete-rejected"]').textContent()
    )?.includes("Pending renamed view"),
  );
  assert.equal((await model()).document.views["delete-rejected"]?.name, "Deletion can be rejected");
  await detailRow.locator('[data-action="edit"]').click();
  await ui.locator("#view-property-name").fill("Unsubmitted overview draft");
  await confirmDelete("delete-parent", true, "Delete parent");
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-parent"]')
    .waitFor({ state: "detached" });
  assert.equal(
    await ui.locator("#view-property-name").inputValue(),
    "Unsubmitted overview draft",
    "Deleting another view preserves the current draft.",
  );
  assert(
    (await model()).document.views["delete-parent"],
    "The view is still authoritative while the earlier save is held.",
  );
  assert.equal(
    writes.length,
    1,
    "The queued deletion does not bypass the revision guard of the first write.",
  );
  assert.equal(
    new URL(ui.url()).searchParams.get("view"),
    "main",
    "Deleting an inactive view does not navigate.",
  );
  assert.equal(
    await ui.locator('#view-manager-table tr[data-view-id="delete-child"] td').nth(4).textContent(),
    "—",
    "Child views lose the deleted parent immediately.",
  );
  await releaseWrite(0);
  await until(() => writes.length === 2, "The deletion did not follow the property save.");
  assert.deepEqual(writes[1]?.body.operations, [{ kind: "deleteView", viewId: "delete-parent" }]);
  await releaseWrite(1);
  await until(
    async () => !(await model()).document.views["delete-parent"],
    "The inactive view deletion did not commit.",
  );
  const retainedChild = (await model()).document.views["delete-child"];
  assert(retainedChild);
  assert.equal(retainedChild.parentViewId, undefined);
  assert.equal(
    await ui.locator("#view-property-name").inputValue(),
    "Unsubmitted overview draft",
    "Receipts preserve unrelated drafts.",
  );
  await ui.locator("#cancel-view-properties").click();

  phase = "rejected deletion restores list and property editor";
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-rejected"] [data-action="edit"]')
    .click();
  await ui.locator("#view-property-name").fill("Discard only after confirmation");
  await confirmDelete("delete-rejected", true, "Pending renamed view", true);
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-rejected"]')
    .waitFor({ state: "detached" });
  assert.equal(
    await ui.locator("#view-properties-form").count(),
    0,
    "Deleted properties cannot be saved against a missing view.",
  );
  await releaseWrite(2, "reject");
  await ui.locator('#view-manager-table tr[data-view-id="delete-rejected"]').waitFor();
  await ui.locator("#view-property-name").waitFor();
  assert.equal(
    await ui.locator("#view-property-name").inputValue(),
    "Pending renamed view",
    "A rejected deletion restores authoritative properties.",
  );
  assert.match((await ui.locator("#view-manager-feedback").textContent()) ?? "", /present again/);
  assert((await model()).document.views["delete-rejected"]);

  phase = "active deletion opens surviving parent before receipt";
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-active"] [data-action="open"]')
    .click();
  await ui.waitForURL((url) => url.searchParams.get("view") === "delete-active");
  await ui.locator("#manage-views").click();
  await confirmDelete("delete-active", true, "Delete active");
  await ui.waitForURL((url) => url.searchParams.get("view") === "main");
  assert(
    await ui.locator("#view-manager-dialog").isVisible(),
    "Deleting the active view keeps the manager available.",
  );
  await ui.locator('#view-manager-table tr[data-view-id="main"] [aria-current="page"]').waitFor();
  assert(
    (await model()).document.views["delete-active"],
    "Parent navigation does not wait for the deletion receipt.",
  );
  await releaseWrite(3);
  await until(
    async () => !(await model()).document.views["delete-active"],
    "Active view deletion did not commit.",
  );

  phase = "active orphan deletion opens All model";
  await ui
    .locator('#view-manager-table tr[data-view-id="delete-child"] [data-action="open"]')
    .click();
  await ui.waitForURL((url) => url.searchParams.get("view") === "delete-child");
  await ui.locator("#manage-views").click();
  await confirmDelete("delete-child", true, "Delete child");
  await ui.waitForURL((url) => url.searchParams.get("view") === "@all");
  await ui.locator('#view-manager-table tr[data-view-id="@all"] [aria-current="page"]').waitFor();
  await releaseWrite(4);
  await until(
    async () => !(await model()).document.views["delete-child"],
    "Orphan view deletion did not commit.",
  );
  const afterDeletions = await model();
  assert.deepEqual(
    afterDeletions.document.entities,
    seeded.document.entities,
    "Deleting views preserves all canonical entities.",
  );
  assert.deepEqual(
    afterDeletions.document.relationships,
    seeded.document.relationships,
    "Deleting views preserves all canonical relationships.",
  );
  const retainedView = afterDeletions.document.views["delete-rejected"],
    originalView = seeded.document.views["delete-rejected"];
  assert(retainedView);
  assert(originalView);
  assert.deepEqual(retainedView.nodes, originalView.nodes);
  assert.deepEqual(retainedView.edges, originalView.edges);
  holdWrites = false;
  observations.viewDeletion = {
    cancelSendsNoWrite: true,
    ownAndUnrelatedDrafts: true,
    pendingSaveThenDelete: true,
    rejectedDeleteRestored: true,
    activeParentFallback: true,
    activeAllFallback: true,
    sharedGraphRetained: true,
  };
  await screenshot("views-after-deletion");
  await ui.locator('#view-manager-table tr[data-view-id="main"] [data-action="open"]').click();
  await ui.waitForURL((url) => url.searchParams.get("view") === "main");
  await ui.locator("#manage-views").click();
  await ui.keyboard.press("Escape");
  assert.equal(await ui.locator("#view-manager-dialog").isVisible(), false);
  assert.equal(
    await ui.locator("#manage-views").evaluate((element) => element === document.activeElement),
    true,
  );

  phase = "compact workspace and dialog";
  const viewportResults: unknown[] = [];
  for (const viewport of [
    { width: 700, height: 650 },
    { width: 390, height: 740 },
  ]) {
    await ui.setViewportSize(viewport);
    await ui.waitForFunction(
      () => document.querySelector("#workspace")?.getAttribute("data-compact") === "true",
    );
    await ui.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const dimensions = await ui.evaluate(() => {
      const element = document.querySelector(".canvas-wrap");
      if (!element) throw new Error("The canvas is missing.");
      const canvas = element.getBoundingClientRect();
      return {
        width: innerWidth,
        height: innerHeight,
        canvas: { width: canvas.width, height: canvas.height },
        pageWidth: document.documentElement.scrollWidth,
      };
    });
    assert(
      dimensions.canvas.width >= viewport.width - 100,
      "Compact panels must leave room for the canvas.",
    );
    assert(dimensions.canvas.height >= 170, "The compact toolbar must leave a usable canvas.");
    await screenshot(`compact-workspace-${viewport.width}`);
    await ui.locator('[data-right-rail-toggle="views"]').click();
    await ui.waitForFunction(
      () => document.querySelector("#sidebar")?.getAttribute("data-collapsed") === "false",
    );
    await ui.locator("#manage-views").click();
    await ui.locator("#view-manager-dialog").waitFor();
    const dialog = await ui.locator("#view-manager-dialog").boundingBox();
    assert(dialog && dialog.x >= -1 && dialog.x + dialog.width <= viewport.width + 1);
    assert(dialog.y >= -1 && dialog.y + dialog.height <= viewport.height + 1);
    await screenshot(`compact-${viewport.width}`);
    await ui.locator("#view-manager-close").click();
    await ui.keyboard.press("Escape");
    await ui.waitForFunction(
      () => document.querySelector("#sidebar")?.getAttribute("data-collapsed") === "true",
    );
    viewportResults.push(dimensions);
  }
  observations.viewports = viewportResults;
  await ui.setViewportSize({ width: 1400, height: 1000 });
  await ui.waitForFunction(
    () => document.querySelector("#workspace")?.getAttribute("data-compact") === "false",
  );

  phase = "canvas coordinates after panel collapse";
  await collapseAllSections();
  await ui.locator("#toggle-inspector").click();
  await expanded("#toggle-palette-section", false);
  await expanded("#toggle-inspector", false);
  const fitNode = async () => {
    await ui.locator("#zoom-fit").click();
    await ui.waitForFunction(() => {
      const shape = document
        .querySelector('[data-node-id="node:topic"] .node-shell')
        ?.getBoundingClientRect();
      const canvas = document.querySelector(".canvas-wrap")?.getBoundingClientRect();
      return (
        shape &&
        canvas &&
        Math.abs(shape.x + shape.width / 2 - canvas.x - canvas.width / 2) < 2 &&
        Math.abs(shape.y + shape.height / 2 - canvas.y - canvas.height / 2) < 2
      );
    });
  };
  await fitNode();
  const beforeDrag = await model();
  const originalNode = beforeDrag.document.views.main?.nodes.topic;
  assert(originalNode);
  const shape = await ui.locator('[data-node-id="node:topic"] .node-shell').evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  });
  const scale = shape.width / originalNode.width;
  assert(scale > 0);
  const start = { x: shape.x + shape.width * 0.28, y: shape.y + shape.height * 0.65 };
  await ui.mouse.move(start.x, start.y);
  await ui.mouse.down();
  await ui.mouse.move(start.x + 40, start.y, { steps: 8 });
  await ui.mouse.up();
  await ui.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    beforeDrag.document.revision + 1,
  );
  const movedNode = (await model()).document.views.main?.nodes.topic;
  assert(movedNode);
  const delta = { x: movedNode.x - originalNode.x, y: movedNode.y - originalNode.y };
  assert(
    Math.abs(delta.x - 40 / scale) <= 1,
    "Resized canvas drag must preserve model coordinates.",
  );
  assert(Math.abs(delta.y) <= 1, "A horizontal drag must not jump vertically after resizing.");
  observations.dragAfterCollapse = { screenDelta: 40, scale, modelDelta: delta };
  await expandSection("models");
  await ui.locator("#toggle-inspector").click();
  await fitNode();
  await screenshot("workspace-desktop");
  await ui.setViewportSize({ width: 1280, height: 480 });
  await ui.waitForFunction(() => {
    const canvas = document.querySelector(".canvas-wrap")?.getBoundingClientRect();
    return canvas && canvas.bottom <= innerHeight;
  });
  assert((await height(".canvas-wrap")) >= 120, "Short windows retain a reachable canvas.");
  await fitNode();
  await screenshot("workspace-short");
  assert.deepEqual(errors, [], "No browser runtime or console errors are expected.");
  await writeFile(
    path.join(artifacts, "results.json"),
    `${JSON.stringify(observations, null, 2)}\n`,
  );
  console.log("WORKSPACE_UI_SMOKE_OK", JSON.stringify(observations));
} catch (error) {
  console.error("WORKSPACE_UI_PHASE", phase);
  console.error("WORKSPACE_UI_ERRORS", errors);
  console.error("WORKSPACE_UI_ERROR_STACKS", errorStacks);
  if (page)
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
