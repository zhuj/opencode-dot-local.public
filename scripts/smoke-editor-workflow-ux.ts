/** Real-browser regression for compact chrome, contextual actions and convenient layouts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import { viewRoutePoints } from "#diagram/client/view-route-geometry.js";
import { resolveConnectionPreferences } from "#diagram/connection-preferences.js";
import type { ModelSnapshot, Operation, Point, Profile } from "#diagram/contracts.js";
import { nodePortLayoutBounds } from "#diagram/port-geometry.js";
import { portsForView } from "#diagram/port-placement.js";
import { schematicBand, schematicEdgeRole } from "#diagram/schematic-policy.js";
import type { SchematicNode } from "#diagram/schematic-types.js";
import { startServer } from "#diagram/server/api.js";
import { scoreTypedRoutes } from "#diagram/typed-layout/route-quality.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.EDITOR_UX_ARTIFACTS ?? path.join(repository, ".tmp/editor-workflow-ux");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "editor-workflow-ux-"));
const modelId = "editor-workflow-review",
  mainView = "main";
const modelName = "Portfolio transformation model with a deliberately long descriptive name";
const viewName = "Shared services and platform ownership — long overview title";
const ids = ["root", "a", "b", "c", "d", "sink"] as const;
const arcs = [
  ["root", "a"],
  ["root", "b"],
  ["a", "d"],
  ["b", "c"],
  ["c", "sink"],
  ["d", "sink"],
] as const;
const initial: Record<string, Point> = {
  root: { x: 0, y: 220 },
  a: { x: 320, y: 40 },
  b: { x: 320, y: 400 },
  c: { x: 660, y: 40 },
  d: { x: 660, y: 400 },
  sink: { x: 980, y: 220 },
};
const labels: Record<string, string> = {
  root: "Alpha root",
  a: "Alpha platform",
  b: "Alpha services",
  c: "Gamma leaf",
  d: "Delta leaf",
  sink: "Omega delivery",
};
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
function required<T>(value: T | undefined, label: string): T {
  assert(value !== undefined, label);
  return value;
}
const view = (snapshot: ModelSnapshot, id = mainView) =>
  required(snapshot.document.views[id], `Missing view ${id}`);
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
async function until(predicate: () => Promise<boolean>, message: string, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  do {
    if (await predicate()) return;
    await Bun.sleep(60);
  } while (Date.now() < deadline);
  throw new Error(message);
}
function crossings(snapshot: ModelSnapshot): number {
  const nodes = view(snapshot).nodes;
  const center = (id: string) => {
    const item = required(nodes[id], id);
    return { x: item.x + item.width / 2, y: item.y + item.height / 2 };
  };
  const side = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let count = 0;
  for (const [index, one] of arcs.entries())
    for (const two of arcs.slice(index + 1)) {
      if (new Set([...one, ...two]).size < 4) continue;
      const a = center(one[0]),
        b = center(one[1]),
        c = center(two[0]),
        d = center(two[1]);
      if (side(a, b, c) * side(a, b, d) < -1e-8 && side(c, d, a) * side(c, d, b) < -1e-8) count++;
    }
  return count;
}

function displayedQuality(snapshot: ModelSnapshot, profile: Profile) {
  const document = snapshot.document,
    current = view(snapshot);
  const ports = portsForView(document, profile, current);
  const nodeType = (id: string) => {
    const occurrence = required(current.nodes[id], id);
    const entity = required(document.entities[occurrence.entityId], occurrence.entityId);
    return required(
      profile.nodeTypes.find((type) => type.id === entity.type),
      entity.type,
    );
  };
  const nodes: SchematicNode[] = Object.values(current.nodes).map((occurrence) => {
    const type = nodeType(occurrence.id),
      definitions = ports.get(occurrence.id);
    return {
      occurrence,
      type,
      envelope: nodePortLayoutBounds(occurrence, definitions),
      band: schematicBand(profile, type),
      ...(definitions ? { ports: definitions } : {}),
    };
  });
  const routes = Object.values(current.edges).map((occurrence) => {
    const relationship = required(
      document.relationships[occurrence.relationshipId],
      occurrence.relationshipId,
    );
    const type = required(
      profile.edgeTypes.find((type) => type.id === relationship.type),
      relationship.type,
    );
    return {
      edge: {
        occurrence,
        relationship,
        type,
        role: schematicEdgeRole(profile, type),
        caption: relationship.label ?? "",
      },
      points: viewRoutePoints(
        document,
        occurrence,
        required(current.nodes[occurrence.sourceOccurrenceId], occurrence.sourceOccurrenceId),
        required(current.nodes[occurrence.targetOccurrenceId], occurrence.targetOccurrenceId),
        ports,
        nodeType(occurrence.sourceOccurrenceId),
        nodeType(occurrence.targetOccurrenceId),
      ),
    };
  });
  return scoreTypedRoutes({
    nodes,
    routes,
    protectManual: false,
    ...resolveConnectionPreferences(current.layout),
  });
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({ id: modelId, name: modelName, profileId: "archimate4" });
  const operations: Operation[] = [
    { kind: "renameView", viewId: mainView, name: viewName },
    { kind: "createView", viewId: "wide", name: "Wide hierarchy for readable layout controls" },
  ];
  for (const [index, id] of ids.entries()) {
    operations.push(
      {
        kind: "createEntity",
        entity: { id, type: "businessActor", label: required(labels[id], id), properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId: mainView,
        occurrence: { id, entityId: id, ...required(initial[id], id), width: 140, height: 76 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "wide",
        occurrence: {
          id,
          entityId: id,
          x: index * 260,
          y: (index % 2) * 70,
          width: 140,
          height: 76,
        },
      },
    );
  }
  for (const [sourceId, targetId] of arcs) {
    const id = `${sourceId}-${targetId}`;
    operations.push({
      kind: "createRelationship",
      relationship: {
        id,
        type: sourceId === "d" ? "association" : "composition",
        sourceId,
        targetId,
        properties: {},
      },
    });
    for (const viewId of [mainView, "wide"])
      operations.push({
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          routeMode: "auto",
          routing: "orthogonal-rounded",
        },
      });
  }
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  assert(crossings(seeded) > 0, "The fixture starts with a genuine avoidable layer crossing.");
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
    if (message.type() === "error") errors.push(`[${phase}] ${message.text()}`);
  });
  await observeContentSecurityPolicy(ui, cspViolations);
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
      const control = document.querySelector<HTMLSelectElement>("#presentation-mode");
      return control && !control.disabled;
    });
  };
  const reflected = async (snapshot: ModelSnapshot) => {
    await ui.waitForFunction(
      (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
      snapshot.document.revision,
    );
    await saved();
    await frames();
  };
  const selected = () =>
    ui
      .locator("#canvas-host .workspace-node.selected")
      .evaluateAll((elements) =>
        elements.map((element) => (element.getAttribute("data-node-id") ?? "").slice(5)).sort(),
      );
  const node = (id: string) => ui.locator(`#canvas-host [data-node-id="node:${id}"]`);
  const choose = async (values: string[]) => {
    for (const [index, id] of values.entries())
      await node(id).click({ modifiers: index ? ["Shift"] : [] });
    await until(
      async () => JSON.stringify(await selected()) === JSON.stringify([...values].sort()),
      "The intended nodes were not selected.",
    );
  };
  const clearSelection = async () => {
    await ui.locator("#canvas-host").click({ position: { x: 8, y: 8 } });
    await until(async () => (await selected()).length === 0, "Canvas selection did not clear.");
  };
  const find = async () => {
    await ui.locator("#layout-view").focus();
    await ui.keyboard.press("Control+f");
    await ui.locator("#find-query").waitFor();
    assert(
      await ui.locator("#find-query").evaluate((element) => element === document.activeElement),
    );
    return ui.locator("#find-query");
  };
  const filterOptions = async () => {
    if (!(await ui.locator("#view-filter-mode").isVisible()))
      await ui.locator("#filter-options > summary").click();
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  const fit = async () => {
    await ui.locator("#zoom-fit").click();
    await ui.waitForFunction(() => {
      const canvas = document.getElementById("canvas-host")?.getBoundingClientRect();
      const nodes = [
        ...document.querySelectorAll("#canvas-host .workspace-node[data-node-id]"),
      ].map((node) => node.getBoundingClientRect());
      if (!canvas || !nodes.length) return false;
      const left = Math.min(...nodes.map((node) => node.left)),
        right = Math.max(...nodes.map((node) => node.right));
      const top = Math.min(...nodes.map((node) => node.top)),
        bottom = Math.max(...nodes.map((node) => node.bottom));
      return (
        Math.abs((left + right) / 2 - (canvas.left + canvas.right) / 2) < 3 &&
        Math.abs((top + bottom) / 2 - (canvas.top + canvas.bottom) / 2) < 3
      );
    });
    await frames();
  };
  const menu = () => ui.locator("#canvas-context-menu");
  const openLayout = async (id = "layout-hierarchy") => {
    await ui.locator("#layout-view").click();
    await menu().locator(`[data-action-id="${id}"]`).click();
    const dialog = ui.locator(".layout-dialog[open]");
    await dialog.waitFor();
    return dialog;
  };
  const preview = async (dialog: Locator) => {
    await dialog.locator('[data-layout-state="ready"]').waitFor();
    assert(await dialog.getByRole("button", { name: "Apply layout", exact: true }).isEnabled());
  };
  const applyLayout = async (dialog: Locator) => {
    await dialog.getByRole("button", { name: "Apply layout", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await saved();
  };
  const load = async (viewId = mainView) => {
    await ui.goto(`${app?.url}/?model=${modelId}&view=${viewId}`);
    await node("root").waitFor();
    await ui.locator("#layout-view").waitFor();
    await saved();
    await fit();
  };
  await load();

  if (!process.env.EDITOR_UX_LAYOUT_ONLY) {
    phase = "compact responsive editor";
    for (const viewport of [
      { width: 1440, height: 1000 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
      { width: 360, height: 780 },
    ]) {
      await ui.setViewportSize(viewport);
      await frames();
      const metrics = await ui.evaluate(() => {
        const canvas = document.getElementById("canvas-wrap")?.getBoundingClientRect();
        const tools = document.getElementById("editing-toolbar")?.getBoundingClientRect();
        const title = document.getElementById("view-title")?.getBoundingClientRect();
        if (!canvas || !tools || !title) throw new Error("Editor chrome is missing.");
        return {
          width: innerWidth,
          height: innerHeight,
          canvasTop: canvas.top,
          canvasHeight: canvas.height,
          toolbarHeight: tools.height,
          titleHeight: title.height,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
      observations[`viewport-${viewport.width}`] = metrics;
      assert(!metrics.overflow, "Long identity text must not create horizontal page scrolling.");
      assert(
        metrics.canvasTop <= (viewport.width >= 1000 ? 125 : 155),
        "Two compact rows must leave the canvas near the top.",
      );
      assert(
        metrics.toolbarHeight <= 58 && metrics.titleHeight <= 30,
        "Identity and primary actions must not wrap into extra rows.",
      );
      assert(
        metrics.canvasHeight >= viewport.height * 0.65,
        "The diagram retains most of the viewport height.",
      );
      assert(await ui.locator("#layout-view").isVisible());
      assert(await ui.locator("#view-filter").isVisible());
      assert.equal(
        await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open),
        false,
      );
      await screenshot(`editor-${viewport.width}`);
      await find();
      await ui.keyboard.press("Escape");
      if (viewport.width < 1360)
        assert.equal(
          await ui
            .locator("#find-menu")
            .evaluate((element) => (element as HTMLDetailsElement).open),
          false,
        );
      await ui.locator("#view-menu > summary").click();
      await ui.locator("#view-connection-settings").waitFor();
      await ui.keyboard.press("Escape");
      assert.equal(
        await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open),
        false,
      );
      assert(
        await ui
          .locator("#view-menu > summary")
          .evaluate((element) => element === document.activeElement),
      );
    }
    check(
      "Two-row chrome, long names, Find and the unified View menu remain usable at1440/1024/390/360px",
    );
    await ui.setViewportSize({ width: 1440, height: 1000 });
    await frames();

    phase = "View help preserves its owning menu and return focus";
    await ui.locator("#view-menu > summary").click();
    await ui.locator("#view-details-settings > summary").click();
    const viewHelp = ui.getByRole("button", { name: "About view type", exact: true });
    await viewHelp.click();
    const information = ui.locator('.information-panel[data-pinned="true"]');
    await information.waitFor();
    await ui.keyboard.press("Escape");
    assert(
      await information.isVisible(),
      "Pinned information remains open until its explicit close action.",
    );
    assert(
      await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open),
    );
    await information.getByRole("button", { name: "Close information", exact: true }).click();
    assert(await viewHelp.evaluate((element) => element === document.activeElement));
    await ui.keyboard.press("Escape");
    assert.equal(
      await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open),
      false,
    );
    check("View type help preserves its parent menu and returns focus to its visible trigger");

    phase = "find and visible filter";
    const beforeFind = await model();
    const query = await find();
    await ui.locator("#find-type").selectOption("node:");
    await query.fill("ALPHA");
    await ui.waitForFunction(
      () => document.getElementById("find-count")?.textContent === "3 matches",
    );
    await ui.keyboard.press("Enter");
    await until(
      async () => (await selected()).length === 1,
      "Enter should select a matching node.",
    );
    const firstMatch = await selected();
    await ui.locator("#find-query").focus();
    await ui.keyboard.press("Shift+Enter");
    await until(
      async () => JSON.stringify(await selected()) !== JSON.stringify(firstMatch),
      "Shift+Enter should navigate to another match.",
    );
    await ui.locator("#find-select").click();
    await until(
      async () => (await selected()).length === 3,
      "Select matches should select the three matching occurrences.",
    );
    await filterOptions();
    await ui.locator("#view-filter-mode").selectOption("visible");
    await ui.waitForFunction(
      () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 3,
    );
    await ui.keyboard.press("Escape");
    assert(
      await ui.locator("#view-filter").isVisible(),
      "Applied filtering remains discoverable when its options close.",
    );
    assert.equal(await ui.locator("#view-filter-controls").getAttribute("data-active"), "true");
    await screenshot("filtered-editor");
    await ui.locator("#clear-view-filter").click();
    await ui.waitForFunction(
      () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 6,
    );
    await ui.keyboard.press("Escape");
    assert.equal(
      (await model()).checksum,
      beforeFind.checksum,
      "Find and temporary filters must not write the model.",
    );
    await filterOptions();
    await ui.locator("#view-filter-mode").selectOption("select");
    await ui.keyboard.press("Escape");
    await find();
    await ui.locator("#find-type").selectOption("node:businessActor");
    await ui.waitForFunction(
      () => document.getElementById("find-count")?.textContent === "6 matches",
    );
    await ui.locator("#find-clear").click();
    await clearSelection();
    check(
      "Search, match navigation, type filtering and visible-filter Clear preserve their behavior",
    );

    phase = "context actions and focus";
    await choose(["a"]);
    assert(await ui.locator("#edit-selected").isVisible());
    assert(await ui.locator("#expand-selection").isVisible());
    await node("a").click({ button: "right" });
    await menu().waitFor();
    assert(
      (await menu().locator('[role="menuitem"]').count()) <= 10,
      "The contextual menu stays short.",
    );
    assert(
      (await menu().locator('[role="group"]').count()) >= 3,
      "Context actions are grouped by purpose.",
    );
    assert.match(
      (await menu().locator('[data-action-id="arrange-selection"]').textContent()) ?? "",
      /Arrange from here/,
    );
    assert.equal(await menu().locator('[data-action-id="align-left"]').count(), 0);
    await ui.keyboard.press("End");
    assert.equal(
      await ui.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.actionId),
      "open-more-actions",
    );
    await ui.keyboard.press("Home");
    assert.equal(
      await ui.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.actionId),
      "node-actions",
    );
    await screenshot("node-context-menu");
    await ui.keyboard.press("Escape");
    assert(
      await ui
        .locator("#canvas-host")
        .evaluate((element) => element.contains(document.activeElement)),
    );
    await choose(["a", "b", "c"]);
    await node("b").click({ button: "right" });
    await menu().waitFor();
    assert.deepEqual(
      await selected(),
      ["a", "b", "c"],
      "Opening a menu on the selection retains the full selection.",
    );
    await menu().locator('[data-action-id="open-align-actions"]').click();
    const actions = ui.locator("#editor-actions-dialog");
    await actions.waitFor();
    const actionSearch = actions.getByRole("searchbox", {
      name: "Search diagram actions",
      exact: true,
    });
    assert.equal(await actionSearch.inputValue(), "align");
    await actionSearch.fill("ALIGN le");
    assert.equal(await actions.locator('[data-action-id="align-left"]').count(), 1);
    assert.equal(await actions.locator('[data-action-id="delete-model"]').count(), 0);
    const beforeAlign = await model();
    await actionSearch.press("ArrowDown");
    assert.equal(
      await ui.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.actionId),
      "align-left",
    );
    await ui.keyboard.press("Enter");
    await actions.waitFor({ state: "hidden" });
    await saved();
    const aligned = await model(),
      alignX = Math.min(
        ...["a", "b", "c"].map((id) => required(view(beforeAlign).nodes[id], id).x),
      );
    for (const id of ["a", "b", "c"]) assert.equal(required(view(aligned).nodes[id], id).x, alignX);
    await ui.locator("#undo-edit").click();
    await saved();
    assert.deepEqual(view(await model()).nodes, view(beforeAlign).nodes);
    assert.deepEqual(
      view(await model()).edges,
      view(beforeAlign).edges,
      "Undo restores routes as well as positions.",
    );
    check("Short grouped menus and searchable actions retain selection, keyboard focus and Undo");

    phase = "action dialog lifecycle";
    await ui.locator("#edit-menu-trigger").click();
    await actions.waitFor();
    assert(await actionSearch.evaluate((element) => element === document.activeElement));
    const beforeKeys = await model();
    await actionSearch.fill("delete");
    await actionSearch.press("Control+a");
    await actionSearch.press("Backspace");
    await actionSearch.press("Delete");
    await actionSearch.press("ArrowRight");
    assert.equal(
      (await model()).checksum,
      beforeKeys.checksum,
      "Editing action-search text cannot edit selected model objects.",
    );
    await ui.keyboard.press("Escape");
    await actions.waitFor({ state: "hidden" });
    assert(
      await ui
        .locator("#edit-menu-trigger")
        .evaluate((element) => element === document.activeElement),
    );
    await ui.locator("#canvas-host svg.sprotty-graph").focus();
    await ui.keyboard.press("Control+k");
    await actions.waitFor();
    await actionSearch.fill("neighbors");
    assert.equal(await actions.locator('[data-action-id="select-neighbors"]').count(), 1);
    await screenshot("action-search");
    const base = await model();
    const externallyUpdated = await service.apply(modelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations: [{ kind: "updateEntity", entityId: "a", label: "Alpha platform updated" }],
    });
    await reflected(externallyUpdated);
    assert(
      await actions.isVisible(),
      "A routine model update must not dismiss an action search for the same selection.",
    );
    assert.equal(
      await actionSearch.inputValue(),
      "neighbors",
      "Live updates retain the user's action query.",
    );
    await ui.keyboard.press("Escape");
    await actions.waitFor({ state: "hidden" });
    check(
      "Action search handles typing safely, restores focus and retains its query through live updates",
    );

    phase = "action opens inline editor without losing focus";
    await choose(["a"]);
    const beforeInline = await model();
    await ui.locator("#edit-menu-trigger").click();
    await actionSearch.fill("edit label");
    await actions.locator('[data-action-id="edit-label"]').click();
    const labelInput = ui
      .locator(".inline-label-editor")
      .getByRole("textbox", { name: "Label text", exact: true });
    await labelInput.waitFor();
    await frames();
    assert(
      await labelInput.evaluate((element) => element === document.activeElement),
      "The queued modal close event must not steal focus from the new inline editor.",
    );
    await ui.keyboard.press("Control+a");
    await ui.keyboard.type("Temporary label to cancel");
    assert.equal(await labelInput.inputValue(), "Temporary label to cancel");
    await ui.keyboard.press("ArrowLeft");
    await ui.keyboard.press("Delete");
    await ui.keyboard.press("Escape");
    await labelInput.waitFor({ state: "hidden" });
    assert.equal(
      (await model()).checksum,
      beforeInline.checksum,
      "Typing and cancelling the inline label must not move or remove objects.",
    );
    check("Actions hand focus to inline label editing and cancellation preserves the model");
  }

  if (!process.env.EDITOR_UX_EARLY) {
    phase = "layout preview cancel apply and undo";
    await clearSelection();
    await fit();
    await screenshot("hierarchy-before");
    await ui.locator("#layout-view").click();
    await menu().waitFor();
    assert.deepEqual(
      await menu()
        .locator("[data-action-id]")
        .evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).dataset.actionId),
        ),
      ["layout-hierarchy", "layout-live", "layout-route", "layout-advanced"],
    );
    await menu().locator('[data-action-id="layout-hierarchy"]').click();
    let layout = ui.locator(".layout-dialog[open]");
    await layout.waitFor();
    assert.equal(
      await layout.locator('[data-layout-option="algorithm"]').inputValue(),
      "schematic",
    );
    assert.equal(await layout.locator('[data-layout-option="scope"]').inputValue(), "all");
    assert.equal(
      await layout.locator('[data-layout-option="respect-pinned-nodes"]').isChecked(),
      false,
    );
    assert.equal(
      await layout.locator('[data-layout-option="preserve-manual-routes"]').isChecked(),
      false,
    );
    for (const [option, value] of [
      ["node-to-node-distance", "24"],
      ["node-to-edge-distance", "10"],
      ["edge-to-edge-distance", "18"],
    ])
      assert.equal(await layout.locator(`[data-layout-option="${option}"]`).inputValue(), value);
    const beforeLayout = await model();
    const profile = service.getProfile(
      beforeLayout.document.profile.id,
      beforeLayout.document.profile.version,
    );
    observations.layoutQualityBefore = displayedQuality(beforeLayout, profile);
    await preview(layout);
    assert.equal((await model()).checksum, beforeLayout.checksum);
    await screenshot("hierarchy-preview");
    await ui.setViewportSize({ width: 390, height: 844 });
    await frames();
    const applyButton = layout.getByRole("button", { name: "Apply layout", exact: true });
    assert(
      await applyButton.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return (
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.top >= 0 &&
          box.bottom <= innerHeight &&
          hit !== null &&
          element.contains(hit)
        );
      }),
      "The layout Apply action remains visible and reachable on a narrow screen.",
    );
    await screenshot("hierarchy-preview-narrow");
    await ui.setViewportSize({ width: 1440, height: 1000 });
    await frames();
    await layout.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(
      (await model()).checksum,
      beforeLayout.checksum,
      "Cancel leaves geometry and semantics unchanged.",
    );
    layout = await openLayout();
    await layout.locator('[data-layout-option="node-to-node-distance"]').fill("93");
    await layout.locator('.layout-preview[data-layout-state="pending"]').waitFor();
    await layout.locator('[data-layout-preset="live"]').click();
    await frames();
    assert.equal(await layout.locator(".layout-preview").isVisible(), false);
    assert.equal(await layout.locator(".layout-preview").getAttribute("data-layout-state"), "idle");
    assert.equal(await layout.locator(".layout-preview").getAttribute("aria-busy"), "false");
    assert.equal(
      await layout.getByRole("button", { name: "Apply layout", exact: true }).isVisible(),
      false,
    );
    assert(
      await layout
        .getByRole("button", { name: "Start hierarchical live layout", exact: true })
        .isEnabled(),
    );
    assert.equal((await model()).checksum, beforeLayout.checksum);
    await layout.getByRole("button", { name: "Cancel", exact: true }).click();
    layout = await openLayout();
    await layout.locator('[data-layout-option="node-to-node-distance"]').fill("36");
    await layout.locator('[data-layout-option="node-to-edge-distance"]').fill("20");
    await layout.locator('[data-layout-option="edge-to-edge-distance"]').fill("24");
    await preview(layout);
    await applyLayout(layout);
    const arranged = await model();
    assert.equal(view(arranged).layout?.minimumNodeDistance, 36);
    assert.equal(view(arranged).layout?.minimumNodeEdgeDistance, 20);
    assert.equal(view(arranged).layout?.minimumEdgeDistance, 24);
    const quality = displayedQuality(arranged, profile);
    observations.layoutQualityAfter = quality;
    observations.centerLineCrossings = {
      before: crossings(beforeLayout),
      after: crossings(arranged),
    };
    assert.equal(
      quality.crossings,
      0,
      "The rendered routes should also eliminate the fixture crossing.",
    );
    assert.equal(
      quality.obstacleViolations,
      0,
      "The convenient layout must keep routes outside other nodes.",
    );
    assert.equal(quality.spacingViolations, 0, "Routes keep the configured edge spacing.");
    const arrangedNodes = Object.values(view(arranged).nodes);
    for (const [index, a] of arrangedNodes.entries())
      for (const b of arrangedNodes.slice(index + 1)) {
        const dx = Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width);
        const dy = Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height);
        assert(
          Math.max(dx, dy) >= 36 - 0.01,
          `Nodes ${a.id} and ${b.id} keep the configured minimum gap.`,
        );
      }
    assert.notDeepEqual(view(arranged).nodes, view(beforeLayout).nodes);
    assert.equal(
      crossings(arranged),
      0,
      "The known crossed hierarchy should be arranged without center-line crossings.",
    );
    assert.deepEqual(arranged.document.entities, beforeLayout.document.entities);
    assert.deepEqual(arranged.document.relationships, beforeLayout.document.relationships);
    assert(
      Object.values(view(arranged).edges).some((edge) => (edge.routingPoints?.length ?? 0) > 0),
      "The convenient default arranges and routes.",
    );
    await fit();
    await screenshot("tidied-hierarchy");
    await ui.locator("#undo-edit").click();
    await saved();
    assert.deepEqual(view(await model()).nodes, view(beforeLayout).nodes);
    assert.deepEqual(view(await model()).edges, view(beforeLayout).edges);
    check(
      "The convenient hierarchy uses Schematic, previews without writes, improves the layout and undoes exactly",
    );

    phase = "filtered diagram layout protects hidden objects";
    await find();
    await ui.locator("#find-type").selectOption("node:");
    await ui.locator("#find-query").fill("Alpha");
    await filterOptions();
    await ui.locator("#view-filter-mode").selectOption("visible");
    await ui.keyboard.press("Escape");
    await ui.waitForFunction(
      () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 3,
    );
    const beforeFiltered = await model();
    layout = await openLayout();
    assert.equal(await layout.locator('[data-layout-option="scope"]').inputValue(), "visible");
    assert.match(
      (await layout.locator('[data-layout-option="scope"] option[value="all"]').textContent()) ??
        "",
      /Entire view/,
    );
    await preview(layout);
    await applyLayout(layout);
    const afterFiltered = await model();
    for (const id of ["c", "d", "sink"])
      assert.deepEqual(
        view(afterFiltered).nodes[id],
        view(beforeFiltered).nodes[id],
        `Hidden ${id} remains fixed.`,
      );
    assert.deepEqual(afterFiltered.document.entities, beforeFiltered.document.entities);
    assert.deepEqual(afterFiltered.document.relationships, beforeFiltered.document.relationships);
    await ui.locator("#undo-edit").click();
    await saved();
    assert.deepEqual(view(await model()).nodes, view(beforeFiltered).nodes);
    assert.deepEqual(view(await model()).edges, view(beforeFiltered).edges);
    await ui.locator("#clear-view-filter").click();
    await fit();
    await ui.waitForFunction(
      () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 6,
    );
    await filterOptions();
    await ui.locator("#view-filter-mode").selectOption("select");
    await ui.keyboard.press("Escape");
    await clearSelection();
    check(
      "Filtered layout defaults to the shown diagram, preserves hidden nodes and undoes exactly",
    );

    phase = "selection scope roots and protection";
    const protectionBase = await model(),
      manualBends = [
        { x: 140, y: -80 },
        { x: 400, y: -80 },
      ];
    const protectedSnapshot = await service.apply(modelId, {
      expectedRevision: protectionBase.document.revision,
      expectedChecksum: protectionBase.checksum,
      operations: [
        {
          kind: "updateViewLayout",
          viewId: mainView,
          nodeHints: { b: { pinned: true } },
          edges: {
            "root-a": { routing: "polyline", routeMode: "manual", routingPoints: manualBends },
          },
        },
      ],
    });
    await reflected(protectedSnapshot);
    await choose(["a", "b", "c"]);
    await ui.locator("#arrange-selection").click();
    layout = ui.locator(".layout-dialog[open]");
    await layout.waitFor();
    assert.equal(await layout.locator('[data-layout-option="scope"]').inputValue(), "selection");
    assert.equal(
      await layout.locator('[data-layout-option="respect-pinned-nodes"]').isChecked(),
      false,
    );
    assert.equal(
      await layout.locator('[data-layout-option="preserve-manual-routes"]').isChecked(),
      false,
    );
    await layout.locator('[data-layout-option="respect-pinned-nodes"]').check();
    await layout.locator('[data-layout-option="preserve-manual-routes"]').check();
    await preview(layout);
    await applyLayout(layout);
    const protectedResult = await model();
    for (const id of ["root", "a", "b", "d", "sink"])
      assert.deepEqual(
        view(protectedResult).nodes[id],
        view(protectedSnapshot).nodes[id],
        `Protected or unselected ${id} must not move.`,
      );
    assert.deepEqual(
      required(view(protectedResult).edges["root-a"], "Manual edge").routingPoints,
      manualBends,
    );
    await choose(["a"]);
    await ui.locator("#arrange-selection").click();
    layout = ui.locator(".layout-dialog[open]");
    await layout.waitFor();
    assert.equal(await layout.locator('[data-layout-option="scope"]').inputValue(), "all");
    assert.equal(
      await layout.locator('[data-layout-option="hierarchy-roots"]').inputValue(),
      "selection",
    );
    await layout.getByRole("button", { name: "Cancel", exact: true }).click();
    check(
      "Selection layouts expose their scope and roots while protecting pins, manual bends and unselected nodes",
    );

    phase = "live layout controls and unobscured fit";
    await load("wide");
    layout = await openLayout("layout-live");
    await layout.locator('[data-layout-option="direction"]').selectOption("right");
    await layout
      .getByRole("button", { name: "Start hierarchical live layout", exact: true })
      .click();
    const live = ui.getByRole("region", { name: "Live layout", exact: true });
    await live.waitFor();
    await ui.waitForFunction(
      () => Number(document.getElementById("dynamic-layout-panel")?.dataset.ticks) >= 20,
    );
    await live.getByRole("button", { name: "Pause layout", exact: true }).click();
    await live.getByRole("button", { name: "Resume layout", exact: true }).waitFor();
    await ui.waitForFunction(
      () => document.getElementById("dynamic-layout-panel")?.dataset.flushing !== "true",
    );
    await saved();
    const collapse = live.getByRole("button", {
      name: "Collapse live layout controls",
      exact: true,
    });
    await collapse.focus();
    await ui.keyboard.press("Enter");
    assert.equal(
      await live
        .getByRole("button", { name: "Expand live layout controls", exact: true })
        .getAttribute("aria-expanded"),
      "false",
    );
    await live.getByRole("button", { name: "Fit diagram", exact: true }).click();
    await frames();
    const fitGeometry = () =>
      ui.locator("#canvas-host .workspace-node[data-node-id]").evaluateAll((elements) => {
        const panel = document.getElementById("dynamic-layout-panel")?.getBoundingClientRect(),
          canvas = document.getElementById("canvas-wrap")?.getBoundingClientRect();
        if (!panel || !canvas) throw new Error("The live layout and canvas must be visible.");
        return elements.map((element) => {
          const box = element.getBoundingClientRect();
          return {
            id: element.getAttribute("data-node-id"),
            inCanvas:
              box.left >= canvas.left - 1 &&
              box.right <= canvas.right + 1 &&
              box.top >= canvas.top - 1 &&
              box.bottom <= canvas.bottom + 1,
            covered:
              box.left < panel.right &&
              box.right > panel.left &&
              box.top < panel.bottom &&
              box.bottom > panel.top,
          };
        });
      });
    await until(
      async () => (await fitGeometry()).every((item) => item.inCanvas && !item.covered),
      "Fit must finish with every node inside the unobscured canvas.",
    );
    const unobscured = await fitGeometry();
    assert(
      unobscured.every((item) => item.inCanvas && !item.covered),
      `Fit must use unobscured canvas: ${JSON.stringify(unobscured)}`,
    );
    observations.unobscuredFit = unobscured;
    await screenshot("live-collapsed-fit");
    await live.getByRole("button", { name: "Expand live layout controls", exact: true }).focus();
    await ui.keyboard.press("Space");
    assert.equal(
      await live
        .getByRole("button", { name: "Collapse live layout controls", exact: true })
        .getAttribute("aria-expanded"),
      "true",
    );
    await ui.setViewportSize({ width: 390, height: 844 });
    await frames();
    const stop = live.getByRole("button", { name: "Stop and keep layout", exact: true });
    assert(
      await stop.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return box.y >= 0 && box.bottom <= innerHeight && hit !== null && element.contains(hit);
      }),
      "Stop remains visible and reachable on narrow screens.",
    );
    await live.getByRole("button", { name: "Collapse live layout controls", exact: true }).focus();
    await ui.keyboard.press("Enter");
    await screenshot("live-narrow-collapsed");
    await stop.click();
    await live.waitFor({ state: "hidden" });
    await saved();
    check(
      "Live controls collapse by keyboard, Fit avoids the panel and Stop remains reachable on mobile",
    );
  }

  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await Promise.all(
    ["failure.json", "failure.png", "failure-model.json"].map((name) =>
      rm(path.join(artifacts, name), { force: true }),
    ),
  );
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, checks, observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(`${JSON.stringify({ ok: true, artifacts, checks }, null, 2)}\n`);
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  if (app)
    await app.service
      .getModel(modelId)
      .then((snapshot) =>
        writeFile(path.join(artifacts, "failure-model.json"), JSON.stringify(snapshot, null, 2)),
      )
      .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: error instanceof Error ? error.stack : String(error),
        checks,
        observations,
        errors,
        cspViolations,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
