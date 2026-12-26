/** Browser contract for the combined routing strategy, placement and protected route-only edits. Build first. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot, NodeOccurrence, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const repository = path.resolve(import.meta.dir, "..");
const directory = await mkdtemp(path.join(tmpdir(), "balanced-routing-ui-"));
const artifacts =
  process.env.BALANCED_ROUTING_UI_ARTIFACTS ?? path.join(repository, ".tmp/balanced-routing-ui");
await mkdir(artifacts, { recursive: true });
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
const errors: string[] = [];

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const created = await app.service.createModel({
    id: "balanced-routing-ui",
    name: "Balanced route preview",
    profileId: "mindmap",
  });
  const operations: Operation[] = [
    { kind: "createView", viewId: "other", name: "Other view" },
    { kind: "createView", viewId: "arrange", name: "Arrange and route" },
  ];
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 480, 0],
    ["c", 0, 300],
    ["d", 480, 300],
  ] as const) {
    operations.push({
      kind: "createEntity",
      entity: { id, type: "topic", label: id.toUpperCase(), properties: {} },
    });
    for (const viewId of ["main", "other", "arrange"])
      operations.push({
        kind: "addNodeOccurrence",
        viewId,
        occurrence: { id, entityId: id, x, y, width: 140, height: 80 },
      });
  }
  for (const [id, sourceId, targetId] of [
    ["automatic", "a", "b"],
    ["manual", "c", "d"],
  ] as const) {
    operations.push({
      kind: "createRelationship",
      relationship: { id, type: "parent", sourceId, targetId, label: id, properties: {} },
    });
    for (const viewId of ["main", "other", "arrange"])
      operations.push({
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          ...(id === "automatic"
            ? {
                routing: "orthogonal-rounded",
                routeMode: "auto",
                routingPoints: [
                  { x: 170, y: 40 },
                  { x: 170, y: -240 },
                  { x: 450, y: -240 },
                  { x: 450, y: 40 },
                ],
              }
            : { routing: "polyline", routeMode: "manual", routingPoints: [] }),
        },
      });
  }
  operations.push({
    kind: "updateViewLayout",
    viewId: "main",
    settings: { connectionRouting: "smooth", edgeOverlap: "all", caption: "label" },
  });
  operations.push({
    kind: "updateViewLayout",
    viewId: "arrange",
    settings: { connectionRouting: "smooth", edgeOverlap: "by-type", caption: "label" },
  });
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const state = window as typeof window & { layoutRequests?: Record<string, unknown>[] };
    state.layoutRequests = [];
    const postMessage = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      message: unknown,
      options?: Transferable[] | StructuredSerializeOptions,
    ) {
      if (
        message &&
        typeof message === "object" &&
        "options" in message &&
        "document" in message &&
        "viewId" in message &&
        message.options &&
        typeof message.options === "object"
      ) {
        state.layoutRequests?.push(structuredClone(message.options) as Record<string, unknown>);
      }
      postMessage.call(this, message, Array.isArray(options) ? { transfer: options } : options);
    };
  });
  const latestLayoutOptions = () =>
    page.evaluate(() =>
      (window as typeof window & { layoutRequests?: Record<string, unknown>[] }).layoutRequests?.at(
        -1,
      ),
    );
  const url = app.url;
  const read = async (): Promise<ModelSnapshot> =>
    (await page.request.get(`${url}/api/models/balanced-routing-ui`)).json();
  await page.goto(`${url}/?model=balanced-routing-ui&view=main`);
  await page.locator('[data-node-id="node:a"]').waitFor();
  const modal = page.locator(".layout-dialog[open]");
  const open = async (preset: "route" | "hierarchy" = "route") => {
    await page.locator("#layout-view").click();
    await page.locator(`#canvas-context-menu [data-action-id="layout-${preset}"]`).click();
    await modal.waitFor();
  };
  await open();
  const strategy = modal.getByLabel("Routing strategy", { exact: true });
  const shape = modal.getByLabel("Default edge shape", { exact: true });
  const preserve = modal.getByLabel("Preserve manual routes", { exact: true });
  const groups = modal.getByLabel("Preserve groups and swimlanes", { exact: true });
  assert.equal(await strategy.count(), 1);
  assert.equal(await modal.getByLabel("Crossing policy", { exact: true }).count(), 0);
  assert.equal(await modal.getByLabel("Edge overlap near nodes", { exact: true }).count(), 0);
  assert.equal(await strategy.inputValue(), "share-all");
  assert.equal(await shape.inputValue(), "smooth");
  assert.equal(await groups.isChecked(), false);
  assert.equal(
    await groups.isDisabled(),
    true,
    "Connections already keeps all group frames fixed.",
  );
  await strategy.selectOption("balanced");
  assert.equal(await shape.inputValue(), "perpendicular");
  assert.equal(await shape.isDisabled(), true);
  assert.equal(await preserve.isChecked(), true);
  await preserve.uncheck();
  assert.equal(await preserve.isChecked(), false);
  await modal.getByRole("button", { name: "Tidy hierarchy", exact: true }).click();
  assert.equal(await groups.isDisabled(), false);
  await groups.check();
  assert.equal(await strategy.isVisible(), true);
  assert.equal(await strategy.inputValue(), "balanced");
  assert.equal(await shape.isDisabled(), true);
  assert.equal(
    await preserve.isChecked(),
    false,
    "Preset changes retain an explicit protection choice.",
  );
  await modal.getByRole("button", { name: "Flow", exact: true }).click();
  assert.equal(await groups.isChecked(), true, "Preset changes retain group preservation.");
  assert.equal(await strategy.inputValue(), "balanced");
  assert.equal(await preserve.isChecked(), false);
  await strategy.selectOption("share-by-type");
  assert.equal(await shape.inputValue(), "smooth", "Leaving balanced restores the prior shape.");
  assert.equal(await shape.isDisabled(), false);
  await shape.selectOption("direct");
  await strategy.selectOption("balanced");
  assert.equal(
    await preserve.isChecked(),
    false,
    "Re-entering balanced honors explicit protection changes.",
  );
  await strategy.selectOption("separate");
  assert.equal(await shape.inputValue(), "direct");
  await strategy.selectOption("balanced");
  await modal.getByRole("button", { name: "Connections", exact: true }).click();
  assert.equal(await groups.isChecked(), true);
  assert.equal(await groups.isDisabled(), true);
  assert.equal(await strategy.inputValue(), "balanced");
  assert.equal(await shape.inputValue(), "perpendicular");
  await preserve.check();
  const ready = () =>
    page.waitForFunction(() => {
      const dialog = document.querySelector(".layout-dialog[open]");
      return (
        dialog?.querySelector(".layout-preview")?.getAttribute("data-layout-state") === "ready" &&
        !!dialog.querySelector('[data-testid="balanced-routing-quality"] table')
      );
    });
  await ready();
  const routeOptions = await latestLayoutOptions();
  assert.equal(routeOptions?.operation, "route-only");
  assert.equal(
    Object.hasOwn(routeOptions ?? {}, "preserveGroups"),
    false,
    "Route-only requests omit the disabled group option.",
  );
  assert.equal(
    await strategy.evaluate((control) => {
      control.dispatchEvent(new Event("input", { bubbles: true }));
      return control.closest("dialog")?.querySelector<HTMLButtonElement>('button[type="submit"]')
        ?.disabled;
    }),
    true,
    "A balanced recalculation disables Apply until its current preview completes.",
  );
  await ready();
  assert.equal(await modal.locator(".layout-error").count(), 0);
  assert.equal((await read()).checksum, before.checksum, "Preview is read-only.");
  assert(
    (await modal.locator('[data-testid="balanced-routing-quality"]').textContent())?.includes(
      "Clean point crossings",
    ),
  );
  await modal.getByRole("button", { name: "Route connections", exact: true }).click();
  await modal.waitFor({ state: "hidden" });
  const deadline = Date.now() + 20_000;
  let after = await read();
  while (after.document.revision === before.document.revision && Date.now() < deadline) {
    await Bun.sleep(50);
    after = await read();
  }
  assert(after.document.revision > before.document.revision, "Apply persists the proposal.");
  assert.deepEqual(after.document.views.main?.nodes, before.document.views.main?.nodes);
  assert.deepEqual(after.document.views.main?.layout, before.document.views.main?.layout);
  assert.deepEqual(
    after.document.views.main?.edges.manual,
    before.document.views.main?.edges.manual,
  );
  assert.deepEqual(after.document.views.other, before.document.views.other);
  assert.deepEqual(after.document.views.arrange, before.document.views.arrange);
  assert.deepEqual(after.document.relationships, before.document.relationships);
  assert.notDeepEqual(
    after.document.views.main?.edges.automatic,
    before.document.views.main?.edges.automatic,
  );
  await open();
  assert.equal(await strategy.inputValue(), "share-all", "Balanced remains request-only.");
  assert.equal(await shape.inputValue(), "smooth");
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  const residualBase = await read();
  const residual = await app.service.apply(created.document.id, {
    expectedRevision: residualBase.document.revision,
    expectedChecksum: residualBase.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: {
          id: "manual-blocker",
          type: "topic",
          label: "Retained collision",
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id: "manual-blocker",
          entityId: "manual-blocker",
          x: 260,
          y: 300,
          width: 100,
          height: 80,
        },
      },
    ],
  });
  await page.reload();
  await page.locator('[data-node-id="node:manual-blocker"]').waitFor();
  await open();
  await strategy.selectOption("balanced");
  await page.waitForFunction(() => {
    const dialog = document.querySelector(".layout-dialog[open]");
    return (
      dialog?.querySelector(".layout-preview")?.getAttribute("data-layout-state") === "partial" &&
      !!dialog.querySelector(".balanced-routing-residual")
    );
  });
  assert.equal(
    await modal.locator(".balanced-routing-unresolved").count(),
    0,
    "An invalid protected route is a retained geometry issue, not a failed eligible-edge search.",
  );
  assert(
    (await modal.locator(".layout-status").textContent())?.includes(
      "Retained geometry still needs attention",
    ),
  );
  assert.equal((await read()).checksum, residual.checksum);
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  const blockedBase = await read();
  const blocked = await app.service.apply(created.document.id, {
    expectedRevision: blockedBase.document.revision,
    expectedChecksum: blockedBase.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: { id: "blocker", type: "topic", label: "Blocked endpoint", properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "blocker", entityId: "blocker", x: -40, y: -40, width: 220, height: 160 },
      },
    ],
  });
  await page.reload();
  await page.locator('[data-node-id="node:blocker"]').waitFor();
  await open();
  await strategy.selectOption("balanced");
  await page.waitForFunction(() => {
    const dialog = document.querySelector(".layout-dialog[open]");
    return (
      dialog?.querySelector(".layout-preview")?.getAttribute("data-layout-state") === "partial" &&
      dialog.querySelector(".balanced-routing-unresolved")?.textContent?.includes("automatic")
    );
  });
  assert.equal(
    await modal.getByRole("button", { name: "Apply valid routes", exact: true }).isDisabled(),
    true,
    "An empty partial proposal cannot be applied.",
  );
  assert.equal((await read()).checksum, blocked.checksum, "Unresolved preview is read-only.");
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.goto(`${url}/?model=balanced-routing-ui&view=arrange`);
  await page.locator('[data-node-id="node:a"]').waitFor();
  const beforeArrange = await read();
  await open("hierarchy");
  assert.equal(
    await groups.isChecked(),
    false,
    "Group preservation is not persisted as a view preference.",
  );
  await groups.check();
  assert.equal(await strategy.inputValue(), "share-by-type");
  await strategy.selectOption("balanced");
  assert.equal(await preserve.isChecked(), true);
  const completedPreview = async () => {
    await page.waitForFunction(() => {
      const state = document
        .querySelector(".layout-dialog[open] .layout-preview")
        ?.getAttribute("data-layout-state");
      return state === "ready" || state === "partial" || state === "error";
    });
    assert.equal(
      await modal.locator(".layout-error").count(),
      0,
      (await modal.locator(".layout-status").textContent()) ?? "Preview failed.",
    );
    assert.equal(await modal.locator('[data-testid="balanced-routing-quality"] table').count(), 1);
  };
  await completedPreview();
  assert.equal(
    (await latestLayoutOptions())?.preserveGroups,
    true,
    "Tidy preview receives group preservation.",
  );
  assert.equal(
    await modal.getByRole("columnheader", { name: "After placement", exact: true }).count(),
    1,
  );
  assert.equal(
    await modal.getByRole("columnheader", { name: "After routing", exact: true }).count(),
    1,
  );
  assert.match((await modal.locator(".layout-status").textContent()) ?? "", /nodes? to move/);
  assert.equal(
    (await read()).checksum,
    beforeArrange.checksum,
    "Tidy hierarchy balanced preview is read-only.",
  );
  await modal.evaluate((dialog) => {
    dialog.scrollTop = 0;
  });
  await page.screenshot({ path: path.join(artifacts, "routing-strategy-desktop.png") });
  await page.setViewportSize({ width: 390, height: 1000 });
  await strategy.scrollIntoViewIfNeeded();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    "The narrow dialog has no horizontal page overflow.",
  );
  const strategyBounds = await strategy.boundingBox();
  assert(strategyBounds && strategyBounds.x >= 0 && strategyBounds.x + strategyBounds.width <= 390);
  await page.screenshot({ path: path.join(artifacts, "routing-strategy-narrow.png") });
  await groups.scrollIntoViewIfNeeded();
  const groupBounds = await groups.locator("..").boundingBox();
  assert(groupBounds && groupBounds.x >= 0 && groupBounds.x + groupBounds.width <= 390);
  await page.screenshot({ path: path.join(artifacts, "preserve-groups-narrow.png") });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await modal.locator(".layout-advanced > summary").click();
  await modal.getByLabel("Algorithm", { exact: true }).selectOption("grid");
  assert.equal(await groups.isChecked(), true, "Advanced algorithms retain group preservation.");
  assert.equal(
    await strategy.inputValue(),
    "balanced",
    "Advanced algorithms retain the selected strategy.",
  );
  assert.equal(await shape.inputValue(), "perpendicular");
  assert.equal(await shape.isDisabled(), true);
  assert.equal(await modal.getByLabel("Reset edge routes", { exact: true }).isVisible(), false);
  await completedPreview();
  assert.equal(
    (await latestLayoutOptions())?.preserveGroups,
    true,
    "Advanced preview receives group preservation.",
  );
  assert.equal(
    await strategy.evaluate((control) => {
      control.dispatchEvent(new Event("input", { bubbles: true }));
      return control.closest("dialog")?.querySelector<HTMLButtonElement>('button[type="submit"]')
        ?.disabled;
    }),
    true,
    "Balanced placement also requires a completed current preview.",
  );
  await completedPreview();
  assert.equal(
    (await read()).checksum,
    beforeArrange.checksum,
    "Grid balanced preview is read-only.",
  );
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: "hidden" });
  const arrangeDeadline = Date.now() + 20_000;
  let afterArrange = await read();
  while (
    afterArrange.document.revision === beforeArrange.document.revision &&
    Date.now() < arrangeDeadline
  ) {
    await Bun.sleep(50);
    afterArrange = await read();
  }
  assert(
    afterArrange.document.revision > beforeArrange.document.revision,
    "Balanced Auto layout persists placement and routes.",
  );
  const oldView = beforeArrange.document.views.arrange,
    newView = afterArrange.document.views.arrange;
  assert(oldView && newView);
  assert.notDeepEqual(
    newView.nodes,
    oldView.nodes,
    "The selected placement algorithm still moves eligible nodes.",
  );
  for (const [id, node] of Object.entries(newView.nodes)) {
    assert.equal(node.width, oldView.nodes[id]?.width);
    assert.equal(node.height, oldView.nodes[id]?.height);
  }
  assert.deepEqual(newView.edges.manual, oldView.edges.manual);
  assert.deepEqual(newView.nodes.c, oldView.nodes.c);
  assert.deepEqual(newView.nodes.d, oldView.nodes.d);
  assert.deepEqual(newView.nodeHints, oldView.nodeHints);
  assert.equal(newView.layout?.connectionRouting, "perpendicular");
  assert.equal(newView.layout?.edgeOverlap, "none");
  assert.equal(Object.hasOwn(newView.layout ?? {}, "routingStrategy"), false);
  assert.deepEqual(afterArrange.document.entities, beforeArrange.document.entities);
  assert.deepEqual(afterArrange.document.relationships, beforeArrange.document.relationships);
  assert.deepEqual(afterArrange.document.views.main, beforeArrange.document.views.main);
  assert.deepEqual(afterArrange.document.views.other, beforeArrange.document.views.other);
  await open("hierarchy");
  assert.equal(
    await strategy.inputValue(),
    "separate",
    "Only ordinary view preferences persist after balanced Auto layout.",
  );
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();

  const grouped = await app.service.createModel({
    id: "process-group-ui",
    name: "Process group preservation",
    profileId: "archimate4",
  });
  const groupOperations: Operation[] = [];
  for (const [id, label, x, y, width, height] of [
    ["first", "Prepare", 70, 135, 110, 65],
    ["second", "Review", 250, 210, 110, 65],
    ["owner", "Owner process", 20, 20, 410, 320],
    ["external", "External process", 570, 135, 110, 65],
  ] as const) {
    groupOperations.push(
      { kind: "createEntity", entity: { id, type: "process", label, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width, height },
      },
    );
  }
  for (const [id, type, sourceId, targetId] of [
    ["owns-first", "composition", "owner", "first"],
    ["owns-second", "aggregation", "owner", "second"],
    ["between", "flow", "first", "second"],
    ["outside", "flow", "owner", "external"],
  ] as const) {
    groupOperations.push(
      {
        kind: "createRelationship",
        relationship: { id, type, sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          ...(id === "owns-first"
            ? {
                routing: "polyline" as const,
                routeMode: "manual" as const,
                routingPoints: [{ x: 215, y: 120 }],
              }
            : { routeMode: "auto" as const }),
        },
      },
    );
  }
  const groupBefore = await app.service.apply(grouped.document.id, {
    expectedRevision: grouped.document.revision,
    expectedChecksum: grouped.checksum,
    operations: groupOperations,
  });
  await page.goto(`${url}/?model=process-group-ui&view=main`);
  const owner = page.locator('#canvas-host [data-node-id="node:owner"][data-group-frame="true"]');
  await owner.waitFor();
  await page.locator("#zoom-fit").click();
  const divider = owner.locator('[data-node-part="group-header-divider"]');
  assert.equal(await divider.count(), 1);
  const headerBottom = Number(await divider.getAttribute("y1"));
  assert(headerBottom > 0 && headerBottom < 100, "The owner's title occupies an upper band.");
  assert(
    await page.evaluate(() => {
      const frame = document.querySelector('#canvas-host [data-node-id="node:owner"]');
      const edge = document.querySelector(
        '#canvas-host [data-edge-id="edge:between"] path.link-route',
      );
      const cards = ["first", "second"].map((id) =>
        document.querySelector(`#canvas-host [data-node-id="node:${id}"]`),
      );
      return (
        !!frame &&
        !!edge &&
        !!(frame.compareDocumentPosition(edge) & Node.DOCUMENT_POSITION_FOLLOWING) &&
        cards.every(
          (card) =>
            !!card && !!(edge.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING),
        )
      );
    }),
    "A late-created owner frame renders behind internal edges and member cards.",
  );
  assert(
    await page
      .locator('#canvas-host [data-edge-id="edge:between"] path.link-hit')
      .evaluate((element) => (element as SVGPathElement).getTotalLength() > 0),
  );
  const ownershipPath = page.locator(
    '#canvas-host [data-edge-id="edge:owns-first"] path.link-route',
  );
  assert.equal(await ownershipPath.count(), 0);
  assert.equal(await page.locator('#canvas-host [data-edge-id="edge:owns-second"]').count(), 0);
  const drag = await page
    .locator('#canvas-host [data-node-id="node:first"]')
    .evaluate((element) => {
      const transform = (element as SVGGraphicsElement).getScreenCTM();
      if (!transform) throw new Error("The group member has no rendered screen transform.");
      return {
        start: new DOMPoint(30, 43).matrixTransform(transform).toJSON(),
        end: new DOMPoint(30, 298).matrixTransform(transform).toJSON(),
      };
    });
  const movingOwnershipPath = page.locator(
    '.gesture-layer [data-gesture-edge-id="edge:owns-first"] .link-route',
  );
  await page.mouse.move(drag.start.x, drag.start.y);
  await page.mouse.down();
  await page.mouse.move(drag.start.x + 12, drag.start.y + 12);
  await page.mouse.move(drag.end.x, drag.end.y, { steps: 8 });
  await movingOwnershipPath.waitFor({ state: "visible" });
  assert.match((await movingOwnershipPath.getAttribute("d")) ?? "", /L 215,120/);
  await page.mouse.move(drag.start.x, drag.start.y, { steps: 8 });
  await movingOwnershipPath.waitFor({ state: "detached" });
  await page.mouse.up();
  assert.equal((await app.service.getModel(grouped.document.id)).checksum, groupBefore.checksum);
  await page.screenshot({ path: path.join(artifacts, "process-group-before.png") });
  await open("hierarchy");
  await groups.check();
  await modal.locator(".layout-advanced > summary").click();
  await modal.getByLabel("Algorithm", { exact: true }).selectOption("grid");
  const groupPreviewReady = async () => {
    await page.waitForFunction(() => {
      const state = document
        .querySelector(".layout-dialog[open] .layout-preview")
        ?.getAttribute("data-layout-state");
      return state === "ready" || state === "error";
    });
    assert.equal(
      await modal.locator(".layout-error").count(),
      0,
      (await modal.locator(".layout-status").textContent()) ?? "Group preview failed.",
    );
    const captions = await modal
      .locator(".layout-preview svg.view-preview-diagram")
      .evaluate((element) => {
        const bounds = (element as SVGSVGElement).viewBox.baseVal;
        return [...element.querySelectorAll<SVGGraphicsElement>("[data-preview-edge-label]")].map(
          (label) => {
            const box = label.getBBox();
            return {
              text: label.textContent,
              inside:
                box.x >= bounds.x &&
                box.y >= bounds.y &&
                box.x + box.width <= bounds.x + bounds.width &&
                box.y + box.height <= bounds.y + bounds.height,
            };
          },
        );
      });
    assert.deepEqual(captions.map((caption) => caption.text).sort(), ["Flow", "Flow"]);
    assert(
      captions.every((caption) => caption.inside),
      "Default and placed captions fit inside the preview viewBox.",
    );
  };
  await groupPreviewReady();
  const groupWarnings = modal.locator(".layout-warnings");
  assert.equal(
    await groupWarnings.isVisible(),
    false,
    "A stored implicit ownership route cannot cause a visible Smooth routing conflict.",
  );
  assert.equal(await modal.locator('button[type="submit"]').isEnabled(), true);
  await page.screenshot({ path: path.join(artifacts, "process-group-smooth.png") });
  await shape.selectOption("perpendicular");
  await groupPreviewReady();
  assert.equal(
    await modal.locator('button[type="submit"]').isDisabled(),
    false,
    `Perpendicular group arrangement did not propose changes: ${await groupWarnings.textContent()}`,
  );
  assert.equal(await modal.locator('.layout-preview [data-group-frame="true"]').count(), 1);
  assert.match(
    (await modal.locator(".layout-intent").first().textContent()) ?? "",
    /Frames and membership stay fixed/,
  );
  assert.match(
    (await modal.locator(".layout-status").textContent()) ?? "",
    /1 node to move · 2 routes to update/,
  );
  assert.equal((await latestLayoutOptions())?.preserveGroups, true);
  assert.equal(
    (await app.service.getModel(grouped.document.id)).checksum,
    groupBefore.checksum,
    "The group arrangement preview is read-only.",
  );
  await page.screenshot({ path: path.join(artifacts, "process-group-preview.png") });
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: "hidden" });
  let groupAfter = await app.service.getModel(grouped.document.id);
  const groupDeadline = Date.now() + 20_000;
  while (
    groupAfter.document.revision === groupBefore.document.revision &&
    Date.now() < groupDeadline
  ) {
    await Bun.sleep(50);
    groupAfter = await app.service.getModel(grouped.document.id);
  }
  assert(
    groupAfter.document.revision > groupBefore.document.revision,
    "The group arrangement was applied.",
  );
  const originalGroup = groupBefore.document.views.main,
    updatedGroup = groupAfter.document.views.main;
  assert(originalGroup && updatedGroup && originalGroup.nodes.owner);
  const frame = originalGroup.nodes.owner;
  assert.deepEqual(updatedGroup.nodes.owner, frame, "Group position and dimensions remain exact.");
  assert(
    ["first", "second"].some(
      (id) =>
        updatedGroup.nodes[id]?.x !== originalGroup.nodes[id]?.x ||
        updatedGroup.nodes[id]?.y !== originalGroup.nodes[id]?.y,
    ),
    "The chosen algorithm rearranges members inside the frame.",
  );
  for (const id of ["first", "second"]) {
    const child: NodeOccurrence | undefined = updatedGroup.nodes[id];
    assert(child);
    assert(child.x >= frame.x && child.x + child.width <= frame.x + frame.width);
    assert(child.y >= frame.y + headerBottom && child.y + child.height <= frame.y + frame.height);
    assert.equal(child.width, originalGroup.nodes[id]?.width);
    assert.equal(child.height, originalGroup.nodes[id]?.height);
  }
  assert.deepEqual(updatedGroup.nodeHints, originalGroup.nodeHints);
  assert.deepEqual(updatedGroup.edges["owns-first"], originalGroup.edges["owns-first"]);
  assert.deepEqual(updatedGroup.edges["owns-second"], originalGroup.edges["owns-second"]);
  assert.deepEqual(groupAfter.document.entities, groupBefore.document.entities);
  assert.deepEqual(groupAfter.document.relationships, groupBefore.document.relationships);
  assert.equal(Object.hasOwn(updatedGroup.layout ?? {}, "preserveGroups"), false);
  await page.waitForFunction(
    (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
    groupAfter.document.revision,
  );
  await page.locator('#save-state[data-saving="false"]').waitFor({ state: "attached" });
  await page.locator("#zoom-fit").click();
  await page.screenshot({ path: path.join(artifacts, "process-group-after.png") });
  assert.deepEqual(errors, []);
  process.stdout.write(
    "PASS balanced routing UI: one strategy dropdown, preset and style transitions, protection, current-preview gates, route-only persistence, retained issues, unresolved reporting, Tidy hierarchy and Grid balanced placement, group protection payloads and retained boundaries with actual internal movement, independent views and desktop/narrow screenshots\n",
  );
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
