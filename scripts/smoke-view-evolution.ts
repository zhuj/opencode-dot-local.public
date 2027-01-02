/** Real-browser view reconciliation regression. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import { prefillSourceOperation } from "#diagram/client/view-prefill-state.js";
import type { DiagramView, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { ProfileRegistry } from "#diagram/profiles.js";
import { startServer } from "#diagram/server/api.js";
import { compileViewPrefill } from "#diagram/view-prefill/index.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.VIEW_EVOLUTION_ARTIFACTS ?? path.join(repository, ".tmp/view-evolution-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "view-evolution-browser-"));
const modelId = "view-evolution-ui",
  viewId = "order-flow";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
const node = (id: string, type: string, label: string): Operation => ({
  kind: "createEntity",
  entity: { id, type, label, properties: {} },
});
const edge = (id: string, type: string, sourceId: string, targetId: string): Operation => ({
  kind: "createRelationship",
  relationship: { id, type, sourceId, targetId, properties: {} },
});
const ids = (view: DiagramView) =>
  Object.values(view.nodes)
    .map((value) => value.entityId)
    .sort();
const exactView = (snapshot: ModelSnapshot, id = viewId): DiagramView => {
  const view = snapshot.document.views[id];
  assert(view, `View ${id} must exist.`);
  return view;
};
const text = async (locator: Locator) => (await locator.textContent()) ?? "";
try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const baseUrl = app.url;
  const service = app.service,
    profile = new ProfileRegistry().get("archimate4");
  let seeded = await service.createModel({
    id: modelId,
    name: "Order flow evolution",
    profileId: profile.id,
  });
  const change = async (operations: Operation[]) => {
    const before = await service.getModel(modelId);
    try {
      return await service.apply(modelId, {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations,
      });
    } catch (error) {
      process.stderr.write(
        `${JSON.stringify({ operations: operations.map((item) => item.kind), details: error && typeof error === "object" && "details" in error ? error.details : error })}\n`,
      );
      throw error;
    }
  };
  seeded = await change([
    node("start", "event", "Order received"),
    node("check", "process", "Check order"),
    node("paper", "process", "Manual paper review"),
    node("finish", "event", "Order accepted"),
    node("order", "businessObject", "Customer order"),
    edge("start-check", "triggering", "start", "check"),
    edge("check-paper", "triggering", "check", "paper"),
    edge("paper-finish", "triggering", "paper", "finish"),
    edge("check-order", "access", "check", "order"),
  ]);
  const compiled = compileViewPrefill(
    seeded.document,
    profile,
    "process",
    "archimate.event-process",
    {
      start: "start",
      includePerformers: false,
      includeInformation: true,
      includeServices: false,
      includeSupport: false,
      includeFlows: false,
      depth: 5,
      maxNodes: 100,
      maxEdges: 200,
      edgeMode: "traversed",
    },
  );
  const sources: Operation[] = [];
  for (const [id, name] of [
    [viewId, "Order process"],
    ["second-flow", "Order process · operations"],
  ] as const) {
    sources.push({ kind: "createView", viewId: id, name, viewTypeId: "process" });
    const source = prefillSourceOperation(seeded, id, "process", compiled, "order-query");
    assert(source);
    sources.push(source);
  }
  seeded = await change(sources);
  assert.equal(
    exactView(seeded).generation?.policy,
    "review",
    "New saved recipes require review by default.",
  );
  const checkOccurrence = Object.values(exactView(seeded).nodes).find(
    (value) => value.entityId === "check",
  );
  assert(checkOccurrence);
  const checkEdge = Object.values(exactView(seeded).edges).find(
    (value) => value.relationshipId === "start-check",
  );
  assert(checkEdge);
  seeded = await change([
    {
      kind: "addNodeOccurrence",
      viewId,
      occurrence: { ...checkOccurrence, id: "manual-check-note", x: 860, y: 500 },
      includeRelations: false,
    },
    { kind: "updateViewLayout", viewId, nodeHints: { [checkOccurrence.id]: { pinned: true } } },
    {
      kind: "updateEdgeOccurrence",
      viewId,
      occurrenceId: checkEdge.id,
      routeMode: "manual",
      routing: "orthogonal-rounded",
      routingPoints: [
        { x: 240, y: 40 },
        { x: 240, y: 140 },
      ],
    },
  ]);
  const broken = structuredClone(exactView(seeded));
  broken.id = "saved-fallback";
  broken.name = "Saved view · source needs repair";
  broken.sources = [{ id: "broken-source", expression: 'error("Example source is unavailable")' }];
  delete broken.generation;
  seeded = await change([{ kind: "restoreViewState", viewId: broken.id, view: broken }]);
  const baseline = structuredClone(exactView(seeded));

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(20_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const read = () => service.getModel(modelId);
  const waitModel = async (predicate: (value: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const value = await read();
      if (predicate(value)) return value;
      await Bun.sleep(35);
    }
    throw new Error(`Model did not reach expected state during ${phase}.`);
  };
  const waitSaved = () =>
    ui.locator('#save-state[data-saving="false"]').filter({ hasText: "Saved locally" }).waitFor();
  const ready = async () => {
    await ui.locator("#prefill-view:not([disabled])").waitFor({ state: "attached" });
    await waitSaved();
  };
  const open = async (target = viewId) => {
    await ui.goto(`${baseUrl}/?model=${modelId}&view=${target}`);
    await ready();
  };
  const menu = async (id: string) => {
    await ui.locator("#view-menu > summary").click();
    await ui.locator(`#${id}`).click();
  };
  const review = () => ui.locator("#view-evolution-dialog");
  const check = async (dialog: Locator) => {
    await dialog.getByTestId("view-update-check").click();
    await dialog.locator(':scope[data-review-state="ready"]').waitFor();
  };
  const openReview = async () => {
    await menu("refresh-view-sources");
    const dialog = review();
    await dialog.locator(':scope[data-review-state="ready"]').waitFor();
    return dialog;
  };
  const dismiss = async (dialog: Locator) => {
    await dialog.getByRole("button", { name: /Skip for now|^Done$/ }).click();
    await dialog.waitFor({ state: "detached" });
  };
  const apply = async (dialog: Locator) => {
    await dialog.getByTestId("view-update-apply").click();
    await dialog.locator(':scope[data-review-state="applied"]').waitFor();
  };
  const viewport = () =>
    ui.locator("#canvas-host svg.sprotty-graph > g[transform]").first().getAttribute("transform");

  phase = "review-policy-open";
  const openChecksum = seeded.checksum;
  await open();
  assert.equal(
    (await read()).checksum,
    openChecksum,
    "Opening a review view must not evaluate or persist membership.",
  );
  phase = "model-branch-change";
  seeded = await change([
    node("automated", "process", "Automated validation"),
    node("compliance", "process", "Compliance review"),
    { kind: "deleteRelationship", relationshipId: "check-paper" },
    { kind: "deleteRelationship", relationshipId: "paper-finish" },
    edge("check-automated", "triggering", "check", "automated"),
    edge("automated-finish", "triggering", "automated", "finish"),
    edge("check-compliance", "triggering", "check", "compliance"),
    edge("compliance-finish", "triggering", "compliance", "finish"),
  ]);
  await ui
    .locator("#revision")
    .filter({ hasText: `Revision ${seeded.document.revision}` })
    .waitFor();
  await ready();
  const beforeReview = await read();
  const semantics = {
    entities: beforeReview.document.entities,
    relationships: beforeReview.document.relationships,
  };
  const camera = await viewport();
  assert(camera, "The canvas viewport transform must be observed.");
  let dialog = await openReview();
  assert.equal((await read()).checksum, beforeReview.checksum, "Checking must not write.");
  await dialog.locator('[data-update-object="paper"][data-action="remove"]').waitFor();
  await dialog.locator('[data-update-object="automated"][data-action="add"]').waitFor();
  await dialog.locator('[data-update-object="automated"] summary').first().click();
  assert.match(
    await text(dialog.locator('[data-update-object="automated"]')),
    /Matched this saved source/,
  );
  const boxes: (string | null)[] = [];
  for (const state of ["current", "proposed", "difference"]) {
    await dialog.locator(`[data-comparison="${state}"]`).click();
    boxes.push(await dialog.locator(".view-update-picture svg").getAttribute("viewBox"));
  }
  assert.equal(new Set(boxes).size, 1, "Comparison states must share framing.");
  await ui.screenshot({ path: path.join(artifacts, "review-desktop.png") });
  await dismiss(dialog);
  assert.equal(
    (await read()).checksum,
    beforeReview.checksum,
    "Skip for now must leave all saved state unchanged.",
  );
  assert.equal(
    await viewport(),
    camera,
    "Opening and cancelling review must preserve the editor camera.",
  );

  phase = "durable-decisions-apply-undo";
  dialog = await openReview();
  await dialog.locator('[data-membership-object="paper"]').selectOption("keep");
  await dialog.locator('[data-membership-object="compliance"]').selectOption("exclude");
  assert(await dialog.getByTestId("view-update-apply").isDisabled());
  await check(dialog);
  await apply(dialog);
  await dismiss(dialog);
  await waitSaved();
  const applied = await read();
  const result = exactView(applied);
  assert(ids(result).includes("automated"));
  assert(ids(result).includes("paper"));
  assert(!ids(result).includes("compliance"));
  assert.equal(result.generation?.overrides.excludedEntityIds.includes("compliance"), true);
  assert.deepEqual(
    result.nodes[checkOccurrence.id],
    exactView(beforeReview).nodes[checkOccurrence.id],
  );
  assert.deepEqual(result.nodes["manual-check-note"], baseline.nodes["manual-check-note"]);
  assert.deepEqual(result.edges[checkEdge.id], exactView(beforeReview).edges[checkEdge.id]);
  assert.equal(Object.values(result.nodes).filter((value) => value.entityId === "check").length, 2);
  for (const item of Object.values(result.edges)) {
    assert(result.nodes[item.sourceOccurrenceId]);
    assert(result.nodes[item.targetOccurrenceId]);
  }
  assert.deepEqual(
    { entities: applied.document.entities, relationships: applied.document.relationships },
    semantics,
  );
  assert.equal(await viewport(), camera, "Applying preserves the editor camera.");
  await ui.locator("#undo-edit:not([disabled])").click();
  await waitModel((value) => !ids(exactView(value)).includes("automated"));
  await waitSaved();
  assert.deepEqual(
    exactView(await read()),
    exactView(beforeReview),
    "Undo must restore the exact reviewed view, including generation and geometry.",
  );
  await ui.locator("#redo-edit:not([disabled])").click();
  await waitModel((value) => ids(exactView(value)).includes("automated"));
  await waitSaved();
  assert.deepEqual(
    exactView(await read()),
    result,
    "Redo must replay the stored result without reevaluating sources.",
  );
  observations.reviewed = {
    nodes: Object.keys(result.nodes).length,
    edges: Object.keys(result.edges).length,
    exactUndoRedo: true,
    cameraPreserved: true,
  };

  phase = "saved-parameters-and-stale-plan";
  dialog = await openReview();
  const noChange = await read();
  assert.match(
    await text(dialog.getByTestId("view-update-counts")),
    /0 objects \+ 0 relationships added/,
  );
  await dialog.locator('[data-update-tab="sources"]').click();
  await dialog.getByRole("button", { name: "Adjust parameters…" }).click();
  const parameters = ui.locator("#view-prefill-dialog");
  await parameters.locator('[data-prefill-parameter="includeInformation"]').uncheck();
  await parameters.getByTestId("prefill-preview").click();
  await parameters.locator('[data-prefill-status="ready"]').waitFor();
  await parameters.getByRole("button", { name: "Review source changes" }).click();
  await parameters.waitFor({ state: "detached" });
  assert.equal(
    (await read()).checksum,
    noChange.checksum,
    "Adjusting saved parameters must stage source changes without saving.",
  );
  await dialog.locator('[data-update-tab="contents"]').click();
  await check(dialog);
  await dialog.locator('[data-update-object="order"][data-action="remove"]').waitFor();
  const concurrent = await change([
    { kind: "updateEntity", entityId: "order", label: "Customer order · updated elsewhere" },
  ]);
  await ui
    .locator("#revision")
    .filter({ hasText: `Revision ${concurrent.document.revision}` })
    .waitFor();
  await dialog.locator(':scope[data-review-state="stale"]').waitFor();
  assert(await dialog.getByTestId("view-update-apply").isDisabled());
  await check(dialog);
  await apply(dialog);
  await dismiss(dialog);
  await waitSaved();
  const parameterApplied = await read();
  assert.equal(ids(exactView(parameterApplied)).includes("order"), false);
  assert.equal(
    exactView(parameterApplied).sources?.[0]?.recipe?.parameters.includeInformation,
    false,
  );
  assert.equal(
    parameterApplied.document.entities.order?.label,
    "Customer order · updated elsewhere",
  );
  observations.savedParameters = {
    structured: true,
    stagedWithoutWrites: true,
    concurrentEditInvalidated: true,
  };

  phase = "batch-with-blocked-view";
  await menu("review-affected-views");
  dialog = review();
  await dialog.locator(':scope[data-review-state="ready"]').waitFor();
  assert.match(await text(dialog.getByTestId("view-update-status")), /needs attention/);
  await dialog.getByTestId("view-update-view").selectOption("saved-fallback");
  assert.match(await text(dialog.locator(".view-update-detail")), /Example source is unavailable/);
  const fallbackBefore = structuredClone(exactView(await read(), "saved-fallback"));
  await dialog.getByTestId("view-update-view").selectOption("second-flow");
  await apply(dialog);
  await dismiss(dialog);
  await waitSaved();
  const batched = await read();
  assert(ids(exactView(batched, "second-flow")).includes("automated"));
  assert.deepEqual(
    exactView(batched, "saved-fallback"),
    fallbackBefore,
    "A blocked view must remain exactly unchanged when other views apply.",
  );
  observations.batch = { readyApplied: true, blockedUnchanged: true };

  phase = "durable-history-mobile-and-reload";
  await open();
  dialog = await openReview();
  await dialog.locator('[data-update-tab="history"]').click();
  await dialog.getByRole("button", { name: "Inspect saved change" }).first().click();
  await dialog.getByRole("button", { name: "Undo this update" }).first().waitFor();
  assert.match(await text(dialog.locator(".view-update-detail")), /survives a browser reload/);
  await dialog.getByRole("button", { name: "Undo this update" }).first().click();
  await dialog
    .getByTestId("view-update-status")
    .filter({ hasText: "Saved update undone" })
    .waitFor();
  const reverted = await read();
  assert(
    ids(exactView(reverted)).includes("order"),
    "Durable receipt Undo restores the prior query membership after reload.",
  );
  assert.equal(exactView(reverted).sources?.[0]?.recipe?.parameters.includeInformation, true);
  assert.equal(
    reverted.document.entities.order?.label,
    "Customer order · updated elsewhere",
    "Durable receipt Undo preserves unrelated model edits.",
  );
  observations.history = {
    survivedReload: true,
    revertedExactView: true,
    unrelatedModelEditPreserved: true,
  };
  await check(dialog);
  await dialog.locator('[data-update-tab="contents"]').click();
  await ui.setViewportSize({ width: 390, height: 844 });
  await ui.screenshot({ path: path.join(artifacts, "review-mobile.png") });
  const overflow = await dialog.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  assert(
    overflow.scroll <= overflow.client + 1 && overflow.page <= overflow.viewport + 1,
    JSON.stringify(overflow),
  );
  await dismiss(dialog);
  await ui.setViewportSize({ width: 1440, height: 1000 });
  const persisted = await read();
  await open();
  assert.deepEqual(exactView(await read()), exactView(persisted));

  phase = "saved-view-after-source-failure";
  const fallbackChecksum = (await read()).checksum;
  await open("saved-fallback");
  assert.equal((await read()).checksum, fallbackChecksum);
  assert.match(await text(ui.locator("#view-update-indicator")), /attention/);
  assert.equal(
    (await ui.locator("#canvas-host [data-entity-id]").count()) > 0 ||
      (await ui.locator("#canvas-host svg").count()) > 0,
    true,
  );
  assert.doesNotMatch(await text(ui.locator("#canvas-status")), /could not load/);
  await ui.screenshot({ path: path.join(artifacts, "saved-view-fallback.png") });
  observations.failureRecovery = { savedMembershipAvailable: true, noWrite: true };
  assert.deepEqual(errors, [], `Browser errors: ${errors.join("\n")}`);
  assert.deepEqual(cspViolations, []);
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(`${JSON.stringify({ ok: true, artifacts, observations }, null, 2)}\n`);
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => {});
    await writeFile(path.join(artifacts, "failure.html"), await page.content()).catch(() => {});
  }
  process.stderr.write(`View evolution smoke failed during ${phase}: ${String(error)}\n`);
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
