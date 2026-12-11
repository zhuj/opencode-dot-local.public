/** Build first, then run with CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-view-presentation-ui.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { Operation, PresentationMode } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { portKey } from "#diagram/glsp/wire.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { fieldsObject } from "../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.VIEW_PRESENTATION_UI_ARTIFACTS ??
  path.join(repository, ".tmp/view-presentation-ui-smoke");
await mkdir(artifacts, { recursive: true });
const native = await workflowFixture();
const modelId = "view-presentation-ui";
const peerModelId = "view-presentation-peer";
const errors: string[] = [],
  refreshRequests: string[] = [],
  postRequests: string[] = [],
  allowedRefreshRequests: string[] = [];
const observations: Record<string, unknown> = {};
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";

try {
  await native.framework.create(
    "project",
    fieldsObject("project", {
      id: "presentation-project",
      name: "presentation-project",
      title: "Presentation project",
    }),
  );
  const portfolio = await native.framework.create(
    "safe_portfolio",
    fieldsObject("safe_portfolio", {
      id: "presentation-portfolio",
      name: "presentation-portfolio",
      title: "Native SAFe portfolio",
      relations: { projects: ["presentation-project"] },
    }),
  );
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: native.framework.config,
    facade: native.framework,
  });
  const server = await startServer({
    ...host,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  app = server;
  const service = server.service,
    backend = service.repository;
  assert(backend instanceof DotLocalRepository);
  const created = await service.createModel({
    id: modelId,
    name: "View presentation",
    profileId: "universal",
  });
  const profile = service.getModelProfile(created.document);
  const type = (system: string, local: string) => {
    const found = profile.nodeTypes.find(
      (item) => (item.systemId ?? profile.id) === system && (item.localTypeId ?? item.id) === local,
    );
    assert(found, `Missing fixture type ${system}:${local}`);
    return found.id;
  };
  const relationType = profile.edgeTypes.find(
    (item) => item.systemId === "universal" && item.localTypeId === "relates",
  );
  const estimateType = profile.viewTypes?.find(
    (item) => item.systemId === "estimation" && item.localTypeId === "tree",
  );
  const planningType = profile.viewTypes?.find(
    (item) => item.systemId === "planning" && item.localTypeId === "gantt",
  );
  const planningContains = profile.edgeTypes.find(
    (item) => item.systemId === "planning" && item.localTypeId === "contains",
  );
  const safe = Object.values(created.document.entities).find(
    (entity) =>
      entity.properties.sourceType === "safe_portfolio" &&
      entity.properties.sourceId === portfolio.object.id,
  );
  assert(relationType);
  assert(estimateType);
  assert(planningType);
  assert(planningContains);
  assert(safe);
  const apply = async (operations: Operation[], targetModelId = modelId) => {
    const base = await service.getModel(targetModelId);
    return service.apply(targetModelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  const node = (id: string, entityId: string, x: number, y: number): Operation => ({
    kind: "addNodeOccurrence",
    viewId: "main",
    includeRelations: false,
    occurrence: { id, entityId, x, y, width: 220, height: 100 },
  });
  const referenceOperations = [
    ["dynamic", "Dynamic target", "dynamic-ref", 80],
    ["paused", "Paused target", "paused-ref", 340],
    ["a-detail", "Manual detail", "manual-ref", 600],
  ].flatMap(([viewId, name, occurrenceId, x]): Operation[] => {
    assert(
      typeof viewId === "string" &&
        typeof name === "string" &&
        typeof occurrenceId === "string" &&
        typeof x === "number",
    );
    const id = viewReferenceId(modelId, viewId);
    return [
      {
        kind: "createEntity",
        entity: {
          id,
          type: type("universal", "view"),
          label: name,
          properties: { modelId, viewId },
        },
      },
      node(occurrenceId, id, x, 470),
    ];
  });
  let seeded = await apply([
    {
      kind: "createEntity",
      entity: {
        id: "slot-source",
        type: type("universal", "concept"),
        label: "Slot source",
        properties: {},
        ports: [
          {
            id: "out",
            label: "Output",
            direction: "out",
            side: "right",
            edgeTypes: [relationType.id],
          },
        ],
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "slot-target",
        type: type("universal", "concept"),
        label: "Slot target",
        properties: {},
        ports: [
          { id: "in", label: "Input", direction: "in", side: "left", edgeTypes: [relationType.id] },
        ],
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "architecture-source",
        type: type("archimate4", "businessActor"),
        label: "ArchiMate actor",
        properties: {},
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "estimate-root",
        type: type("estimation", "root"),
        label: "Estimate root",
        properties: {},
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "bound-link",
        type: relationType.id,
        sourceId: "slot-source",
        targetId: "slot-target",
        sourcePortId: "out",
        targetPortId: "in",
        properties: {},
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "planning-scope",
        type: type("planning", "scope"),
        label: "Planning scope",
        properties: { horizonStart: "2026-11-01", horizonFinish: "2026-12-31" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "planning-milestone",
        type: type("planning", "milestone"),
        label: "Release milestone",
        properties: { date: "2026-11-30", state: "pending" },
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "planning-contains",
        type: planningContains.id,
        sourceId: "planning-scope",
        targetId: "planning-milestone",
        properties: { order: 0 },
      },
    },
    { kind: "createView", viewId: "a-detail", name: "Manual detail" },
    { kind: "createView", viewId: "dynamic", name: "Dynamic target" },
    { kind: "createView", viewId: "paused", name: "Paused target" },
    { kind: "createView", viewId: "estimate", name: "Estimate", viewTypeId: estimateType.id },
    { kind: "createView", viewId: "planning", name: "Planning", viewTypeId: planningType.id },
    node("source-node", "slot-source", 80, 80),
    node("target-node", "slot-target", 500, 200),
    node("safe-node", safe.id, 80, 330),
    node("architecture-node", "architecture-source", 500, 330),
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "bound-edge",
        relationshipId: "bound-link",
        sourceOccurrenceId: "source-node",
        targetOccurrenceId: "target-node",
        routing: "polyline",
        routeMode: "manual",
        routingPoints: [
          { x: 390, y: 130 },
          { x: 390, y: 250 },
        ],
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { representation: "structree", slotDisplay: "expanded" },
      nodeHints: {
        "source-node": { slotDisplay: "expanded", ports: { out: { side: "right", offset: 0.5 } } },
        "target-node": { slotDisplay: "expanded", ports: { in: { side: "left", offset: 0.5 } } },
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "a-detail",
      settings: { representation: "presentation", slotDisplay: "collapsed" },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "a-detail",
      includeRelations: false,
      occurrence: {
        id: "source-node",
        entityId: "slot-source",
        x: 80,
        y: 80,
        width: 220,
        height: 100,
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "a-detail",
      includeRelations: false,
      occurrence: {
        id: "source-copy",
        entityId: "slot-source",
        x: 80,
        y: 330,
        width: 220,
        height: 100,
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "a-detail",
      includeRelations: false,
      occurrence: {
        id: "target-node",
        entityId: "slot-target",
        x: 500,
        y: 200,
        width: 220,
        height: 100,
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "estimate",
      includeRelations: false,
      occurrence: {
        id: "estimate-node",
        entityId: "estimate-root",
        x: 80,
        y: 80,
        width: 220,
        height: 100,
      },
    },
    ...referenceOperations,
    {
      kind: "addNodeOccurrence",
      viewId: "planning",
      includeRelations: false,
      occurrence: {
        id: "scope-node",
        entityId: "planning-scope",
        x: 80,
        y: 80,
        width: 220,
        height: 100,
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "planning",
      includeRelations: false,
      occurrence: {
        id: "milestone-node",
        entityId: "planning-milestone",
        x: 400,
        y: 80,
        width: 120,
        height: 100,
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "planning",
      occurrence: {
        id: "planning-edge",
        relationshipId: "planning-contains",
        sourceOccurrenceId: "scope-node",
        targetOccurrenceId: "milestone-node",
      },
    },
  ]);
  for (const viewId of ["dynamic", "paused"]) {
    seeded = await service.setViewSources(modelId, viewId, {
      expectedRevision: seeded.document.revision,
      expectedChecksum: seeded.checksum,
      sources: [
        {
          id: "architecture",
          enabled: viewId !== "paused",
          nodeFilters: [{ field: "id", operator: "equals", value: "architecture-source" }],
        },
      ],
    });
  }
  await service.createModel({ id: peerModelId, name: "Global mode peer", profileId: "universal" });
  const peerBaseline = await apply(
    [
      node("source-node", "slot-source", 80, 80),
      node("target-node", "slot-target", 500, 200),
      {
        kind: "updateViewLayout",
        viewId: "main",
        settings: { representation: "structree", slotDisplay: "expanded" },
        nodeHints: { "source-node": { slotDisplay: "expanded" } },
      },
    ],
    peerModelId,
  );
  const baselineSnapshot = await service.getModel(modelId);
  const baseline = structuredClone(baselineSnapshot.document);
  const sourceBefore = await backend.getSource(modelId, "node:universal:concept", "slot-source");
  const targetBefore = await backend.getSource(modelId, "node:universal:concept", "slot-target");
  const architectureBefore = await backend.getSource(
    modelId,
    "node:archimate4:businessActor",
    "architecture-source",
  );

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  const ui = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  page = ui;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  ui.on("request", (request) => {
    const requestPath = new URL(request.url()).pathname;
    // Existing activity heartbeats are unrelated to model edits and display state.
    if (request.method() === "POST" && !requestPath.endsWith("/activity"))
      postRequests.push(requestPath);
    if (
      request.method() === "POST" &&
      /\/views\/[^/]+\/refresh$/.test(new URL(request.url()).pathname)
    )
      refreshRequests.push(request.url());
  });
  const canvasNode = (id: string) => ui.locator(`.workspace-node[data-node-id="node:${id}"]`);
  const ready = () =>
    ui.waitForFunction(() => {
      const control = document.querySelector<HTMLSelectElement>("#presentation-mode");
      return control && !control.disabled;
    });
  const endpoints = (sourceId: string, targetId: string) =>
    ui.waitForFunction(
      ({ sourceId, targetId }) => {
        const link = document.querySelector('.link-line[data-edge-id="edge:bound-edge"]');
        return (
          link?.getAttribute("data-source-id") === sourceId &&
          link.getAttribute("data-target-id") === targetId
        );
      },
      { sourceId, targetId },
    );
  const slotNode = async (id: string, display: "expanded" | "collapsed") => {
    await ui.waitForFunction(
      ({ id, display }) => {
        const node = document.querySelector(`.workspace-node[data-node-id="node:${id}"]`);
        return (
          node?.getAttribute("data-representation") === "structree" &&
          node.getAttribute("data-slot-display") === display &&
          node.querySelectorAll(".workspace-port").length === (display === "expanded" ? 1 : 0) &&
          node.querySelectorAll("[data-slot-toggle]").length === 1
        );
      },
      { id, display },
    );
  };
  const slots = async (
    source: "expanded" | "collapsed",
    target: "expanded" | "collapsed",
    edge = true,
  ) => {
    await slotNode("source-node", source);
    await slotNode("target-node", target);
    if (edge)
      await endpoints(
        source === "expanded" ? portKey("source-node", "out") : "node:source-node",
        target === "expanded" ? portKey("target-node", "in") : "node:target-node",
      );
  };
  const presentationControl = async () => {
    const control = ui.locator("#presentation-mode");
    if (
      !(await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open))
    )
      await ui.locator("#view-menu > summary").click();
    if (!(await control.isVisible())) await ui.locator("#view-display-settings > summary").click();
    await control.waitFor();
    return control;
  };
  const closeViewMenu = async () => {
    if (await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open))
      await ui.locator("#view-menu > summary").click();
  };
  const mode = async (value: PresentationMode) => {
    await (await presentationControl()).selectOption(value);
    await ready();
    assert.equal(await ui.locator("#presentation-mode").inputValue(), value);
    await closeViewMenu();
  };
  const open = async (viewId: string) => {
    await ui.locator(`#views .view-item[data-view-id="${viewId}"]`).click();
    await ui.waitForURL((url) => url.searchParams.get("view") === viewId);
    await ready();
  };
  const openModel = async (id: string, name: string) => {
    await ui
      .locator("#models .model-item")
      .filter({ has: ui.getByText(name, { exact: true }) })
      .click();
    await ui.waitForURL((url) => url.searchParams.get("model") === id);
    await ready();
  };
  const selection = () =>
    ui
      .locator(".workspace-node.selected")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-node-id")).sort());
  const noSavedDisplayControls = async () => {
    assert.equal(
      await ui
        .locator(
          "#view-representation, #view-slot-display, #global-slot-display, #node-slot-display, #view-property-representation, #view-property-slot-display",
        )
        .count(),
      0,
    );
  };
  const subsystemOnly = async (edge = true) => {
    await ui
      .locator(
        '.workspace-node[data-node-id="node:source-node"][data-representation="presentation"]',
      )
      .waitFor();
    if (edge) await endpoints("node:source-node", "node:target-node");
    assert.equal(await ui.locator("#canvas-host .workspace-port").count(), 0);
    assert.equal(await ui.locator("#canvas-host [data-slot-toggle]").count(), 0);
    await noSavedDisplayControls();
  };
  const unmodified = async () => {
    assert.equal((await service.getModel(modelId)).checksum, baselineSnapshot.checksum);
    assert.equal((await service.getModel(peerModelId)).checksum, peerBaseline.checksum);
    assert.deepEqual(
      postRequests,
      allowedRefreshRequests.map((url) => new URL(url).pathname),
      "Only explicit dynamic-view navigation may POST a refresh; display controls must not write.",
    );
  };

  phase = "fresh global Subsystem mode ignores legacy saved view preferences";
  await ui.goto(`${server.url}/?model=${modelId}&view=main`);
  await ready();
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "subsystem");
  assert.equal(
    await ui.locator("#presentation-mode").getAttribute("aria-label"),
    "Global presentation mode",
  );
  await subsystemOnly();
  assert.equal(baseline.views.main?.layout?.representation, "structree");
  assert.equal(baseline.views.main?.layout?.slotDisplay, "expanded");
  await canvasNode("source-node")
    .locator(".node-shell")
    .click({ position: { x: 30, y: 30 } });
  await ui.locator("#inspector-autosave-status").waitFor();
  await noSavedDisplayControls();
  await ui.locator("#inspector-content").getByText("Ports (1)", { exact: true }).waitFor();
  await ui.screenshot({ path: path.join(artifacts, "subsystem.png"), fullPage: true });

  phase = "dynamic markers and view manager without display preferences";
  for (const viewId of ["@all", "dynamic", "paused"]) {
    const item = ui.locator(`#views .view-item[data-view-id="${viewId}"]`);
    assert.match((await item.getAttribute("aria-label")) ?? "", /Dynamic view/);
    assert.equal(await item.locator(".dynamic-view-marker").count(), 1);
  }
  assert.equal(
    await ui.locator('#views .view-item[data-view-id="main"] .dynamic-view-marker').count(),
    0,
  );
  for (const id of ["dynamic-ref", "paused-ref"]) {
    assert.equal(
      await canvasNode(id).locator('[data-dynamic-view="true"]').getAttribute("aria-label"),
      "Dynamic view",
    );
  }
  assert.equal(await canvasNode("manual-ref").locator('[data-dynamic-view="true"]').count(), 0);
  await ui.locator("#manage-views").click();
  for (const viewId of ["@all", "dynamic", "paused"]) {
    const row = ui.locator(`#view-manager-table tr[data-view-id="${viewId}"]`);
    assert.equal(await row.getAttribute("data-dynamic-view"), "true");
    assert.equal(await row.locator('[data-action="open"] .dynamic-view-marker').count(), 1);
    assert.equal(await row.locator("td").nth(2).textContent(), "Dynamic");
  }
  const mainRow = ui.locator('#view-manager-table tr[data-view-id="main"]');
  assert.equal(await mainRow.locator("td").nth(5).textContent(), "Automatic");
  await ui.screenshot({ path: path.join(artifacts, "dynamic-views.png"), fullPage: true });
  await mainRow.locator('[data-action="edit"]').click();
  await ui.locator(".view-properties-layout > summary").click();
  await noSavedDisplayControls();
  assert.equal(await ui.locator("#view-property-caption").isVisible(), true);
  await ui.locator("#view-manager-close").click();
  await ui.locator("#workspace-menu > summary").click();
  await ui.locator("#storage-open").click();
  await ui
    .locator("#storage-panel")
    .getByLabel(/^Source type/)
    .selectOption("view");
  const pausedSource = ui
    .locator('.storage-result[data-dynamic-view="true"]')
    .filter({ hasText: "Paused target" });
  await pausedSource.waitFor();
  assert.equal(await pausedSource.locator(".dynamic-view-marker").count(), 1);
  await ui.locator("#close-storage-panel").click();

  phase = "Structree starts collapsed regardless of legacy expanded preferences";
  await mode("structree");
  await slots("collapsed", "collapsed");
  for (const id of ["safe-node", "architecture-node"]) {
    await ui
      .locator(`.workspace-node[data-node-id="node:${id}"][data-system-id="structree"]`)
      .waitFor();
  }
  await noSavedDisplayControls();
  await ui.screenshot({ path: path.join(artifacts, "structree-collapsed.png"), fullPage: true });
  for (const width of [700, 390]) {
    await ui.setViewportSize({ width, height: 900 });
    await ui.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    assert.equal(await (await presentationControl()).isVisible(), true);
    await closeViewMenu();
  }
  await ui.setViewportSize({ width: 1600, height: 1050 });

  phase = "temporary keyboard toggle is entity-wide and writes nothing";
  await canvasNode("target-node")
    .locator(".node-shell")
    .click({ position: { x: 30, y: 30 } });
  await ui.waitForFunction(() => {
    const selected = document.querySelectorAll(".workspace-node.selected");
    return (
      selected.length === 1 && selected[0]?.getAttribute("data-node-id") === "node:target-node"
    );
  });
  const selected = await selection();
  const toggle = ui.locator('[data-slot-toggle="source-node"]');
  await toggle.focus();
  await toggle.press("Enter");
  await slots("expanded", "collapsed");
  assert.deepEqual(await selection(), selected, "Toggling slots must not select or drag the node.");
  await ready();
  await toggle.focus();
  await toggle.press("Space");
  await slots("collapsed", "collapsed");
  assert.deepEqual(await selection(), selected);
  assert.equal(await ui.locator("#node-action-dialog").isVisible(), false);
  await ready();
  await toggle.click();
  await slots("expanded", "collapsed");
  await ready();
  await unmodified();
  await open("a-detail");
  await slots("expanded", "collapsed", false);
  await slotNode("source-copy", "expanded");
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "structree");
  await openModel(peerModelId, "Global mode peer");
  await slots("collapsed", "collapsed", false);
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "structree");
  await openModel(modelId, "View presentation");
  await open("main");
  await slots("expanded", "collapsed");
  await ui.reload();
  await ready();
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "structree");
  await slots("collapsed", "collapsed");

  phase = "Structree with slots is global and reload clears temporary collapse";
  await toggle.click();
  await slots("expanded", "collapsed");
  await mode("structree-with-slots");
  await slots("expanded", "expanded");
  await toggle.click();
  await slots("collapsed", "expanded");
  await open("a-detail");
  await slots("collapsed", "expanded", false);
  await slotNode("source-copy", "collapsed");
  await ui.reload();
  await ready();
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "structree-with-slots");
  await slots("expanded", "expanded", false);
  await slotNode("source-copy", "expanded");
  await openModel(peerModelId, "Global mode peer");
  await slots("expanded", "expanded", false);
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "structree-with-slots");
  await mode("subsystem");
  await subsystemOnly(false);
  await openModel(modelId, "View presentation");
  await open("main");
  await subsystemOnly();
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "subsystem");
  await mode("structree");
  await slots("collapsed", "collapsed");
  await mode("structree-with-slots");
  await slots("expanded", "expanded");
  await ui.screenshot({ path: path.join(artifacts, "structree-slots.png"), fullPage: true });
  await unmodified();

  phase = "native SAFe and ArchiMate subsystem notation";
  await mode("subsystem");
  await subsystemOnly();
  assert.equal(await canvasNode("safe-node").getAttribute("data-entity-id"), safe.id);
  assert.equal(
    await canvasNode("architecture-node").getAttribute("data-entity-id"),
    "architecture-source",
  );
  assert.equal(await canvasNode("safe-node").getAttribute("data-system-id"), "safe");
  assert.equal(await canvasNode("architecture-node").getAttribute("data-system-id"), "archimate4");

  phase = "estimation global mode remount";
  await open("estimate");
  await ui.locator('.estimation-editor [data-estimation-id="estimate-root"]').waitFor();
  await mode("structree");
  await ui
    .locator('.workspace-node[data-entity-id="estimate-root"][data-system-id="structree"]')
    .waitFor();
  await mode("structree-with-slots");
  await ui
    .locator('.workspace-node[data-entity-id="estimate-root"][data-system-id="structree"]')
    .waitFor();
  await mode("subsystem");
  await ui.locator('.estimation-editor [data-estimation-id="estimate-root"]').waitFor();
  phase = "planning Gantt global mode remount";
  await open("planning");
  await ui.locator('.planning-editor [data-planning-id="planning-milestone"]').waitFor();
  await mode("structree");
  await ui
    .locator('.workspace-node[data-entity-id="planning-milestone"][data-system-id="structree"]')
    .waitFor();
  await mode("subsystem");
  await ui.locator('.planning-editor [data-planning-id="planning-milestone"]').waitFor();
  await open("main");
  await ui.reload();
  await ready();
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "subsystem");
  await subsystemOnly();

  phase = "changing global modes on an open dynamic view does not reevaluate its sources";
  assert.deepEqual(refreshRequests, []);
  await open("dynamic");
  const dynamicNode = ui.locator('.workspace-node[data-entity-id="architecture-source"]');
  await dynamicNode.waitFor();
  assert.equal(
    refreshRequests.length,
    1,
    "Opening the dynamic view evaluates its saved sources once.",
  );
  allowedRefreshRequests.push(...refreshRequests);
  const beforeDynamicModes = await service.getModel(modelId);
  for (const value of ["structree", "structree-with-slots", "subsystem"] as const) {
    await mode(value);
    await ui
      .locator(
        `.workspace-node[data-entity-id="architecture-source"][data-presentation-mode="${value}"]`,
      )
      .waitFor();
    assert.equal(
      await dynamicNode.getAttribute("data-system-id"),
      value === "subsystem" ? "archimate4" : "structree",
    );
    assert.deepEqual(refreshRequests, allowedRefreshRequests);
    assert.equal((await service.getModel(modelId)).checksum, beforeDynamicModes.checksum);
  }
  await open("main");
  await subsystemOnly();
  await ui.locator("#canvas-host svg.sprotty-graph").click({ position: { x: 10, y: 10 } });
  await ui.locator("#inspector-content").getByText("Nothing selected", { exact: true }).waitFor();

  phase = "canonical data, geometry, and legacy preferences are unchanged";
  await unmodified();
  const final = await service.getModel(modelId);
  assert.deepEqual(final.document.entities, baseline.entities);
  assert.deepEqual(final.document.relationships, baseline.relationships);
  assert.deepEqual(final.document.views, baseline.views);
  assert.deepEqual((await service.getModel(peerModelId)).document, peerBaseline.document);
  assert.deepEqual(
    await backend.getSource(modelId, "node:universal:concept", "slot-source"),
    sourceBefore,
  );
  assert.deepEqual(
    await backend.getSource(modelId, "node:universal:concept", "slot-target"),
    targetBefore,
  );
  assert.deepEqual(
    await backend.getSource(modelId, "node:archimate4:businessActor", "architecture-source"),
    architectureBefore,
  );
  assert.equal(
    (await native.framework.get("safe_portfolio", portfolio.object.id)).checksum,
    portfolio.checksum,
  );
  assert.deepEqual(
    refreshRequests,
    allowedRefreshRequests,
    "Only opening the dynamic view may refresh its sources.",
  );
  assert.deepEqual(errors, []);
  observations.success = true;
  observations.checks = [
    "fresh Subsystem default ignores legacy saved display preferences",
    "one global mode across views and model storages",
    "all three modes persist across reload",
    "Structree collapsed and Structree with slots expanded",
    "temporary entity-wide toggles across occurrences and views",
    "temporary reveals clear on mode change and reload",
    "keyboard toggles preserve selection",
    "display changes issue no model/source POSTs or model checksum changes",
    "an open dynamic view switches all three modes without another source refresh",
    "no per-view or inspector display options",
    "700px and 390px layouts without overflow",
    "bound port/body endpoints",
    "native SAFe and ArchiMate subsystem notation",
    "estimation and planning Gantt remounts",
    "dynamic list and diagram markers",
    "source objects, geometry, membership, and legacy preferences preserved",
  ];
  observations.refreshRequests = refreshRequests;
  observations.dynamicOpenRefreshCount = allowedRefreshRequests.length;
  observations.displayRefreshRequestCount = refreshRequests.length - allowedRefreshRequests.length;
  observations.postRequests = postRequests;
  observations.errors = errors;
  await ui.screenshot({ path: path.join(artifacts, "presentation.png"), fullPage: true });
  await writeFile(
    path.join(artifacts, "result.json"),
    `${JSON.stringify(observations, null, 2)}\n`,
  );
  console.log(JSON.stringify(observations, null, 2));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify(
      { phase, error: String(error), errors, refreshRequests, postRequests, observations },
      null,
      2,
    )}\n`,
  );
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      await app?.close();
    } finally {
      await native.close();
    }
  }
}
