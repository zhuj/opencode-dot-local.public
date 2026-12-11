/** Real-browser capture, isolated scenario, recipe, and explicit three-way conflict workflow. Build first. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { modelEvolutionService } from "#diagram/evolution-runtime.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.MODEL_EVOLUTION_ARTIFACTS ?? path.join(repository, ".tmp/model-evolution-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "model-evolution-browser-"));
const modelId = "model-evolution-ui";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [];
const cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
function required<T>(value: T | undefined): T {
  assert.notEqual(value, undefined, "Expected the saved fixture object to exist.");
  if (value === undefined) throw new Error("Required fixture object is missing.");
  return value;
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let live = await service.createModel({
    id: modelId,
    name: "Order process evolution",
    profileId: "archimate4",
  });
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: { id: "received", type: "event", label: "Order received", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "review", type: "process", label: "Review order", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "ship", type: "process", label: "Ship order", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "received-review",
        type: "triggering",
        sourceId: "received",
        targetId: "review",
        properties: {},
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "review-ship",
        type: "triggering",
        sourceId: "review",
        targetId: "ship",
        properties: {},
      },
    },
    { kind: "setViewType", viewId: "main", viewTypeId: "business" },
    {
      kind: "includeObjects",
      viewId: "main",
      entityIds: ["received", "review", "ship"],
      relationshipIds: ["received-review", "review-ship"],
    },
  ];
  live = await service.apply(modelId, { ...guard(live), operations });
  const positions = Object.fromEntries(
    Object.entries(required(live.document.views.main).nodes).map(([id, value], index) => [
      id,
      { ...value, x: 80 + index * 270, y: 100 },
    ]),
  );
  live = await service.apply(modelId, {
    ...guard(live),
    operations: [
      {
        kind: "restoreViewState",
        viewId: "main",
        view: { ...required(live.document.views.main), nodes: positions },
      },
    ],
  });
  const savedGeometry = JSON.stringify(required(live.document.views.main).nodes);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(`[${phase}] ${error.message}`));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(`[${phase}] ${message.text()}`);
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const waitModel = async (predicate: (value: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 15_000;
    do {
      const value = await service.getModel(modelId);
      if (predicate(value)) return value;
      await Bun.sleep(25);
    } while (Date.now() < deadline);
    throw new Error(`Expected model state was not reached during ${phase}.`);
  };
  const open = async () => {
    await ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: "Saved locally" })
      .waitFor();
    const menu = ui.locator("#view-menu");
    if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open)))
      await menu.locator("summary").click();
    await ui.locator("#evolve-model").click();
    const dialog = ui.getByTestId("model-evolution-dialog");
    await dialog.getByLabel("Model change recipe", { exact: true }).waitFor();
    await ui.waitForFunction(
      () =>
        document.querySelector(".model-evolution-dialog")?.getAttribute("aria-busy") === "false",
    );
    return dialog;
  };
  const idle = async () =>
    ui.waitForFunction(
      () =>
        document.querySelector(".model-evolution-dialog")?.getAttribute("aria-busy") === "false",
    );
  const capture = async (name: string) => {
    await ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  };
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  let dialog = await open();

  phase = "live-recipe";
  await dialog
    .getByLabel("Model change recipe", { exact: true })
    .selectOption("archimate.process-branch");
  await dialog.getByLabel("Starting event or behavior", { exact: true }).selectOption("received");
  await dialog.getByLabel("New process ID", { exact: true }).fill("express");
  await dialog.getByLabel("New process name", { exact: true }).fill("Handle express order");
  await dialog.getByLabel("Optional rejoin behavior", { exact: true }).selectOption("ship");
  await dialog.getByTestId("evolution-preview-change").click();
  await idle();
  await dialog.getByTestId("evolution-change-review").waitFor();
  assert.equal(
    (await service.getModel(modelId)).document.entities.express,
    undefined,
    "Recipe review must be read-only.",
  );
  assert(await dialog.getByTestId("evolution-apply-change").isEnabled());
  await capture("model-change-review");
  await dialog.getByTestId("evolution-apply-change").click();
  await idle();
  live = await waitModel((value) => !!value.document.entities.express);
  assert.equal(live.document.entities.express?.type, "process");
  assert.equal(
    JSON.stringify(required(live.document.views.main).nodes),
    savedGeometry,
    "Model changes must not rebuild unrelated view geometry.",
  );
  assert.equal(
    Object.values(required(live.document.views.main).nodes).some(
      (value) => value.entityId === "express",
    ),
    false,
    "Manual membership remains explicit.",
  );

  phase = "capture-baseline";
  await dialog.getByRole("tab", { name: "Snapshots", exact: true }).click();
  await idle();
  await dialog.getByLabel("Snapshot name", { exact: true }).fill("Order baseline");
  await dialog
    .getByLabel("Baseline purpose", { exact: true })
    .fill("Accepted process before adding an automatic review target.");
  await dialog.getByRole("button", { name: "Capture snapshot", exact: true }).click();
  await idle();
  await dialog.getByTestId("evolution-snapshot-details").waitFor();
  assert.equal(await dialog.locator(".evolution-history-surface svg").count(), 1);
  const evolution = await modelEvolutionService(service);
  const [baseline] = await evolution.listSnapshots(modelId);
  assert(baseline);
  const frozen = await evolution.getSnapshot(baseline.id);
  await dialog
    .getByLabel("Target scenario name", { exact: true })
    .fill("Automatic order review target");
  await dialog.getByRole("button", { name: "Create target scenario", exact: true }).click();
  await idle();
  const [target] = await evolution.listScenarios(modelId);
  assert(target);
  await dialog.getByRole("button", { name: "Edit scenario", exact: true }).click();
  await idle();

  phase = "isolated-edit";
  await dialog.getByText("Edit an existing object", { exact: true }).click();
  await dialog.getByLabel("Object to edit", { exact: true }).selectOption("review");
  await dialog.getByLabel("New object name", { exact: true }).fill("Review automatically");
  await dialog.getByRole("button", { name: "Preview object edit", exact: true }).click();
  await idle();
  await dialog.getByTestId("evolution-apply-change").click();
  await idle();
  assert.equal(
    (await evolution.getScenario(target.id)).document.entities.review?.label,
    "Review automatically",
  );
  assert.equal((await service.getModel(modelId)).document.entities.review?.label, "Review order");
  assert.deepEqual(await evolution.getSnapshot(baseline.id), frozen);
  observations.isolatedScenario = true;
  await dialog.getByRole("tab", { name: "Target scenarios", exact: true }).click();
  await idle();
  await dialog.getByRole("button", { name: "Compare with baseline", exact: true }).click();
  await idle();
  assert(await dialog.locator(".evolution-differences").count());
  await capture("scenario-comparison");
  await dialog.getByLabel("Close model evolution", { exact: true }).click();
  await dialog.waitFor({ state: "hidden" });

  phase = "concurrent-live-change";
  live = await service.getModel(modelId);
  live = await service.apply(modelId, {
    ...guard(live),
    operations: [
      { kind: "updateEntity", entityId: "review", label: "Review with operations" },
      { kind: "updateEntity", entityId: "ship", label: "Ship with tracking" },
    ],
  });
  await ui.reload();
  dialog = await open();
  await dialog.getByRole("tab", { name: "Target scenarios", exact: true }).click();
  await idle();
  await dialog.getByRole("button", { name: "Open scenario", exact: true }).click();
  await idle();
  await dialog.getByRole("button", { name: "Review application to live", exact: true }).click();
  await idle();
  const merge = dialog.getByTestId("evolution-merge-review");
  await merge.waitFor();
  assert.equal(await dialog.getByTestId("evolution-apply-merge").isEnabled(), false);
  await merge.getByLabel("Resolve review label", { exact: true }).selectOption("scenario");
  await merge.getByRole("button", { name: "Check chosen resolutions", exact: true }).click();
  await idle();
  assert.equal(await dialog.getByTestId("evolution-apply-merge").isEnabled(), true);
  await capture("scenario-conflict-review");

  phase = "mobile-review";
  await ui.setViewportSize({ width: 390, height: 844 });
  await dialog.getByTestId("evolution-merge-review").scrollIntoViewIfNeeded();
  const overflow = await dialog.evaluate((element) => ({
    width: element.clientWidth,
    scroll: element.scrollWidth,
  }));
  assert(overflow.scroll <= overflow.width + 1, JSON.stringify(overflow));
  await capture("scenario-conflict-mobile");
  await ui.setViewportSize({ width: 1440, height: 1050 });

  phase = "merge-apply";
  await dialog.getByTestId("evolution-apply-merge").click();
  await idle();
  live = await waitModel(
    (value) => value.document.entities.review?.label === "Review automatically",
  );
  assert.equal(
    live.document.entities.ship?.label,
    "Ship with tracking",
    "Independent live changes must survive three-way application.",
  );
  assert.equal(JSON.stringify(required(live.document.views.main).nodes), savedGeometry);
  assert.deepEqual(await evolution.getSnapshot(baseline.id), frozen);
  observations.explicitConflictResolution = true;
  observations.historicalPayloadUnchanged = true;
  observations.preservedGeometry = true;
  observations.independentLiveEditsPreserved = true;
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await writeFile(
    path.join(artifacts, "result.json"),
    `${JSON.stringify({ passed: true, observations, errors, cspViolations }, null, 2)}\n`,
  );
  process.stdout.write(`${JSON.stringify({ passed: true, observations, artifacts })}\n`);
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, `failure-${phase}.png`), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, cspViolations, observations }, null, 2) +
      "\n",
  );
  throw error;
} finally {
  await page?.close();
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
