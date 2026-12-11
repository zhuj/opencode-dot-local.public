/** Build first, then CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-view-navigation-actions.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { Operation } from "#diagram/contracts.js";
import { modelingAddNodeOperations } from "#diagram/modeling-operations.js";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import {
  planningAddNodeOperations,
  planningCreateOperations,
} from "#diagram/planning-operations.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const root = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.VIEW_NAVIGATION_ARTIFACTS ?? path.join(root, ".tmp/view-navigation-actions-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "view-navigation-actions-"));
const app = await startServer({
  dataDirectory: directory,
  port: 0,
  publicDirectory: path.join(root, "dist/editor"),
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  violations: unknown[] = [],
  checks: string[] = [];
const id = "view-navigation-actions",
  otherId = "view-navigation-other";
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};

try {
  const created = await app.service.createModel({
    id,
    name: "Navigation actions",
    profileId: "universal",
  });
  await app.service.createModel({ id: otherId, name: "Other model", profileId: "universal" });
  const profile = app.service.getModelProfile(created.document);
  const referenceType = profile.nodeTypes.find((type) => type.special === "view")?.id;
  assert(referenceType, "The model profile must support view references.");
  const apply = async (modelId: string, operations: Operation[]) => {
    const base = await app.service.getModel(modelId);
    return app.service.apply(modelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  const place = (
    viewId: string,
    occurrenceId: string,
    entityId: string,
    x: number,
    y: number,
  ): Operation => ({
    kind: "addNodeOccurrence",
    viewId,
    occurrence: { id: occurrenceId, entityId, x, y, width: 180, height: 80 },
    includeRelations: false,
  });
  const localRef = viewReferenceId(id, "detail"),
    remoteRef = viewReferenceId(otherId, "main"),
    allRef = viewReferenceId(otherId, "@all"),
    missingRef = viewReferenceId(otherId, "gone"),
    restoredRef = viewReferenceId(otherId, "restored");
  await apply(otherId, [
    {
      kind: "createEntity",
      entity: { id: "remote-object", type: "concept", label: "Remote content", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "all-only", type: "concept", label: "Only in All model", properties: {} },
    },
    place("main", "remote-occurrence", "remote-object", 50, 50),
  ]);
  const seeded = await apply(id, [
    { kind: "createView", viewId: "detail", name: "Referenced detail" },
    {
      kind: "createEntity",
      entity: { id: "target-only", type: "concept", label: "Target contents", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "shared", type: "concept", label: "Shared object", properties: {} },
    },
    {
      kind: "createEntity",
      entity: {
        id: localRef,
        type: referenceType,
        label: "Local reference",
        properties: { modelId: id, viewId: "detail" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: remoteRef,
        type: referenceType,
        label: "Remote reference",
        properties: { modelId: otherId, viewId: "main" },
      },
    },
    ...[
      [allRef, "@all", "All remote objects"],
      [missingRef, "gone", "Missing remote target"],
      [restoredRef, "restored", "Restored remote target"],
    ].map(
      ([entityId, viewId, label]): Operation => ({
        kind: "createEntity",
        entity: {
          id: String(entityId),
          type: referenceType,
          label: String(label),
          properties: { modelId: otherId, viewId: String(viewId) },
        },
      }),
    ),
    place("main", "local-ref", localRef, 50, 50),
    place("main", "remote-ref", remoteRef, 310, 50),
    place("main", "all-ref", allRef, 570, 50),
    place("main", "missing-ref", missingRef, 830, 50),
    place("main", "restored-ref", restoredRef, 1090, 50),
    place("main", "shared-main", "shared", 50, 220),
    place("detail", "target-only", "target-only", 50, 50),
    place("detail", "shared-detail", "shared", 300, 50),
  ]);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const ui = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page = ui;
  ui.setDefaultTimeout(20_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(ui, violations);
  const menu = ui.locator("#canvas-context-menu");
  const ready = async (target = ui) => {
    await target.locator("#new-view:not(:disabled)").waitFor();
  };
  const tree = (viewId: string) => ui.locator(`#views .view-item[data-view-id="${viewId}"]`);
  const node = (occurrenceId: string) =>
    ui.locator(`[data-node-id="node:${occurrenceId}"]`).first();
  const openMenu = async (viewId: string) => {
    await ready();
    await tree(viewId).click({ button: "right" });
    await menu.waitFor({ state: "visible" });
  };
  const openNodeMenu = async (occurrenceId: string) => {
    await ready();
    await node(occurrenceId).click({ button: "right", position: { x: 40, y: 30 } });
    await menu.waitFor({ state: "visible" });
  };
  const openWindow = async (trigger: Locator, modelId: string, viewId: string) => {
    const currentURL = ui.url();
    const [opened] = await Promise.all([ui.context().waitForEvent("page"), trigger.click()]);
    try {
      await opened.waitForLoadState("domcontentloaded");
      await ready(opened);
      const url = new URL(opened.url());
      assert.equal(url.searchParams.get("model"), modelId);
      assert.equal(url.searchParams.get("view"), viewId);
      await opened
        .locator(`#views .view-item[data-view-id="${viewId}"][aria-current="page"]`)
        .waitFor();
      await opened.waitForFunction(() => !new URL(location.href).searchParams.has("intent"));
      assert.equal(
        new URL(opened.url()).searchParams.has("intent"),
        false,
        "A successfully opened reference resumes normal route history.",
      );
      assert.equal(
        await opened.evaluate(() => window.opener),
        null,
        "The new window has no opener access.",
      );
      assert.equal(
        ui.url(),
        currentURL,
        "Opening another window preserves the originating location.",
      );
      assert.equal(
        (await app.service.getModel(id)).checksum,
        seeded.checksum,
        "Opening a window never changes model data.",
      );
    } finally {
      await opened.close();
    }
  };

  await ui.goto(`${app.url}/?model=${id}&view=main`);
  await ready();
  await node("local-ref").waitFor();
  await ui.locator("#zoom-fit").click();
  phase = "tree new window";
  await openMenu("detail");
  await openWindow(menu.locator('[data-action-id="view-tree-open-new-window"]'), id, "detail");
  await openMenu("main");
  assert(await menu.locator('[data-action-id="view-tree-open"]').isDisabled());
  await openWindow(menu.locator('[data-action-id="view-tree-open-new-window"]'), id, "main");
  await openMenu("@all");
  await openWindow(menu.locator('[data-action-id="view-tree-open-new-window"]'), id, "@all");
  check(
    "Tree actions open inactive, current and All model views in another window without changing the source.",
  );

  phase = "manager keeps unsaved properties";
  await openMenu("detail");
  await menu.locator('[data-action-id="view-tree-properties"]').click();
  const manager = ui.locator("#view-manager-dialog[open]");
  await manager.waitFor();
  const name = ui.locator("#view-property-name");
  await name.fill("Unsaved view name");
  await openWindow(
    manager.locator('tr[data-view-id="main"] [data-action="open-new-window"]'),
    id,
    "main",
  );
  assert(await manager.isVisible());
  assert.equal(await name.inputValue(), "Unsaved view name");
  await name.fill("Referenced detail");
  await ui.locator("#view-manager-close").click();
  await manager.waitFor({ state: "detached" });
  check("The view manager keeps its open dialog and unsaved draft when opening another window.");

  phase = "reference context action";
  await openNodeMenu("local-ref");
  await openWindow(menu.locator('[data-action-id="open-reference-new-window"]'), id, "detail");
  check("A view reference exposes Open referenced view in new window in its context menu.");

  phase = "reference inspector action";
  await openWindow(ui.locator("#inspector-open-reference-new-window"), id, "detail");
  assert(
    await node("local-ref").evaluate((element) => element.classList.contains("selected")),
    "Opening the target from its inspector retains the source reference selection.",
  );
  check(
    "The reference inspector opens its target in another window and preserves source selection.",
  );

  phase = "referenced target precedes usages";
  await openNodeMenu("local-ref");
  await menu.locator('[data-action-id="node-actions"]').click();
  const dialog = ui.locator("#node-action-dialog[open]");
  await dialog.waitFor();
  const target = dialog.getByTestId("referenced-view");
  assert.equal(await target.getAttribute("data-view-id"), "detail");
  assert.equal(
    await target.locator('[data-preview-entity="target-only"]').count(),
    1,
    "The first preview shows target-view contents.",
  );
  assert.equal(
    await target.locator(`[data-preview-entity="${localRef}"]`).count(),
    0,
    "The target preview is not the reference node's neighborhood.",
  );
  assert(
    await target.evaluate((element) => {
      const usage = element.closest("dialog")?.querySelector(".node-action-usages");
      return (
        !!usage && !!(element.compareDocumentPosition(usage) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    }),
    "Referenced view must appear before the reference-node usages.",
  );
  await openWindow(target.locator('[data-node-action="referenced-view-new-window"]'), id, "detail");
  assert(
    await dialog.isVisible(),
    "Opening the target in another window keeps its source actions available.",
  );
  await openWindow(dialog.locator('[data-node-action="view-new-window:main"]'), id, "main");
  await dialog.locator('[data-node-action="close"]').click();
  check(
    "The node dialog shows the target diagram before usages and can open target or usage views in another window.",
  );

  phase = "cross-model target preview and new window";
  await openNodeMenu("remote-ref");
  await menu.locator('[data-action-id="node-actions"]').click();
  await dialog.waitFor();
  const remoteTarget = dialog.getByTestId("referenced-view");
  assert.equal(await remoteTarget.getAttribute("data-model-id"), otherId);
  const preview = remoteTarget.locator("img");
  await preview.waitFor();
  await preview.evaluate(
    (image) =>
      new Promise<void>((resolve, reject) => {
        const element = image as HTMLImageElement;
        if (element.complete) {
          if (element.naturalWidth) resolve();
          else reject(new Error("Preview image failed to load"));
        } else {
          element.addEventListener("load", () => resolve(), { once: true });
          element.addEventListener(
            "error",
            () => reject(new Error("Preview image failed to load")),
            { once: true },
          );
        }
      }),
  );
  assert.match(
    (await preview.getAttribute("src")) ?? "",
    new RegExp(`/api/models/${otherId}/view-preview`),
  );
  await openWindow(
    remoteTarget.locator('[data-node-action="referenced-view-new-window"]'),
    otherId,
    "main",
  );
  await ui.screenshot({ path: path.join(artifacts, "referenced-view-first.png") });
  await dialog.locator('[data-node-action="close"]').click();
  check(
    "Cross-model references preview and open the addressed model without changing the source model.",
  );

  phase = "exact reference targets in the current window";
  const atView = async (modelId: string, viewId: string) => {
    await ui.waitForFunction(
      ({ modelId, viewId }) => {
        const url = new URL(location.href);
        return (
          url.searchParams.get("model") === modelId &&
          url.searchParams.get("view") === viewId &&
          document
            .querySelector(`#views .view-item[data-view-id="${viewId}"]`)
            ?.getAttribute("aria-current") === "page"
        );
      },
      { modelId, viewId },
    );
    await ready();
  };
  const backToSource = async () => {
    await ui.goBack();
    await atView(id, "main");
    await node("local-ref").waitFor();
    await ui.locator("#zoom-fit").click();
  };
  const follow = async (occurrence: string) => {
    await openNodeMenu(occurrence);
    await menu.locator('[data-action-id="open-reference"]').click();
  };
  await follow("local-ref");
  await atView(id, "detail");
  await node("target-only").waitFor();
  assert.equal(await node("local-ref").count(), 0);
  await backToSource();
  await follow("remote-ref");
  await atView(otherId, "main");
  await node("remote-occurrence").waitFor();
  assert.equal(
    await ui.locator('[data-entity-id="all-only"]').count(),
    0,
    "A named remote view shows its membership rather than All model",
  );
  await backToSource();
  await follow("all-ref");
  await atView(otherId, "@all");
  await ui.locator('[data-entity-id="all-only"]').first().waitFor();
  await backToSource();
  assert.equal((await app.service.getModel(id)).checksum, seeded.checksum);
  check(
    "Local, cross-model and All model references open the exact addressed view in the current window.",
  );

  phase = "stale cached missing target is refreshed after restoration";
  // The target model was opened above while this view did not exist. Restoring
  // it while another model is active leaves an older target in the client cache.
  assert.equal((await app.service.getModel(otherId)).document.views.restored, undefined);
  await apply(otherId, [
    { kind: "createView", viewId: "restored", name: "Restored remote detail" },
    place("restored", "restored-occurrence", "all-only", 50, 50),
  ]);
  let restoredReads = 0;
  const countTargetRead = (request: import("playwright-core").Request) => {
    const url = new URL(request.url());
    if (
      request.method() === "GET" &&
      (url.pathname === `/api/models/${otherId}` ||
        (url.pathname === `/api/models/${otherId}/profile` &&
          url.searchParams.get("includeSnapshot") === "1"))
    )
      restoredReads++;
  };
  ui.on("request", countTargetRead);
  try {
    await follow("restored-ref");
    await atView(otherId, "restored");
    await node("restored-occurrence").waitFor();
    assert.equal(await node("remote-occurrence").count(), 0);
    assert(restoredReads >= 1, "A missing cached target is refreshed from its owning model");
  } finally {
    ui.off("request", countTargetRead);
  }
  await backToSource();
  check(
    "A view restored after its owning model was cached opens its exact target after a fresh observation.",
  );

  phase = "missing referenced target preserves the current canvas";
  const sourceBeforeMissing = await app.service.getModel(id);
  const targetBeforeMissing = await app.service.getModel(otherId);
  await openNodeMenu("missing-ref");
  const locationBeforeMissing = ui.url();
  const currentCanvas = await ui.locator("#canvas-host > div").first().elementHandle();
  assert(currentCanvas, "The originating canvas is mounted before following a reference");
  await menu.locator('[data-action-id="open-reference"]').click();
  const expectedMissing = `Referenced view "${otherId}/gone" was not found.`;
  await ui.locator("#toast-message").filter({ hasText: expectedMissing }).waitFor();
  assert.equal(
    ui.url(),
    locationBeforeMissing,
    "A failed explicit reference keeps the originating route",
  );
  await atView(id, "main");
  assert(
    await currentCanvas.evaluate((element) => element.isConnected),
    "A missing target must not retire the usable originating canvas",
  );
  assert.equal(await tree("@all").getAttribute("aria-current"), null);
  await node("shared-main").click({ position: { x: 40, y: 30 } });
  await ui.waitForFunction(() =>
    document.querySelector('[data-node-id="node:shared-main"]')?.classList.contains("selected"),
  );
  assert.equal((await app.service.getModel(id)).checksum, sourceBeforeMissing.checksum);
  assert.equal((await app.service.getModel(otherId)).checksum, targetBeforeMissing.checksum);
  await ui.screenshot({ path: path.join(artifacts, "missing-reference-preserves-canvas.png") });
  await ui.locator("#toast-close").click();
  check(
    "A missing referenced view reports its address without opening All model, changing the route, disposing the current canvas or writing model data.",
  );

  phase = "missing reference in a new window keeps strict navigation intent";
  await openNodeMenu("missing-ref");
  const sourceLocationBeforePopup = ui.url();
  const [missingWindow] = await Promise.all([
    ui.context().waitForEvent("page"),
    menu.locator('[data-action-id="open-reference-new-window"]').click(),
  ]);
  try {
    await missingWindow.waitForLoadState("domcontentloaded");
    await missingWindow.locator("#toast-message").filter({ hasText: expectedMissing }).waitFor();
    const route = new URL(missingWindow.url());
    assert.equal(route.searchParams.get("model"), otherId);
    assert.equal(route.searchParams.get("view"), "gone");
    assert.equal(route.searchParams.get("intent"), "reference");
    assert.equal(
      await missingWindow.locator('#views .view-item[aria-current="page"]').count(),
      0,
      "A failed strict reference does not silently select any view",
    );
    assert.equal(
      await missingWindow.locator("#canvas-host [data-node-id]").count(),
      0,
      "A failed strict reference does not render a default or All model canvas",
    );
    await missingWindow.locator("#canvas-overlay").waitFor();
    assert.equal(
      await missingWindow.locator("#empty-title").textContent(),
      "Referenced view could not be opened",
    );
    const emptyDescription =
      (await missingWindow.locator("#empty-description").textContent()) ?? "";
    assert(
      emptyDescription.includes(expectedMissing),
      "The empty state explains the precise failed reference",
    );
    assert.match(emptyDescription, /Choose a model from the sidebar to continue/);
    assert(
      await missingWindow.locator("#empty-create").isHidden(),
      "Existing models must not be presented as a first-model setup",
    );
    const modelChoices = missingWindow.locator("#models .model-item");
    await modelChoices.filter({ hasText: "Navigation actions" }).waitFor();
    await modelChoices.filter({ hasText: "Other model" }).waitFor();
    assert.equal(
      await modelChoices.count(),
      2,
      "Available models remain discoverable after a failed explicit reference",
    );
    assert.equal(await missingWindow.evaluate(() => window.opener), null);
    assert.equal(ui.url(), sourceLocationBeforePopup);
    assert.equal((await app.service.getModel(id)).checksum, sourceBeforeMissing.checksum);
    await missingWindow.screenshot({
      path: path.join(artifacts, "missing-reference-new-window.png"),
    });
    await modelChoices.filter({ hasText: "Navigation actions" }).click();
    await missingWindow.waitForFunction((modelId) => {
      const location = new URL(window.location.href);
      return (
        location.searchParams.get("model") === modelId &&
        location.searchParams.get("view") === "main" &&
        !location.searchParams.has("intent") &&
        document
          .querySelector('#views .view-item[data-view-id="main"]')
          ?.getAttribute("aria-current") === "page"
      );
    }, id);
    await missingWindow.locator('[data-node-id="node:local-ref"]').first().waitFor();
    assert(
      await missingWindow.locator("#canvas-overlay").isHidden(),
      "Explicitly choosing an existing model clears the reference failure state",
    );
    assert.equal(ui.url(), sourceLocationBeforePopup);
    assert.equal((await app.service.getModel(id)).checksum, sourceBeforeMissing.checksum);
    assert.equal((await app.service.getModel(otherId)).checksum, targetBeforeMissing.checksum);
    await missingWindow.screenshot({
      path: path.join(artifacts, "missing-reference-recovered.png"),
    });
  } finally {
    await missingWindow.close();
  }
  check(
    "A missing reference window retains its exact address and a clear failure state; existing model choices remain available and an explicit choice opens successfully and clears intent.",
  );

  phase = "specialized canvas selection history";
  const lensType = profile.viewTypes?.find((type) => type.renderer === "table");
  assert(lensType);
  await apply(id, [
    { kind: "createView", viewId: "table", name: "Object table", viewTypeId: lensType.id },
    {
      kind: "includeObjects",
      viewId: "table",
      entityIds: ["shared", "target-only"],
      includeRelations: false,
    },
  ]);
  const modeling = await app.service.createModel({
    id: "selection-modeling",
    name: "Model selection",
    profileId: "class",
  });
  const modelingProfile = app.service.getModelProfile(modeling.document);
  const modelingType = modelingProfile.viewTypes?.find((type) => type.renderer === "class");
  assert(modelingType);
  const withTypedView = await apply(modeling.document.id, [
    { kind: "createView", viewId: "typed", name: "Class view", viewTypeId: modelingType.id },
  ]);
  await apply(
    modeling.document.id,
    modelingAddNodeOperations(withTypedView.document, modelingProfile, {
      id: "classifier",
      system: "class",
      kind: "classifier",
      label: "Class selection",
      viewId: "typed",
    }),
  );
  const estimation = await app.service.createModel({
    id: "selection-estimation",
    name: "Estimate selection",
    profileId: "estimation",
  });
  await apply(
    estimation.document.id,
    estimationExampleOperations(app.service.getModelProfile(estimation.document)),
  );
  const planning = await app.service.createModel({
    id: "selection-planning",
    name: "Plan selection",
    profileId: "planning",
  });
  const planningProfile = app.service.getModelProfile(planning.document);
  const withScope = await apply(
    planning.document.id,
    planningCreateOperations(planning.document, planningProfile, {
      scopeId: "scope",
      label: "Plan",
      viewId: "typed",
    }),
  );
  await apply(
    planning.document.id,
    planningAddNodeOperations(withScope.document, planningProfile, {
      id: "phase",
      kind: "phase",
      label: "Phase selection",
      parentId: "scope",
      relationshipId: "contains-phase",
      viewId: "typed",
    }),
  );
  for (const sample of [
    {
      modelId: id,
      viewId: "table",
      selected: ".lens-editor .is-selected",
      target: '[data-lens-id="shared"]',
      name: "Lens",
    },
    {
      modelId: modeling.document.id,
      viewId: "typed",
      selected: ".modeling-content .is-selected",
      target: '.modeling-content [data-entity-id="classifier"]',
      name: "Modeling",
    },
    {
      modelId: estimation.document.id,
      viewId: "main",
      selected: '.estimation-node[aria-selected="true"]',
      target: '[data-estimation-id="release"]',
      name: "Estimation",
    },
    {
      modelId: planning.document.id,
      viewId: "typed",
      selected: ".planning-row.is-selected",
      target: '[data-planning-id="phase"] .planning-name-cell',
      name: "Planning",
    },
  ]) {
    phase = `${sample.name} empty selection and history replay`;
    const before = (await app.service.getModel(sample.modelId)).checksum;
    await ui.goto(`${app.url}/?model=${sample.modelId}&view=${sample.viewId}`);
    await ready();
    await ui.locator(sample.target).first().waitFor();
    const emptyURL = ui.url();
    assert.deepEqual(new URL(emptyURL).searchParams.getAll("select"), []);
    assert.equal(
      await ui.locator(sample.selected).count(),
      0,
      `${sample.name} starts with the URL's empty selection.`,
    );
    await ui.locator(sample.target).first().click();
    await ui.waitForFunction(() => new URL(location.href).searchParams.has("select"));
    assert((await ui.locator(sample.selected).count()) > 0);
    const selectedURL = ui.url();
    await ui.goBack();
    await ui.waitForFunction(
      ({ emptyURL, selected }) => location.href === emptyURL && !document.querySelector(selected),
      { emptyURL, selected: sample.selected },
    );
    await ui.setViewportSize({ width: 1420, height: 980 });
    await ui.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    assert.equal(
      await ui.locator(sample.selected).count(),
      0,
      `${sample.name} keeps empty selection after repaint.`,
    );
    assert.equal(ui.url(), emptyURL, "Repainting must not add another selection history entry.");
    await ui.goForward();
    await ui.waitForFunction(
      ({ selectedURL, selected }) =>
        location.href === selectedURL && !!document.querySelector(selected),
      { selectedURL, selected: sample.selected },
    );
    await ui.reload();
    await ready();
    assert.equal(ui.url(), selectedURL);
    assert((await ui.locator(sample.selected).count()) > 0);
    assert.equal((await app.service.getModel(sample.modelId)).checksum, before);
    check(
      `${sample.name} restores empty or selected state with Back, Forward and reload without editing the model.`,
    );
    if (sample.name === "Estimation" || sample.name === "Planning") {
      const estimationCanvas = sample.name === "Estimation";
      const inlineSelector = estimationCanvas ? ".estimation-inline" : ".planning-inline";
      const alternate = estimationCanvas
        ? '[data-estimation-id="define"]'
        : '[data-planning-id="scope"] .planning-name-cell';
      const entityId = estimationCanvas ? "release" : "phase";
      const currentSelection = estimationCanvas
        ? '[data-estimation-id="release"][aria-selected="true"]'
        : '[data-planning-id="phase"].is-selected';
      const alternateSelection = estimationCanvas
        ? '[data-estimation-id="define"][aria-selected="true"]'
        : '[data-planning-id="scope"].is-selected';
      const title = () => ui.locator(`${inlineSelector} input[type="text"]`);
      const waitSelection = async (
        url: string,
        selected: boolean,
        selector = selected ? currentSelection : sample.selected,
      ) =>
        ui.waitForFunction(
          ({ url, selector, selected }) =>
            location.href === url && !!document.querySelector(selector) === selected,
          { url, selector, selected },
        );
      const waitLabel = async (label: string) => {
        const deadline = Date.now() + 20_000;
        while (Date.now() < deadline) {
          if (
            (await app.service.getModel(sample.modelId)).document.entities[entityId]?.label ===
            label
          )
            return;
          await Bun.sleep(25);
        }
        throw new Error(`${sample.name} inline edit did not settle.`);
      };

      phase = `${sample.name} inline edit before restoring another selection`;
      await ui.locator(alternate).first().click();
      const alternateURL = ui.url();
      assert.notEqual(alternateURL, selectedURL);
      await ui.locator(sample.target).first().click();
      await waitSelection(selectedURL, true);
      await ui.locator(sample.target).first().dblclick();
      await title().waitFor();
      const edited = `${sample.name} selection history edit`;
      await title().fill(edited);
      await ui.goBack();
      await waitSelection(alternateURL, true, alternateSelection);
      await ui.locator(inlineSelector).waitFor({ state: "detached" });
      await waitLabel(edited);
      await ui.goForward();
      await waitSelection(selectedURL, true);
      await ui.goBack();
      await waitSelection(alternateURL, true, alternateSelection);
      await ui.goForward();
      await waitSelection(selectedURL, true);

      phase = `${sample.name} inline edit before clearing selection`;
      await ui.goto(emptyURL);
      await ready();
      await ui.locator(sample.target).first().click();
      await waitSelection(selectedURL, true);
      await ui.locator(sample.target).first().dblclick();
      await title().waitFor();
      const clearedEdit = `${sample.name} empty selection history edit`;
      await title().fill(clearedEdit);
      await ui.goBack();
      await waitSelection(emptyURL, false);
      await ui.locator(inlineSelector).waitFor({ state: "detached" });
      await waitLabel(clearedEdit);
      await ui.goForward();
      await waitSelection(selectedURL, true);

      phase = `${sample.name} invalid draft blocks history selection`;
      await ui.locator(sample.target).first().dblclick();
      await title().waitFor();
      const beforeInvalid = (await app.service.getModel(sample.modelId)).checksum;
      await title().fill("");
      await ui.goBack();
      await waitSelection(selectedURL, true);
      assert(await ui.locator(inlineSelector).isVisible(), "An invalid inline draft stays open.");
      assert.equal(
        await title().inputValue(),
        "",
        "An invalid inline draft is retained unchanged.",
      );
      assert.equal((await app.service.getModel(sample.modelId)).checksum, beforeInvalid);
      await ui.locator(inlineSelector).getByRole("button", { name: "Cancel", exact: true }).click();
      await ui.goForward();
      await waitSelection(selectedURL, true);
      check(
        `${sample.name} awaits inline edits for selection replay, preserves Forward, and blocks invalid drafts.`,
      );
    }
  }

  assert.deepEqual(errors, [], "View actions must not produce browser errors.");
  assert.deepEqual(
    violations,
    [],
    "View previews and windows must preserve the application's content security policy.",
  );
  await writeFile(
    path.join(artifacts, "results.json"),
    `${JSON.stringify({ status: "passed", checks, errors, violations }, null, 2)}\n`,
  );
} catch (error) {
  await page?.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify({ phase, error: String(error), checks, errors, violations }, null, 2)}\n`,
  );
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
