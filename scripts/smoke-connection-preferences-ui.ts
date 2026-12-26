/** Real-browser regression for inherited connection shapes and reversible view preferences. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ChangeSet, EdgeOccurrence, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts = path.join(repository, ".tmp/connection-preferences-ui");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "connection-preferences-ui-"));
const modelId = "connection-preferences-review";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const rejection = "Deliberate view settings rejection.";
const posts: ChangeSet[] = [];
let intercept: "hold" | "reject" | undefined;
let releaseWrite: (() => void) | undefined;
let expectedRejection = false;
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [];
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
const view = (snapshot: ModelSnapshot, id = "main") => {
  const result = snapshot.document.views[id];
  assert(result, `Missing view ${id}`);
  return result;
};
const content = (snapshot: ModelSnapshot) => {
  const { revision: _revision, ...document } = snapshot.document;
  return document;
};
async function until(predicate: () => Promise<boolean>, message: string, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  do {
    if (await predicate()) return;
    await Bun.sleep(60);
  } while (Date.now() < deadline);
  throw new Error(message);
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({
    id: modelId,
    name: "Connection preferences",
    profileId: "archimate4",
  });
  const operations: Operation[] = [
    { kind: "createView", viewId: "other", name: "Independent view" },
  ];
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 380, 200],
    ["c", 760, 40],
  ] as const) {
    operations.push({
      kind: "createEntity",
      entity: { id, type: "businessActor", label: `Actor ${id.toUpperCase()}`, properties: {} },
    });
    for (const viewId of ["main", "other"])
      operations.push({
        kind: "addNodeOccurrence",
        viewId,
        occurrence: { id, entityId: id, x, y, width: 140, height: 76 },
      });
  }
  const edges: EdgeOccurrence[] = [
    {
      id: "inherited",
      relationshipId: "inherited",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "b",
      routeMode: "auto",
    },
    {
      id: "manual",
      relationshipId: "manual",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "c",
      routing: "smooth",
      routeMode: "manual",
      routingPoints: [
        { x: 220, y: -130 },
        { x: 620, y: -130 },
      ],
      labelPlacement: { segment: 1, ratio: 0.45, offset: -22 },
    },
    {
      id: "override",
      relationshipId: "override",
      sourceOccurrenceId: "b",
      targetOccurrenceId: "c",
      routing: "polyline",
      routeMode: "auto",
      routingPoints: [
        { x: 600, y: 238 },
        { x: 600, y: 78 },
      ],
    },
  ];
  for (const edge of edges) {
    operations.push({
      kind: "createRelationship",
      relationship: {
        id: edge.relationshipId,
        type: "association",
        sourceId: edge.sourceOccurrenceId,
        targetId: edge.targetOccurrenceId,
        label: edge.id,
        properties: {},
      },
    });
    for (const viewId of ["main", "other"])
      operations.push({ kind: "addEdgeOccurrence", viewId, occurrence: { ...edge } });
  }
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  ui.on("pageerror", (error) => errors.push(`[${phase}] ${error.message}`));
  ui.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (expectedRejection && (/status of 422/.test(text) || text.includes(rejection))) return;
    errors.push(`[${phase}] ${text}`);
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  await ui.route(`**/api/models/${modelId}/changes`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts.push(route.request().postDataJSON() as ChangeSet);
    const decision = intercept;
    intercept = undefined;
    if (decision === "hold") {
      await new Promise<void>((resolve) => {
        releaseWrite = resolve;
      });
      releaseWrite = undefined;
    } else if (decision === "reject") {
      expectedRejection = true;
      return route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "VALIDATION", message: rejection, details: [] } }),
      });
    }
    return route.continue();
  });
  const model = () => service.getModel(modelId);
  const frames = () =>
    ui.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const saved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui.locator('#save-state[data-saving="false"]').waitFor({ state: "attached" });
    await ui.waitForFunction(() => {
      const select = document.querySelector<HTMLSelectElement>("#presentation-mode");
      return select && !select.disabled;
    });
    const revision = (await model()).document.revision;
    await ui.waitForFunction(
      (value) => document.getElementById("revision")?.textContent === `Revision ${value}`,
      revision,
    );
    await frames();
  };
  const edgeElement = (id: string) => ui.locator(`#canvas-host [data-edge-id="edge:${id}"]`);
  const settings = async () => {
    if (
      !(await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open))
    )
      await ui.locator("#view-menu > summary").click();
    await ui.locator("#connection-routing").waitFor();
    const routing = ui.locator("#view-routing-settings");
    if (!(await routing.evaluate((element) => (element as HTMLDetailsElement).open)))
      await routing.locator("summary").click();
  };
  const closeSettings = async () => {
    if (await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open))
      await ui.locator("#view-menu > summary").click();
  };
  const settingsSaved = async () => {
    await ui
      .locator('#connection-settings-status[data-state="saved"]')
      .waitFor({ state: "attached" });
    await saved();
  };
  const applied = async (before: ModelSnapshot) => {
    await until(
      async () => (await model()).document.revision > before.document.revision,
      `The connection change was not saved during ${phase}.`,
    );
    await saved();
    return model();
  };
  const undo = async (expected: ModelSnapshot) => {
    await closeSettings();
    const before = await model();
    await ui.locator("#undo-edit").click();
    const restored = await applied(before);
    assert.deepEqual(
      content(restored),
      content(expected),
      "One Undo must restore exact settings, raw shape overrides, bends and ownership.",
    );
    return restored;
  };
  const applySettings = async (
    shape: string,
    overlap: "none" | "by-type" | "all" = "by-type",
    gap = 26,
    nodeGap = 36,
    nodeEdgeGap = 14,
  ) => {
    await settings();
    const before = await model();
    // Invalid raw input holds the whole coherent edit until its final number is complete.
    await ui.locator("#minimum-edge-distance").fill("");
    await ui.locator("#connection-routing").selectOption(shape);
    await ui
      .locator("#view-routing-strategy")
      .selectOption({ none: "separate", "by-type": "share-by-type", all: "share-all" }[overlap]);
    await ui.locator("#minimum-node-distance").fill(String(nodeGap));
    await ui.locator("#minimum-node-edge-distance").fill(String(nodeEdgeGap));
    await ui.locator("#minimum-edge-distance").fill(String(gap));
    await ui.locator("#minimum-edge-distance").press("Tab");
    const after = await applied(before);
    await settingsSaved();
    return { before, after };
  };
  const changeShape = async (shape: string) => {
    await settings();
    const before = await model();
    await ui.locator("#connection-routing").selectOption(shape);
    const after = await applied(before);
    await settingsSaved();
    return { before, after };
  };
  const chooseEdge = async (id: string) => {
    await closeSettings();
    await ui.locator("#zoom-fit").click();
    await frames();
    const point = await edgeElement(id)
      .locator("path.link-hit")
      .evaluate((element) => {
        const path = element as SVGPathElement,
          point = path.getPointAtLength(path.getTotalLength() * 0.35),
          matrix = path.getScreenCTM();
        if (!matrix) throw new Error("The edge is not rendered.");
        const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix);
        return { x: screen.x, y: screen.y };
      });
    await ui.mouse.click(point.x, point.y);
    await until(
      async () => (await edgeElement(id).getAttribute("class"))?.includes("link-selected") ?? false,
      `Edge ${id} was not selected.`,
    );
    if ((await ui.locator("#toggle-inspector").getAttribute("aria-expanded")) !== "true")
      await ui.locator("#toggle-inspector").click();
    await ui.locator("#edge-routing").waitFor();
    const occurrence = view(await model()).edges[id];
    assert(occurrence);
    await ui.waitForFunction(
      (expected) => {
        const value = (id: string) => document.querySelector<HTMLSelectElement>(`#${id}`)?.value;
        return (
          value("edge-routing") === expected.routing &&
          value("edge-route-mode") === expected.mode &&
          value("relationship-source") === expected.source &&
          value("relationship-target") === expected.target
        );
      },
      {
        routing: occurrence.routing ?? "",
        mode: occurrence.routeMode ?? (occurrence.routingPoints?.length ? "manual" : "auto"),
        source: occurrence.sourceOccurrenceId,
        target: occurrence.targetOccurrenceId,
      },
    );
  };
  const action = async (id: string) => {
    await ui.locator("#edit-menu-trigger").click();
    const dialog = ui.locator("#editor-actions-dialog[open]");
    await dialog.waitFor();
    await dialog.locator(`[data-action-id="${id}"]`).click();
    await dialog.waitFor({ state: "hidden" });
  };
  const navigate = async (id: string) => {
    await closeSettings();
    {
      const rail = ui.locator('[data-right-rail-toggle="views"]');
      const viewsToggle = ui.locator("#toggle-views-section");
      if (
        (await viewsToggle.getAttribute("aria-expanded")) !== "true" ||
        (await ui.locator("#sidebar").getAttribute("data-collapsed")) === "true"
      ) {
        if (await rail.isVisible()) await rail.click();
        else if ((await viewsToggle.getAttribute("aria-expanded")) !== "true")
          await viewsToggle.click();
      }
    }
    await ui.locator(`.view-item[data-view-id="${id}"]`).click();
    await ui.waitForFunction(
      (viewId) =>
        document
          .querySelector(`.view-item[data-view-id="${viewId}"]`)
          ?.classList.contains("active"),
      id,
    );
    await saved();
    await ui.locator("#zoom-fit").click();
    await frames();
  };
  const openLayout = async () => {
    await closeSettings();
    await ui.locator("#layout-view").click();
    await ui.locator('#canvas-context-menu [data-action-id="layout-route"]').click();
    const dialog = ui.locator(".layout-dialog[open]");
    await dialog.waitFor();
    return dialog;
  };
  const chooseBalanced = async (searchable = false) => {
    await settings();
    const strategy = ui.locator("#view-routing-strategy");
    const ordinary = await strategy.inputValue();
    if (searchable) {
      await strategy.click();
      const popup = ui.locator(".searchable-select-popup");
      await popup.waitFor();
      await popup.getByRole("combobox").fill("balanced");
      await popup.getByRole("option", { name: "Balanced routes…", exact: true }).click();
    } else await strategy.selectOption("balanced");
    assert.equal(
      await strategy.inputValue(),
      ordinary,
      "Balanced immediately restores the ordinary saved or draft panel choice.",
    );
  };
  const balancedPreview = async (scope: "all" | "visible" = "all") => {
    const dialog = ui.locator(".layout-dialog[open]");
    await dialog.waitFor();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Connections", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await dialog.getByLabel("Routing strategy", { exact: true }).inputValue(),
      "balanced",
    );
    assert.equal(
      await dialog.getByLabel("Default edge shape", { exact: true }).inputValue(),
      "perpendicular",
    );
    assert.equal(await dialog.getByLabel("Default edge shape", { exact: true }).isDisabled(), true);
    assert.equal(
      await dialog.getByLabel("Preserve manual routes", { exact: true }).isChecked(),
      true,
    );
    assert.equal(await dialog.getByLabel("Scope", { exact: true }).inputValue(), scope);
    await ui.waitForFunction(() => {
      const state = document
        .querySelector(".layout-dialog[open] .layout-preview")
        ?.getAttribute("data-layout-state");
      return state === "ready" || state === "partial" || state === "error";
    });
    assert.equal(
      await dialog.locator(".layout-error").count(),
      0,
      (await dialog.locator(".layout-status").textContent()) ?? "Balanced preview failed.",
    );
    assert.equal(await dialog.locator('[data-testid="balanced-routing-quality"] table').count(), 1);
    return dialog;
  };
  const cancelBalanced = async () => {
    const dialog = ui.locator(".layout-dialog[open]");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    assert(
      await ui
        .locator("#view-menu > summary")
        .evaluate((element) => document.activeElement === element),
      "Cancel restores focus to the visible View menu entry point.",
    );
  };
  const capture = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await saved();
  await ui.locator("#zoom-fit").click();
  await frames();

  phase = "initial defaults and invalid autosave draft";
  assert.equal(
    await ui.locator("#view-display-settings + #view-routing-settings:not([open])").count(),
    1,
  );
  await settings();
  assert.equal(
    await ui
      .locator(
        "#toggle-diagram-tools, #apply-connection-settings, #reset-connection-settings, #connection-settings-action",
      )
      .count(),
    0,
  );
  assert.equal(await ui.locator("#connection-routing").inputValue(), "smooth");
  assert.equal(await ui.locator("#edge-overlap").count(), 0);
  assert.equal(await ui.locator("#view-routing-strategy").inputValue(), "separate");
  assert.deepEqual(await ui.locator("#view-routing-strategy option").allTextContents(), [
    "Separate paths (standard)",
    "Balanced routes…",
    "Share near nodes by type",
    "Share near nodes across types",
  ]);
  assert.equal(await ui.locator("#minimum-node-distance").inputValue(), "24");
  assert.equal(await ui.locator("#minimum-node-edge-distance").inputValue(), "10");
  assert.equal(await ui.locator("#minimum-edge-distance").inputValue(), "18");
  assert.equal(await edgeElement("inherited").getAttribute("data-routing"), "smooth");
  assert.deepEqual(
    await model(),
    seeded,
    "Reading fallback preferences cannot materialize saved defaults.",
  );
  await chooseEdge("inherited");
  assert.equal(
    await ui.locator("#edge-routing").inputValue(),
    "",
    "New edges begin at View default.",
  );
  await settings();
  await ui.locator("#connection-routing").click();
  const popup = ui.locator(".searchable-select-popup");
  await popup.waitFor();
  await popup.getByRole("combobox").fill("SMOOTH");
  await popup.getByRole("option", { name: "Smooth", exact: true }).click();
  assert(
    await ui.locator("#connection-settings-form").isVisible(),
    "A nested select must not close View settings.",
  );
  await ui.locator("#minimum-edge-distance").fill("3");
  assert(
    await ui
      .locator("#minimum-edge-distance")
      .evaluate((element) => (element as HTMLInputElement).validity.rangeUnderflow),
  );
  await ui.locator("#minimum-edge-distance").fill("");
  await ui.locator("#connection-routing").selectOption("perpendicular");
  await ui.locator("#view-routing-strategy").selectOption("share-all");
  await ui.locator('#connection-settings-status[data-state="invalid"]').waitFor();
  const invalidBalancedPosts = posts.length;
  await chooseBalanced();
  await frames();
  assert.equal(
    await ui.locator(".layout-dialog[open]").count(),
    0,
    "Invalid draft values block Balanced preview.",
  );
  assert.equal(await ui.locator("#connection-settings-form").isVisible(), true);
  assert.equal(
    posts.length,
    invalidBalancedPosts,
    "Balanced cannot submit an invalid settings draft.",
  );
  await ui.waitForTimeout(550);
  assert.deepEqual(await model(), seeded, "An invalid number blocks the whole settings draft.");
  await navigate("other");
  await settings();
  assert.equal(await ui.locator("#connection-routing").inputValue(), "smooth");
  assert.equal(await ui.locator("#minimum-edge-distance").inputValue(), "18");
  await navigate("main");
  await settings();
  assert.equal(await ui.locator("#connection-routing").inputValue(), "perpendicular");
  assert.equal(await ui.locator("#view-routing-strategy").inputValue(), "share-all");
  assert.equal(await ui.locator("#minimum-edge-distance").inputValue(), "");
  assert.deepEqual(
    await model(),
    seeded,
    "A retained invalid draft cannot leak into a different view.",
  );
  await ui.locator("#connection-routing").selectOption("smooth");
  await ui.locator("#view-routing-strategy").selectOption("separate");
  await ui.locator("#minimum-edge-distance").fill("18");
  await ui.waitForTimeout(550);
  assert.deepEqual(await model(), seeded, "Returning every field to its saved value is a no-op.");
  check(
    "One View menu keeps defaults sparse; invalid raw settings survive navigation without writes or cross-view leakage",
  );

  phase = "View balanced strategy opens a filtered read-only preview";
  await closeSettings();
  await ui.locator("#layout-view").focus();
  await ui.keyboard.press("Control+f");
  await ui.locator("#find-query").fill("Actor A");
  await ui.locator("#find-type").selectOption("node:businessActor");
  await ui.waitForFunction(() => document.getElementById("find-count")?.textContent === "1 match");
  await ui.locator("#filter-options > summary").click();
  await ui.locator("#view-filter-mode").selectOption("visible");
  await ui.waitForFunction(
    () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 1,
  );
  await ui.keyboard.press("Escape");
  const beforeBalanced = await model(),
    balancedPosts = posts.length;
  await chooseBalanced(true);
  await balancedPreview("visible");
  assert.deepEqual(
    await model(),
    beforeBalanced,
    "Choosing Balanced and calculating its preview does not change the model.",
  );
  assert.equal(posts.length, balancedPosts);
  await cancelBalanced();
  assert.deepEqual(
    await model(),
    beforeBalanced,
    "Cancel keeps both routes and saved preferences unchanged.",
  );
  assert.equal(posts.length, balancedPosts);
  await ui.locator("#clear-view-filter").click();
  await ui.waitForFunction(
    () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 3,
  );
  await ui.locator("#filter-options > summary").click();
  await ui.locator("#view-filter-mode").selectOption("select");
  await ui.keyboard.press("Escape");
  await ui.locator("#canvas-host").click({ position: { x: 20, y: 20 } });
  await frames();
  check(
    "View Balanced opens the reviewed Connections preset through the searchable select, defaults to the filtered scope, writes nothing on preview/Cancel and restores View focus",
  );

  phase = "View balanced strategy waits for its valid settings flush";
  await settings();
  const beforeBalancedFlush = await model(),
    flushPosts = posts.length;
  intercept = "hold";
  await ui.locator("#minimum-edge-distance").fill("22");
  await ui.locator("#minimum-edge-distance").press("Tab");
  await until(async () => !!releaseWrite, "The pre-preview settings write was not held.");
  await chooseBalanced();
  await frames();
  assert.equal(
    await ui.locator(".layout-dialog[open]").count(),
    0,
    "Balanced waits for a confirmed settings flush.",
  );
  assert.deepEqual(await model(), beforeBalancedFlush);
  releaseWrite?.();
  const flushedPreview = await balancedPreview();
  assert.equal(
    await flushedPreview.getByLabel("Edge to edge distance", { exact: true }).inputValue(),
    "22",
  );
  const afterBalancedFlush = await model();
  assert.equal(view(afterBalancedFlush).layout?.minimumEdgeDistance, 22);
  assert.equal(
    posts.length,
    flushPosts + 1,
    "Only the already requested setting is persisted; Balanced itself is not autosaved.",
  );
  await cancelBalanced();
  assert.deepEqual(await model(), afterBalancedFlush);
  await undo(beforeBalancedFlush);
  check(
    "A held valid setting flush completes before Balanced opens its fresh preview; the preview adds no save or Undo entry",
  );

  phase = "narrow settings and toolbar accessibility";
  await settings();
  await ui.locator("#view-routing-strategy").click();
  await ui.locator(".searchable-select-popup").waitFor();
  await capture("settings-desktop");
  await ui.keyboard.press("Escape");
  await ui.setViewportSize({ width: 390, height: 844 });
  await frames();
  for (const id of ["auto-edge", "layout-view", "view-filter"]) {
    const control = ui.locator(`#${id}`);
    assert(await control.getAttribute("aria-label"));
    assert(await control.getAttribute("title"));
    const bounds = await control.boundingBox();
    assert(
      bounds && bounds.width >= 32 && bounds.height >= 32,
      `${id} needs a usable compact target.`,
    );
  }
  await settings();
  await ui.locator("#toggle-connection-reset").click();
  await ui.locator("#clear-view-edges").scrollIntoViewIfNeeded();
  assert(
    await ui.locator("#clear-view-edges").evaluate((element) => {
      const rect = element.getBoundingClientRect(),
        hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return rect.top >= 0 && rect.bottom <= innerHeight && hit !== null && element.contains(hit);
    }),
    "Reset commands remain reachable in narrow View settings.",
  );
  assert(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await ui.locator("#toggle-connection-reset").click();
  await ui.locator("#view-routing-strategy").scrollIntoViewIfNeeded();
  await ui.locator("#view-routing-strategy").click();
  await ui.locator(".searchable-select-popup").waitFor();
  await capture("settings-narrow");
  await ui.keyboard.press("Escape");
  assert(
    await ui
      .locator("#view-routing-strategy")
      .evaluate((element) => document.activeElement === element),
    "Closing the searchable strategy popup restores its select focus.",
  );
  await ui.locator("#minimum-edge-distance").focus();
  await ui.keyboard.press("Escape");
  assert(
    !(await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open)),
  );
  assert(
    await ui
      .locator("#view-menu > summary")
      .evaluate((element) => document.activeElement === element),
  );
  check(
    "Icon controls retain names, hover titles and usable targets; View settings/reset commands fit390px and Escape restores focus",
  );
  await ui.setViewportSize({ width: 1440, height: 1000 });
  await frames();

  phase = "immediate shape autosave and exact history";
  const shape = await changeShape("perpendicular");
  assert.deepEqual(
    view(shape.after).layout,
    { ...view(shape.before).layout, connectionRouting: "perpendicular" },
    "A shape-only edit preserves absent and unrelated preferences.",
  );
  assert.equal(view(shape.after).edges.inherited?.routing, undefined);
  assert.deepEqual(view(shape.after).edges.manual, view(shape.before).edges.manual);
  assert.deepEqual(view(shape.after).edges.override, view(shape.before).edges.override);
  assert.deepEqual(view(shape.after).nodes, view(shape.before).nodes);
  assert.equal(await edgeElement("inherited").getAttribute("data-routing"), "orthogonal-rounded");
  assert.equal(await edgeElement("manual").getAttribute("data-routing"), "smooth");
  assert.equal(await edgeElement("override").getAttribute("data-routing"), "polyline");
  await undo(shape.before);
  const beforeShapeRedo = await model();
  await ui.locator("#redo-edit").click();
  assert.deepEqual(content(await applied(beforeShapeRedo)), content(shape.after));
  check(
    "Changing shape saves automatically, routes only inherited edges and has one exact Undo/Redo",
  );

  phase = "coherent spacing autosave";
  const first = await applySettings("perpendicular");
  assert.deepEqual(view(first.after).layout, {
    ...view(first.before).layout,
    connectionRouting: "perpendicular",
    edgeOverlap: "by-type",
    minimumEdgeDistance: 26,
    minimumNodeDistance: 36,
    minimumNodeEdgeDistance: 14,
  });
  assert.deepEqual(
    view(first.after).nodes,
    view(first.before).nodes,
    "Saving spacing preferences does not move nodes.",
  );
  assert.deepEqual(view(first.after).edges.manual, view(first.before).edges.manual);
  assert.deepEqual(view(first.after).edges.override, view(first.before).edges.override);
  await undo(first.before);
  const beforeSpacingRedo = await model();
  await ui.locator("#redo-edit").click();
  assert.deepEqual(content(await applied(beforeSpacingRedo)), content(first.after));
  check(
    "Node–node, node–edge and edge–edge minima save coherently without moving nodes or overwriting explicit/manual paths",
  );

  phase = "newer settings while saving";
  await settings();
  const beforeRapid = await model(),
    rapidPosts = posts.length;
  intercept = "hold";
  await ui.locator("#connection-routing").selectOption("direct");
  await until(async () => !!releaseWrite, "The first setting write was not held.");
  assert(await ui.locator("#connection-routing").isEnabled());
  assert.equal(
    await ui.locator("#connection-settings-status").getAttribute("data-state"),
    "saving",
  );
  await chooseBalanced();
  await frames();
  assert.equal(await ui.locator(".layout-dialog[open]").count(), 0);
  await ui.locator("#view-routing-strategy").selectOption("share-all");
  await ui.locator("#connection-routing").selectOption("smooth");
  await ui.locator("#minimum-edge-distance").fill("32");
  assert.deepEqual(await model(), beforeRapid, "The held write is not confirmed yet.");
  releaseWrite?.();
  await until(async () => {
    const layout = view(await model()).layout;
    return (
      layout?.connectionRouting === "smooth" &&
      layout.edgeOverlap === "all" &&
      layout.minimumEdgeDistance === 32
    );
  }, "Latest settings were not saved after the first receipt.");
  await settingsSaved();
  assert.equal(
    await ui.locator(".layout-dialog[open]").count(),
    0,
    "A newer ordinary strategy cancels the pending Balanced launch.",
  );
  assert.equal(
    posts.length - rapidPosts,
    2,
    "Rapid edits during a save coalesce into one later write.",
  );
  assert.equal(await ui.locator("#minimum-edge-distance").inputValue(), "32");
  await closeSettings();
  let before = await model();
  await ui.locator("#undo-edit").click();
  await applied(before);
  before = await model();
  await ui.locator("#undo-edit").click();
  assert.deepEqual(content(await applied(before)), content(beforeRapid));
  check(
    "Settings stay editable during a save, retain the latest edits, cancel a superseded Balanced launch, serialize receipts and preserve exact Undo boundaries",
  );

  phase = "rejected settings and explicit retry";
  await settings();
  const beforeRejected = await model();
  intercept = "reject";
  await ui.locator("#connection-routing").selectOption("direct");
  await ui.locator('#connection-settings-status[data-state="error"]').waitFor();
  assert.equal(await ui.locator("#connection-routing").inputValue(), "direct");
  assert.deepEqual(await model(), beforeRejected);
  const rejectedPosts = posts.length;
  await ui.locator("#view-routing-strategy").selectOption("share-all");
  await ui.waitForTimeout(550);
  assert.equal(posts.length, rejectedPosts, "An error never silently replays a newer draft.");
  await chooseBalanced();
  await frames();
  assert.equal(
    await ui.locator(".layout-dialog[open]").count(),
    0,
    "A failed settings draft blocks Balanced until an explicit retry succeeds.",
  );
  assert.equal(await ui.locator("#connection-settings-form").isVisible(), true);
  assert.equal(await ui.locator("#connection-settings-status").getAttribute("data-state"), "error");
  assert.equal(posts.length, rejectedPosts);
  await ui.locator("#retry-connection-settings").click();
  await applied(beforeRejected);
  await settingsSaved();
  assert.equal(view(await model()).layout?.connectionRouting, "direct");
  assert.equal(view(await model()).layout?.edgeOverlap, "all");
  await undo(beforeRejected);
  check(
    "A rejected autosave retains the visible draft, blocks automatic replay and recovers through explicit Retry",
  );

  phase = "whole view reset commands";
  await changeShape("direct");
  for (const [resetAction, placement] of [
    ["reset", "view"],
    ["clear", "actions"],
    ["reset", "actions"],
    ["clear", "view"],
  ] as const) {
    const before = await model();
    if (placement === "view") {
      await settings();
      if ((await ui.locator("#toggle-connection-reset").getAttribute("aria-expanded")) !== "true")
        await ui.locator("#toggle-connection-reset").click();
      await ui.locator(resetAction === "reset" ? "#reset-view-edges" : "#clear-view-edges").click();
    } else {
      await closeSettings();
      await action(resetAction === "reset" ? "reset-view-edges" : "clear-view-edges");
    }
    const after = await applied(before);
    await settingsSaved();
    assert.deepEqual(
      view(after).layout,
      view(before).layout,
      "Reset commands use saved defaults without changing them.",
    );
    for (const [id, edge] of Object.entries(view(after).edges)) {
      assert.equal(edge.routing, undefined);
      if (resetAction === "reset") {
        assert.deepEqual(edge.routingPoints, view(before).edges[id]?.routingPoints);
        assert.equal(edge.routeMode, view(before).edges[id]?.routeMode);
        assert.deepEqual(edge.labelPlacement, view(before).edges[id]?.labelPlacement);
      } else {
        assert.deepEqual(edge.routingPoints ?? [], []);
        assert.equal(edge.routeMode, "auto");
        assert.equal(edge.labelPlacement, undefined);
      }
    }
    assert.deepEqual(view(after).nodes, view(before).nodes);
    assert.deepEqual(after.document.relationships, before.document.relationships);
    await undo(before);
  }
  check(
    "Both whole-view reset commands work beside Default shape and in Actions, preserve their stated scope and undo atomically",
  );
  await changeShape("perpendicular");

  phase = "per-edge inheritance and reset actions";
  await chooseEdge("manual");
  const beforeInspector = await model();
  assert.equal(
    await ui.locator("#save-relationship").count(),
    0,
    "The Inspector saves changes automatically.",
  );
  await ui.locator("#edge-routing").selectOption("");
  const afterInspector = await applied(beforeInspector);
  assert.equal(view(afterInspector).edges.manual?.routing, undefined);
  assert.deepEqual(
    view(afterInspector).edges.manual?.routingPoints,
    view(beforeInspector).edges.manual?.routingPoints,
  );
  assert.equal(view(afterInspector).edges.manual?.routeMode, "manual");
  assert.equal(await edgeElement("manual").getAttribute("data-routing"), "orthogonal-rounded");
  await undo(beforeInspector);
  for (const id of ["route-default", "route-reset", "inspector-clear"]) {
    phase = `per-edge reset: ${id}`;
    await chooseEdge("manual");
    const before = await model();
    if (id === "inspector-clear") {
      await ui
        .locator("#inspector-content")
        .getByRole("button", { name: "Clear bends & reset", exact: true })
        .click();
      assert.equal(await ui.locator("#edge-routing").inputValue(), "");
      assert.equal(await ui.locator("#edge-route-mode").inputValue(), "auto");
    } else await action(id);
    const after = await applied(before);
    const edge = view(after).edges.manual;
    assert(edge);
    assert.equal(edge.routing, undefined);
    if (id === "route-default") {
      assert.deepEqual(edge.routingPoints, view(before).edges.manual?.routingPoints);
      assert.equal(edge.routeMode, "manual");
    } else {
      assert.deepEqual(edge.routingPoints ?? [], []);
      assert.equal(edge.routeMode, "auto");
      assert.equal(edge.labelPlacement, undefined);
    }
    await undo(before);
  }
  check(
    "Inspector View default and both per-edge Reset actions remove the override and have exact Undo",
  );

  phase = "valid navigation flush and reload";
  await settings();
  intercept = "hold";
  await ui.locator("#minimum-node-distance").fill("45");
  await ui.locator("#minimum-node-distance").press("Tab");
  await until(async () => !!releaseWrite, "The navigation settings flush was not held.");
  await chooseBalanced();
  await closeSettings();
  {
    const rail = ui.locator('[data-right-rail-toggle="views"]');
    const viewsToggle = ui.locator("#toggle-views-section");
    if (
      (await viewsToggle.getAttribute("aria-expanded")) !== "true" ||
      (await ui.locator("#sidebar").getAttribute("data-collapsed")) === "true"
    ) {
      if (await rail.isVisible()) await rail.click();
      else if ((await viewsToggle.getAttribute("aria-expanded")) !== "true")
        await viewsToggle.click();
    }
  }
  await ui.locator('.view-item[data-view-id="other"]').click();
  releaseWrite?.();
  await ui.waitForFunction(() =>
    document.querySelector('.view-item[data-view-id="other"]')?.classList.contains("active"),
  );
  await saved();
  assert.equal(
    await ui.locator(".layout-dialog[open]").count(),
    0,
    "Navigation intent cancels a Balanced launch waiting on the original view's save.",
  );
  await settings();
  assert.equal(await ui.locator("#connection-routing").inputValue(), "smooth");
  assert.equal(await ui.locator("#minimum-node-distance").inputValue(), "24");
  assert.equal(
    view(await model(), "main").layout?.minimumNodeDistance,
    45,
    "Leaving a view flushes its valid settings draft.",
  );
  assert.equal(view(await model(), "other").layout?.minimumNodeDistance, undefined);
  await navigate("main");
  await settings();
  assert.equal(await ui.locator("#connection-routing").inputValue(), "perpendicular");
  assert.equal(await ui.locator("#view-routing-strategy").inputValue(), "share-by-type");
  assert.equal(await ui.locator("#minimum-node-distance").inputValue(), "45");
  const persisted = await model();
  await ui.reload();
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await saved();
  await settings();
  assert.equal(await ui.locator("#connection-routing").inputValue(), "perpendicular");
  assert.equal(await ui.locator("#view-routing-strategy").inputValue(), "share-by-type");
  assert.equal(await ui.locator("#minimum-edge-distance").inputValue(), "26");
  assert.equal(await ui.locator("#minimum-node-distance").inputValue(), "45");
  assert.deepEqual(await model(), persisted);
  check(
    "Navigation cancels a pending Balanced launch and flushes valid preferences into their original view; saved defaults survive reload",
  );

  phase = "layout default preview cancel apply and undo";
  const beforePreview = await model(),
    dialog = await openLayout();
  assert.equal(
    await dialog.getByLabel("Default edge shape", { exact: true }).inputValue(),
    "perpendicular",
  );
  assert.equal(
    await dialog.getByLabel("Routing strategy", { exact: true }).inputValue(),
    "share-by-type",
  );
  assert.equal(
    await dialog.getByLabel("Relationship direction", { exact: true }).inputValue(),
    "reverse",
  );
  await dialog.getByLabel("Default edge shape", { exact: true }).selectOption("smooth");
  await dialog.getByLabel("Routing strategy", { exact: true }).selectOption("share-all");
  await dialog.locator('[data-layout-state="ready"]').waitFor();
  assert.deepEqual(
    await model(),
    beforePreview,
    "A layout preview cannot write its shape preference.",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await model(), beforePreview);
  const applyDialog = await openLayout();
  const preserveManual = applyDialog.getByLabel("Preserve manual routes", { exact: true });
  assert.equal(
    await preserveManual.isChecked(),
    false,
    "Layout starts with manual-route protection off.",
  );
  await preserveManual.check();
  assert.equal(
    await applyDialog.getByLabel("Default edge shape", { exact: true }).inputValue(),
    "perpendicular",
  );
  await applyDialog.getByLabel("Default edge shape", { exact: true }).selectOption("direct");
  await applyDialog.getByLabel("Routing strategy", { exact: true }).selectOption("separate");
  await applyDialog.getByLabel("Edge to edge distance", { exact: true }).fill("34");
  await applyDialog.locator('[data-layout-state="ready"]').waitFor();
  await capture("layout-shape-preview");
  await applyDialog.getByRole("button", { name: "Route connections", exact: true }).click();
  await applyDialog.waitFor({ state: "hidden" });
  const afterLayout = await applied(beforePreview);
  assert.equal(view(afterLayout).layout?.connectionRouting, "direct");
  assert.equal(view(afterLayout).layout?.edgeOverlap, "none");
  assert.equal(view(afterLayout).layout?.minimumEdgeDistance, 34);
  assert.deepEqual(
    view(afterLayout).nodes,
    view(beforePreview).nodes,
    "Route connections keeps node positions.",
  );
  assert.deepEqual(view(afterLayout).edges.manual, view(beforePreview).edges.manual);
  assert.equal(
    view(afterLayout).edges.override?.routing,
    view(beforePreview).edges.override?.routing,
    "Route connections may refresh an automatic path but must retain its explicit shape.",
  );
  await undo(beforePreview);
  check(
    "Layout reads and saves the same shape/overlap defaults; cancel is read-only and Apply has exact Undo",
  );

  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await Promise.all(
    ["failure.json", "failure.png"].map((name) => rm(path.join(artifacts, name), { force: true })),
  );
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, checks, errors, cspViolations }, null, 2),
  );
  process.stdout.write(`${JSON.stringify({ ok: true, artifacts, checks }, null, 2)}\n`);
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: error instanceof Error ? error.stack : String(error),
        checks,
        errors,
        cspViolations,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  releaseWrite?.();
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
