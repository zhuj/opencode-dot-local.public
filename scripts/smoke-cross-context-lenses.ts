/** Real source-owner intent writes, typed view bindings, reusable selection and alternate view presentations. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot, Operation, Properties } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";
import { planningBrowserSources } from "./planning-browser-fixture.ts";

function requireFixture<T>(value: T | null | undefined): T {
  assert(value !== undefined && value !== null, "Expected fixture data");
  return value;
}

const root = path.resolve(import.meta.dir, ".."),
  artifacts = path.join(root, ".tmp/cross-context-lenses");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "cross-context-lenses-"));
const source = await planningBrowserSources(directory, 3),
  id = source.modelId;
const app = await startServer({
  ...source.host,
  port: 0,
  publicDirectory: path.join(root, "dist/editor"),
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
page.setDefaultTimeout(25000);
const errors: string[] = [],
  violations: unknown[] = [],
  checks: string[] = [];
let phase = "fixture";
page.on("pageerror", (error) => errors.push(error.message));
await observeContentSecurityPolicy(page, violations);
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};
const model = () => app.service.getModel(id);
const apply = async (operations: Operation[]) => {
  const base = await model();
  return app.service.apply(id, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
};
async function waitModel(predicate: (snapshot: ModelSnapshot) => boolean) {
  const until = Date.now() + 25000;
  while (Date.now() < until) {
    const result = await model();
    if (predicate(result)) return result;
    await Bun.sleep(35);
  }
  throw new Error(`Model state did not settle: ${phase}`);
}
async function ready() {
  await page.waitForFunction(
    () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
  );
}
const row = (entityId: string) => page.locator(`[data-lens-id="${entityId}"]`).first();
async function openView(viewId: string) {
  await page.locator(`.view-item[data-view-id="${viewId}"]`).click();
  await page.waitForFunction(
    (viewId) =>
      document
        .querySelector(`.view-item[data-view-id="${viewId}"]`)
        ?.getAttribute("aria-current") === "page",
    viewId,
  );
  await ready();
}
async function openLink(from: string, to: string, meaning: string) {
  await ready();
  if (
    !(await page
      .locator("#workspace-menu")
      .evaluate((element) => (element as HTMLDetailsElement).open))
  )
    await page.locator("#workspace-menu > summary").click();
  await page.locator("#link-context").click();
  const dialog = page.locator(".cross-context-dialog[open]");
  await dialog.waitFor();
  await dialog.getByLabel("From", { exact: true }).selectOption(from);
  await dialog.getByLabel("To", { exact: true }).selectOption(to);
  await dialog.getByLabel("Meaning", { exact: true }).selectOption(meaning);
  return dialog;
}
async function saveLink() {
  const dialog = page.locator(".cross-context-dialog[open]");
  await dialog.getByRole("button", { name: "Save link", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await ready();
}
try {
  const initial = await model(),
    profile = app.service.getModelProfile(initial.document);
  const type = (system: string, local: string) => {
    const value = profile.nodeTypes.find(
      (type) => type.systemId === system && type.localTypeId === local,
    );
    assert(value, `${system}:${local}`);
    return value.id;
  };
  const viewType = (system: string, local: string) => {
    const value = profile.viewTypes?.find(
      (type) => type.systemId === system && type.localTypeId === local,
    );
    assert(value, `${system}:${local}`);
    return value.id;
  };
  const tasks = source.sourceIds.map((sourceId) => {
    const entity = Object.values(initial.document.entities).find(
      (entity) =>
        entity.properties.sourceType === "work_item" && entity.properties.sourceId === sourceId,
    );
    assert(entity);
    return entity.id;
  });
  const task = requireFixture(tasks[0]);
  const reference = viewReferenceId(id, "process-view"),
    allReference = viewReferenceId(id, "@all");
  const entity = (
    id: string,
    type: string,
    label: string,
    properties: Properties = {},
  ): Operation => ({ kind: "createEntity", entity: { id, type, label, properties } });
  const common = [...tasks, "OrderService", "pool", "activity", reference];
  const operations: Operation[] = [
    ...(initial.document.views.main
      ? [{ kind: "setViewType" as const, viewId: "main", viewTypeId: "general" }]
      : [{ kind: "createView" as const, viewId: "main", name: "Overview" }]),
    entity("OrderService", type("archimate4", "applicationComponent"), "Order Service"),
    entity("process", type("bpmn", "process"), "Order process"),
    entity("pool", type("bpmn", "participant"), "Fulfillment pool", { processId: "process" }),
    entity("activity", type("bpmn", "task"), "Validate order", {
      processId: "process",
      participantId: "pool",
    }),
    {
      kind: "createView",
      viewId: "process-view",
      name: "Order process",
      viewTypeId: viewType("bpmn", "process"),
    },
    entity(reference, type("universal", "view"), "Order process view", {
      modelId: id,
      viewId: "process-view",
    }),
    entity(allReference, type("universal", "view"), "All model context", {
      modelId: id,
      viewId: "@all",
    }),
    {
      kind: "includeObjects",
      viewId: "process-view",
      entityIds: ["pool", "activity"],
      includeRelations: false,
    },
    { kind: "includeObjects", viewId: "main", entityIds: common, includeRelations: false },
    { kind: "createView", viewId: "context-source", name: "Context anchors" },
    {
      kind: "addNodeOccurrence",
      viewId: "context-source",
      occurrence: { id: "anchor-task", entityId: task, x: 60, y: 60, width: 180, height: 90 },
      includeRelations: false,
    },
    {
      kind: "addNodeOccurrence",
      viewId: "context-source",
      occurrence: {
        id: "anchor-design",
        entityId: "OrderService",
        x: 360,
        y: 60,
        width: 180,
        height: 90,
      },
      includeRelations: false,
    },
    {
      kind: "createView",
      viewId: "context-partial",
      name: "Partial context",
      viewTypeId: viewType("integration", "objects"),
    },
    {
      kind: "includeObjects",
      viewId: "context-partial",
      entityIds: [task],
      includeRelations: false,
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "context-pool",
        type: "integration:context-member-of",
        sourceId: task,
        targetId: "pool",
        properties: {},
      },
    },
  ];
  for (const [viewId, name, local, ids] of [
    ["table", "Object table", "objects", common],
    ["matrix", "Traceability", "traceability", [task, "OrderService", reference]],
    ["board", "Work board", "task-board", tasks],
    ["swimlanes", "Process lanes", "swimlanes", [task, "pool", "activity", "OrderService"]],
  ] as const)
    operations.push(
      { kind: "createView", viewId, name, viewTypeId: viewType("integration", local) },
      { kind: "includeObjects", viewId, entityIds: [...ids], includeRelations: false },
    );
  await apply(operations);
  await page.goto(`${app.url}/?model=${id}&view=table`);
  await row(task).waitFor();
  await ready();
  await page.locator('.view-item[data-view-id="table"]').waitFor();

  phase = "saved table, filter and keyboard selection";
  assert.equal(await page.getByLabel("Representation", { exact: true }).inputValue(), "table");
  assert.equal(await page.locator(".lens-table tbody [data-lens-id]").count(), common.length);
  const beforeRead = await model();
  await row(task).click();
  await row(task).focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator("[data-lens-id].is-selected").count(), 1);
  await page.getByLabel("Search visible rows", { exact: true }).fill("Order Service");
  assert.equal(await page.locator("[data-lens-id]").count(), 1);
  await page.getByLabel("Search visible rows", { exact: true }).fill("");
  assert.equal((await model()).checksum, beforeRead.checksum);
  check(
    "saved object table supports scoped filtering and keyboard selection without writing source membership",
  );

  phase = "native row source editor";
  const entityCount = Object.keys((await model()).document.entities).length;
  await row(task).dblclick();
  await page.locator("#source-editor[open]").waitFor();
  assert.equal(
    await page.locator("#node-dialog[open]").count(),
    0,
    "Native row double-click cannot bubble into graph creation.",
  );
  await page.locator("#close-source-editor").click();
  assert.equal(Object.keys((await model()).document.entities).length, entityCount);
  check("table double-click opens the canonical native source editor and creates no graph object");

  phase = "native implementation intent";
  const intentDialog = await openLink(task, "OrderService", "integration:implements");
  assert.equal(await intentDialog.getByLabel("Rationale", { exact: true }).isEnabled(), false);
  await saveLink();
  const linked = await waitModel((snapshot) =>
    Object.values(snapshot.document.relationships).some(
      (edge) =>
        edge.type === "integration:implements" &&
        edge.sourceId === task &&
        edge.targetId === "OrderService",
    ),
  );
  const sourceRecord = await source.framework.get("work_item", requireFixture(source.sourceIds[0]));
  const intents = (
    sourceRecord.object as {
      intentRefs?: { role: string; target: { type: string; id: string; modelId?: string } }[];
    }
  ).intentRefs;
  assert.ok(
    intents?.some(
      (intent) =>
        intent.role === "implements" &&
        intent.target.type === "node:archimate4:applicationComponent" &&
        intent.target.id === "OrderService" &&
        intent.target.modelId === id,
    ),
  );
  assert.equal(
    Object.values(linked.document.relationships).filter(
      (edge) =>
        edge.type === "integration:implements" &&
        edge.sourceId === task &&
        edge.targetId === "OrderService",
    ).length,
    1,
  );
  check(
    "Save link writes native intentRefs once and projects one implementation relation to the existing ArchiMate object",
  );

  phase = "typed native view binding";
  const binding = await openLink(task, reference, "integration:investigates");
  await binding.getByLabel("View binding", { exact: true }).selectOption("pinned");
  await binding.getByLabel("Expected view type", { exact: true }).fill("bpmn:process");
  await saveLink();
  await waitModel((snapshot) =>
    Object.values(snapshot.document.relationships).some(
      (edge) =>
        edge.type === "integration:investigates" &&
        edge.sourceId === task &&
        edge.targetId === reference,
    ),
  );
  const boundSource = await source.framework.get("work_item", requireFixture(source.sourceIds[0]));
  const viewIntent = (
    boundSource.object as {
      intentRefs?: {
        role: string;
        expectedChecksum?: string;
        binding?: { mode: string; expectedViewTypeId?: string };
        target: { type: string; id: string; modelId?: string };
      }[];
    }
  ).intentRefs?.find((intent) => intent.target.type === "view");
  assert.equal(viewIntent?.role, "investigates");
  assert.equal(viewIntent?.target.id, "process-view");
  assert.equal(viewIntent?.binding?.mode, "pinned");
  assert.equal(viewIntent?.binding?.expectedViewTypeId, "bpmn:process");
  assert.match(viewIntent?.expectedChecksum ?? "", /^[a-f0-9]{64}$/);
  check(
    "typed-view intent binds the existing BPMN view with an observed source checksum and explicit expected view type",
  );

  phase = "explicit typed context bridge";
  const bridge = await openLink(task, reference, "integration:uses-design-view");
  await bridge
    .getByLabel("Rationale", { exact: true })
    .fill("Implement the reviewed order process.");
  await bridge.getByLabel("Expected view type", { exact: true }).fill("bpmn:process");
  await saveLink();
  const bridgeSaved = await waitModel((snapshot) =>
    Object.values(snapshot.document.relationships).some(
      (edge) =>
        edge.type === "integration:uses-design-view" &&
        edge.sourceId === task &&
        edge.targetId === reference,
    ),
  );
  const bridgeEdge = Object.values(bridgeSaved.document.relationships).find(
    (edge) =>
      edge.type === "integration:uses-design-view" &&
      edge.sourceId === task &&
      edge.targetId === reference,
  );
  assert(bridgeEdge, "The authored design view bridge is present");
  assert.equal(bridgeEdge.properties.rationale, "Implement the reviewed order process.");
  assert.equal(bridgeEdge.properties.expectedViewTypeId, "bpmn:process");
  check(
    "authored view-context bridge preserves rationale and typed binding independently of native work intent",
  );

  phase = "automatic All model binding";
  const allBinding = await openLink(task, allReference, "integration:constrains");
  assert.equal(await allBinding.getByLabel("View binding", { exact: true }).isEnabled(), false);
  assert.equal(await allBinding.getByLabel("View binding", { exact: true }).inputValue(), "live");
  assert.match(
    (await allBinding.textContent()) ?? "",
    /Save a named view to pin a stable view revision/,
  );
  await saveLink();
  const allBound = await source.framework.get("work_item", requireFixture(source.sourceIds[0]));
  const allIntent = (
    allBound.object as {
      intentRefs?: {
        role: string;
        expectedChecksum?: string;
        binding?: { mode: string };
        target: { type: string; id: string };
      }[];
    }
  ).intentRefs?.find((intent) => intent.target.type === "view" && intent.target.id === "@all");
  assert.equal(allIntent?.binding?.mode, "live");
  assert.equal(allIntent?.expectedChecksum, undefined);
  check(
    "automatic All model context is live-only with a named-view explanation; saved view pins remain available",
  );

  phase = "multi-anchor context across a partial view";
  const beforeContext = await model();
  await openView("context-source");
  const taskAnchor = page.locator('[data-node-id="node:anchor-task"]').first(),
    designAnchor = page.locator('[data-node-id="node:anchor-design"]').first();
  await taskAnchor.waitFor();
  await page.locator("#zoom-fit").click();
  await taskAnchor.click();
  await designAnchor.click({ modifiers: ["Shift"] });
  await page.waitForFunction(
    () => document.querySelector("#explore-context")?.textContent === "Explore context (2)…",
  );
  await page.locator("#explore-context").click();
  await page
    .locator(".context-navigation-dialog")
    .getByRole("button", { name: /^Partial context ·.*1\/2 context objects/ })
    .click();
  await row(task).waitFor();
  assert.equal(await row(task).getAttribute("aria-selected"), "true");
  assert.equal(await page.locator("#explore-context").textContent(), "Explore context (2)…");
  await page.locator("#explore-context").click();
  const navigator = page.locator(".context-navigation-dialog");
  assert.match((await navigator.locator("p").textContent()) ?? "", /Order Service/);
  await navigator.getByRole("button", { name: /^Context anchors ·.*2\/2 context objects/ }).click();
  await taskAnchor.waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll("[data-node-id].selected").length === 2,
  );
  assert.equal((await model()).checksum, beforeContext.checksum);
  await openView("table");
  await row(task).waitFor();
  check(
    "two canonical anchors survive a partial table and reopening the navigator, then both are restored in their graph view",
  );

  phase = "matrix and context-preserving navigation";
  await row(task).click();
  await page.locator("#explore-context").click();
  await page
    .locator(".context-navigation-dialog")
    .getByRole("button", { name: /^Traceability ·/ })
    .click();
  await page.locator(".lens-matrix").waitFor();
  assert.equal(await row(task).getAttribute("aria-selected"), "true");
  assert.ok((await page.locator(".lens-cell-present").count()) >= 2);
  const beforeMatrix = await model();
  const absent = page.locator(".lens-cell-no-recorded-match button").first();
  await absent.click();
  assert.match(
    (await page.locator(".lens-summary").textContent()) ?? "",
    /no recorded direct link/,
  );
  assert.equal((await model()).checksum, beforeMatrix.checksum);
  await page.screenshot({ path: path.join(artifacts, "traceability-matrix.png"), fullPage: true });
  check(
    "matrix retains the selected canonical task, reads direct links hidden from graph edges, and distinguishes missing links from edits",
  );

  phase = "work board";
  await openView("board");
  await page.locator(".lens-board").waitFor();
  assert.equal(await page.getByLabel("Representation", { exact: true }).inputValue(), "kanban");
  assert.equal(await page.locator(".lens-card").count(), tasks.length);
  assert.equal(await row(task).getAttribute("aria-selected"), "true");
  const beforeBoard = await model();
  const card = await row(task).boundingBox();
  assert(card);
  await page.mouse.move(card.x + 15, card.y + 15);
  await page.mouse.down();
  await page.mouse.move(card.x + 150, card.y + 90, { steps: 8 });
  await page.mouse.up();
  assert.equal(
    (await model()).checksum,
    beforeBoard.checksum,
    "Display lanes cannot silently transition native work status.",
  );
  await page.screenshot({ path: path.join(artifacts, "work-board.png"), fullPage: true });
  check(
    "saved work board groups real task state, retains identity and does not invent drag-driven status transitions",
  );

  phase = "BPMN and context swimlanes";
  await openView("swimlanes");
  await page.locator(".lens-swimlanes").waitFor();
  assert.equal(await page.getByLabel("Representation", { exact: true }).inputValue(), "swimlanes");
  const taskLane = await row(task).evaluate(
      (element) => element.closest(".lens-lane")?.querySelector("h3")?.textContent,
    ),
    activityLane = await row("activity").evaluate(
      (element) => element.closest(".lens-lane")?.querySelector("h3")?.textContent,
    );
  assert.match(taskLane ?? "", /Fulfillment pool/);
  assert.match(activityLane ?? "", /Fulfillment pool/);
  assert.match((await row(task).textContent()) ?? "", /contextual/);
  assert.match((await row("activity").textContent()) ?? "", /direct/);
  const beforeMode = await model();
  await page.getByLabel("Representation", { exact: true }).selectOption("table");
  await page.locator(".lens-table").waitFor();
  assert.equal((await model()).checksum, beforeMode.checksum);
  await page.reload();
  await page.locator(".lens-swimlanes").waitFor();
  assert.equal(await page.getByLabel("Representation", { exact: true }).inputValue(), "swimlanes");
  await page.locator('.view-item[data-view-id="swimlanes"]').waitFor();
  await page.screenshot({ path: path.join(artifacts, "swimlanes.png"), fullPage: true });
  check(
    "saved swimlanes show native scope and explicit foreign context separately; temporary representation changes do not rewrite the saved view",
  );

  phase = "CSV and source invariants";
  await openView("table");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV ↓", exact: true }).click();
  const download = await downloadEvent,
    downloadPath = await download.path();
  assert(downloadPath);
  const csv = await readFile(downloadPath, "utf8");
  assert.match(csv, /Canonical reference/);
  assert.match(csv, /Order Service/);
  for (const unchanged of source.sourceIds.slice(1))
    assert.equal(
      await readFile(requireFixture(source.paths.get(unchanged)), "utf8"),
      source.bytes.get(unchanged),
    );
  assert.equal(
    requireFixture((await model()).document.entities.OrderService).label,
    "Order Service",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, []);
  check(
    "CSV exports canonical references and unrelated native sources remain byte-identical; browser/CSP are clean",
  );
  await writeFile(
    path.join(artifacts, "report.json"),
    JSON.stringify({ checks, errors, violations }, null, 2),
  );
} catch (error) {
  await page.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true });
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, violations }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
  await app.close();
  await source.framework.close();
  await rm(directory, { recursive: true, force: true });
}
