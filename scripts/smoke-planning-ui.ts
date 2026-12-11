/** Real native-task Gantt/browser regression. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { parse as parseYaml } from "yaml";
import type { WorkingExportSync } from "#diagram/client/working-export.js";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import {
  planningAddNodeOperations,
  planningAttachTaskOperations,
} from "#diagram/planning-operations.js";
import { startServer } from "#diagram/server/api.js";
import { nativeId } from "../src/diagrams/dot-local/source-identities.ts";
import {
  type buildPlanningExport,
  buildPlanningModel,
} from "../src/subsystems/progress/planning/model.ts";
import { updateTask } from "../src/subsystems/progress/queue/mutations.ts";
import type { TaskCreateRequest } from "../src/subsystems/progress/queue/requests.ts";
import { completeWorkItem } from "../src/subsystems/progress/source.ts";
import { planningBrowserSources, seedPlanningBrowserModel } from "./planning-browser-fixture.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH.");
const artifacts =
  process.env.PLANNING_UI_ARTIFACTS ?? path.join(repository, ".tmp/planning-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "planning-browser-"));
let source: Awaited<ReturnType<typeof planningBrowserSources>> | undefined;
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "native fixture";
const errors: string[] = [],
  observations: Record<string, unknown> = {};

try {
  source = await planningBrowserSources(directory);
  const fixture = source;
  app = await startServer({
    ...fixture.host,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service,
    modelId = fixture.modelId;
  const trace: Record<string, unknown>[] = [];
  service.subscribe((id, snapshot) =>
    trace.push({
      event: "service-publish",
      at: Date.now(),
      id,
      checksum: snapshot.checksum,
      generation: snapshot.projectionGeneration,
    }),
  );
  const seeded = await seedPlanningBrowserModel(service, modelId, fixture.sourceIds);
  // Baseline for assertNativeUnchanged is the post-seed state: seeding
  // intentionally writes one native FS dependency (fixture-precedes).
  for (const [id, sourcePath] of fixture.paths)
    fixture.bytes.set(id, await readFile(sourcePath, "utf8"));
  const gateId = seeded.gateEntityId;
  const task0 = seeded.taskIds[0],
    task1 = seeded.taskIds[1],
    task2 = seeded.taskIds[2],
    unattached = seeded.taskIds.at(-1);
  assert(task0 && task1 && task2 && unattached);
  const model = () => service.getModel(modelId);
  const modelView = (snapshot: ModelSnapshot, id: string) => {
    const view = snapshot.document.views[id];
    assert(view, `Expected saved view ${id}`);
    return view;
  };
  const planning = (snapshot: ModelSnapshot, scopeId = "scope-release") =>
    buildPlanningModel(snapshot.document, service.getModelProfile(snapshot.document), { scopeId });
  const apply = async (operations: Operation[]) => {
    const before = await model();
    return service.apply(modelId, {
      expectedRevision: before.document.revision,
      expectedChecksum: before.checksum,
      operations,
    });
  };
  const waitModel = async (check: (snapshot: ModelSnapshot) => boolean) => {
    const end = Date.now() + 15_000;
    do {
      const next = await model();
      if (check(next)) return next;
      await Bun.sleep(30);
    } while (Date.now() < end);
    throw new Error(`Model did not settle during ${phase}.`);
  };
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  const ui = page;
  const network = await ui.context().newCDPSession(ui);
  await network.send("Network.enable");
  network.on("Network.eventSourceMessageReceived", (event) =>
    trace.push({ event: "sse", at: Date.now(), data: event.data }),
  );
  ui.on("request", (request) => {
    if (request.url().includes("/profile?"))
      trace.push({ event: "profile-request", at: Date.now(), url: request.url() });
  });
  ui.on("response", (response) => {
    if (response.url().includes("/profile?"))
      trace.push({ event: "profile-response", at: Date.now(), status: response.status() });
  });
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const row = (id: string) => ui.locator(`[data-planning-id="${id}"]`);
  const modal = ui.locator(".planning-dialog[open]");
  const inline = ui.locator(".planning-inline");
  const scope = async (id: string) => {
    await ui.getByLabel("Planning scope", { exact: true }).selectOption(id);
    await ui.waitForFunction(
      (id) =>
        document.querySelector(".planning-heading select") instanceof HTMLSelectElement &&
        (document.querySelector(".planning-heading select") as HTMLSelectElement).value === id,
      id,
    );
    await row(id).waitFor();
  };
  const selectRow = async (id: string, column = 0) => {
    const currentScope = await ui.getByLabel("Planning scope", { exact: true }).inputValue();
    const index = planning(await model(), currentScope).rows.findIndex((item) => item.id === id);
    assert(index >= 0, `Row ${id} is in the active scope`);
    await ui.locator(".planning-viewport").evaluate((element, index) => {
      element.scrollTop = index * 46;
    }, index);
    await row(id).waitFor();
    await row(id).locator(`[data-column="${column}"]`).focus();
    await ui.waitForFunction(
      (id) =>
        document.querySelector(`[data-planning-id="${id}"]`)?.getAttribute("aria-selected") ===
        "true",
      id,
    );
    await ui.waitForFunction(
      () =>
        [...document.querySelectorAll<HTMLButtonElement>(".planning-tools button")].find((button) =>
          button.textContent?.startsWith("Edit "),
        )?.disabled === false,
    );
  };
  const saveDialog = async () => {
    await modal.getByRole("button", { name: "Save", exact: true }).click();
    await modal.waitFor({ state: "hidden" });
    await ui.waitForFunction(
      () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
    );
  };
  const saveInline = async () => {
    await inline.getByRole("button", { name: "Save", exact: true }).click();
    await inline.waitFor({ state: "hidden" });
    await ui.waitForFunction(
      () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
    );
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  const assertNativeUnchanged = async () => {
    for (const [id, before] of fixture.bytes) {
      const sourcePath = fixture.paths.get(id);
      assert(sourcePath);
      assert.equal(
        await readFile(sourcePath, "utf8"),
        before,
        `Planning must not rewrite native task ${id}`,
      );
    }
  };

  phase = "Gantt startup, bounded DOM and accessible grid";
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.getByRole("treegrid", { name: "Planning schedule", exact: true }).waitFor();
  await scope("scope-release");
  const initial = planning(await model());
  assert.equal(
    await ui.getByRole("treegrid").getAttribute("aria-rowcount"),
    String(initial.rows.length + 1),
  );
  assert(
    (await ui.locator("[data-planning-id]").count()) < initial.rows.length,
    "Rows are virtualized.",
  );
  assert.equal(await ui.locator('.planning-row [tabindex="0"]').count(), 1);
  assert.equal(await ui.locator("#layout-view").isVisible(), false);
  assert.equal(
    initial.rows.find((item) => item.id === gateId)?.gate?.accepted,
    0,
    "Task status and reached milestone do not auto-accept inputs.",
  );
  await screenshot("planning-desktop");
  observations.initial = {
    scopeRows: initial.rows.length,
    renderedRows: await ui.locator("[data-planning-id]").count(),
    tasks: initial.summary.tasks,
    unscheduled: initial.summary.unscheduled,
  };

  phase = "collapse and page navigation do not change scoped totals";
  await selectRow("scope-release");
  const beforeCollapse = await model();
  await ui.keyboard.press("Space");
  assert.equal(await ui.getByRole("treegrid").getAttribute("aria-rowcount"), "2");
  assert((await ui.locator(".planning-summary").textContent())?.includes("41 tasks"));
  await ui.keyboard.press("Space");
  await ui.keyboard.press("PageDown");
  assert.notEqual(
    await ui.evaluate(
      () => document.activeElement?.closest<HTMLElement>("[data-planning-id]")?.dataset.planningId,
    ),
    "scope-release",
  );
  await ui.keyboard.press("PageUp");
  assert.equal(
    await ui.evaluate(
      () => document.activeElement?.closest<HTMLElement>("[data-planning-id]")?.dataset.planningId,
    ),
    "scope-release",
  );
  assert.equal((await model()).checksum, beforeCollapse.checksum);
  await selectRow("phase-discovery");
  await ui.keyboard.press("Insert");
  await ui.getByRole("dialog", { name: "Create phase", exact: true }).waitFor();
  await ui.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });

  phase = "grid keyboard navigation and field edit semantics";
  await selectRow(task0, 1);
  await ui.keyboard.press("ArrowRight");
  assert.equal(
    await row(task0)
      .locator('[data-column="2"]')
      .evaluate((element) => element === document.activeElement),
    true,
  );
  await ui.keyboard.press("F2");
  await inline.waitFor();
  const beforeInvalid = await model();
  await inline.getByLabel("Planned start", { exact: true }).fill("10.12.2026");
  await inline.getByLabel("Planned finish", { exact: true }).fill("01.12.2026");
  await inline.getByRole("button", { name: "Save", exact: true }).click();
  assert(await inline.isVisible());
  assert.equal((await model()).checksum, beforeInvalid.checksum);
  await inline.getByLabel("Planned start", { exact: true }).fill("02.12.2026");
  await inline.getByLabel("Planned finish", { exact: true }).fill("03.12.2026");
  await saveInline();
  const scheduled = planning(await model()).rows.find((item) => item.id === task0);
  assert(scheduled);
  assert.deepEqual([scheduled.startDate, scheduled.finishDate], ["2026-12-02", "2026-12-03"]);
  assert.deepEqual(
    planning(await model())
      .rows.filter((item) => item.id === task1)
      .map((item) => [item.startDate, item.finishDate]),
    [["2026-12-03", "2026-12-04"]],
    "Dependencies do not silently reschedule successors.",
  );
  await assertNativeUnchanged();
  await selectRow(task0, 1);
  await ui.keyboard.press("Enter");
  const beforeNoOp = await model();
  await saveInline();
  assert.equal((await model()).checksum, beforeNoOp.checksum);
  await selectRow(task0, 1);
  await ui.keyboard.press("F2");
  await inline.getByLabel("Planned start", { exact: true }).fill("01.01.2027");
  await ui.keyboard.press("Escape");
  assert.equal((await model()).checksum, beforeNoOp.checksum);
  await ui.waitForFunction(
    () => (document.querySelector("#undo-edit") as HTMLButtonElement)?.disabled === false,
  );
  await selectRow(task0, 1);
  await ui.keyboard.press("Control+z");
  await waitModel(
    (value) => planning(value).rows.find((item) => item.id === task0)?.startDate === "2026-12-01",
  );
  await ui.waitForFunction(
    () => (document.querySelector("#redo-edit") as HTMLButtonElement)?.disabled === false,
  );
  await selectRow(task0, 1);
  await ui.keyboard.press("Control+Shift+z");
  await waitModel(
    (value) => planning(value).rows.find((item) => item.id === task0)?.startDate === "2026-12-02",
  );
  observations.schedule = {
    invalidRejected: true,
    inclusiveDates: true,
    noOpNoWrite: true,
    escapeNoWrite: true,
    sourceBytesPreserved: true,
    undoRedo: true,
  };

  phase = "existing-task picker, move and remove grouping";
  await selectRow("phase-discovery");
  await ui.getByRole("button", { name: "Add existing task", exact: true }).click();
  await modal.getByLabel("Task", { exact: true }).selectOption(unattached);
  await modal.getByRole("button", { name: "Add task", exact: true }).click();
  await modal.waitFor({ state: "hidden" });
  await waitModel((value) => planning(value).rows.some((item) => item.id === unattached));
  await selectRow(unattached);
  await ui.getByRole("button", { name: "Move…", exact: true }).click();
  await modal.getByLabel("Planning parent", { exact: true }).selectOption("phase-delivery");
  await saveDialog();
  assert.equal(
    planning(await model()).rows.find((item) => item.id === unattached)?.parentId,
    "phase-delivery",
  );
  await selectRow(unattached);
  await ui.getByRole("button", { name: "Remove from scope", exact: true }).click();
  await modal.getByRole("button", { name: "Remove grouping", exact: true }).click();
  await modal.waitFor({ state: "hidden" });
  const removed = await waitModel(
    (value) => !planning(value).rows.some((item) => item.id === unattached),
  );
  assert(removed.document.entities[unattached]);
  assert(!planning(removed).rows.some((item) => item.id === unattached));
  await assertNativeUnchanged();
  observations.membership = {
    existingTaskIdentity: true,
    moveGroupingOnly: true,
    removePreservesTask: true,
  };

  phase = "Delete removes only native-task placements from this view without waiting for sync";
  await scope("scope-release");
  await selectRow(task0);
  await ui.waitForFunction(
    () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
  );
  const beforeViewRemoval = await model();
  const taskOccurrences = Object.values(modelView(beforeViewRemoval, "main").nodes)
    .filter((node) => node.entityId === task0)
    .map((node) => node.id)
    .sort();
  let releaseViewRemoval!: () => void;
  const viewRemovalGate = new Promise<void>((resolve) => {
    releaseViewRemoval = resolve;
  });
  const viewRemovalRequest = ui.waitForRequest(
    (request) =>
      request.url().endsWith(`/api/models/${modelId}/changes`) && request.method() === "POST",
  );
  await ui.route(
    "**/api/models/*/changes",
    async (route) => {
      const body = route.request().postDataJSON() as { operations: Operation[] };
      assert(
        body.operations.every(
          (operation) => operation.kind === "removeOccurrence" && operation.viewId === "main",
        ),
      );
      assert.deepEqual(
        body.operations
          .flatMap((operation) =>
            operation.kind === "removeOccurrence" ? [operation.occurrenceId] : [],
          )
          .sort(),
        taskOccurrences,
      );
      await viewRemovalGate;
      await route.continue();
    },
    { times: 1 },
  );
  await ui.keyboard.press("Delete");
  await viewRemovalRequest;
  await row(task0).waitFor({ state: "hidden" });
  assert.equal(await modal.count(), 0, "Plain Delete requires no global-deletion confirmation.");
  const heldViewRemoval = await model();
  assert(taskOccurrences.every((id) => modelView(heldViewRemoval, "main").nodes[id]));
  await row("phase-delivery").locator('[data-column="0"]').focus();
  releaseViewRemoval();
  const viewRemoved = await waitModel(
    (value) =>
      !Object.values(modelView(value, "main").nodes).some((node) => node.entityId === task0),
  );
  assert.deepEqual(viewRemoved.document.entities, beforeViewRemoval.document.entities);
  assert.deepEqual(viewRemoved.document.relationships, beforeViewRemoval.document.relationships);
  assert.deepEqual(viewRemoved.document.views.graph, beforeViewRemoval.document.views.graph);
  assert.equal(await row("phase-delivery").getAttribute("aria-selected"), "true");
  await scope("scope-followup");
  assert.equal(
    await row(task0).count(),
    0,
    "A task hidden from this view is hidden in every scope presentation in this same view.",
  );
  assert(planning(viewRemoved, "scope-followup").rows.some((item) => item.id === task0));
  await scope("scope-release");
  await selectRow("scope-release");
  await ui.keyboard.press("Control+z");
  await waitModel((value) => taskOccurrences.every((id) => modelView(value, "main").nodes[id]));
  await row(task0).waitFor();
  await assertNativeUnchanged();
  observations.viewOnlyDelete = {
    immediateWhileRequestHeld: true,
    noConfirmation: true,
    canonicalObjectsAndEdgesPreserved: true,
    nativeSourceAndSchedulePreserved: true,
    otherViewPreserved: true,
    sharedScopesRespectViewPlacements: true,
    laterSelectionPreserved: true,
    undoRestoresPlacements: true,
  };

  phase = "removing a collapsed phase placement preserves its included child rows";
  await selectRow("phase-discovery");
  if ((await row("phase-discovery").getAttribute("aria-expanded")) === "true")
    await ui.keyboard.press("Space");
  await row(task0).waitFor({ state: "hidden" });
  const beforePhasePlacement = await model();
  await ui.keyboard.press("Delete");
  await row("phase-discovery").waitFor({ state: "hidden" });
  await row(task0).waitFor();
  const phasePlacementRemoved = await waitModel(
    (value) =>
      !Object.values(modelView(value, "main").nodes).some(
        (node) => node.entityId === "phase-discovery",
      ),
  );
  assert.deepEqual(
    phasePlacementRemoved.document.relationships,
    beforePhasePlacement.document.relationships,
  );
  assert(phasePlacementRemoved.document.entities["phase-discovery"]);
  assert(
    Object.values(modelView(phasePlacementRemoved, "graph").nodes).some(
      (node) => node.entityId === "phase-discovery",
    ),
  );
  await ui.keyboard.press("Control+z");
  await waitModel((value) =>
    Object.values(modelView(value, "main").nodes).some(
      (node) => node.entityId === "phase-discovery",
    ),
  );
  await selectRow("phase-discovery");
  if ((await row("phase-discovery").getAttribute("aria-expanded")) === "false")
    await ui.keyboard.press("Space");
  await row(task0).waitFor();
  observations.phaseViewRemoval = {
    phaseObjectAndGroupingPreserved: true,
    collapsedChildrenRemainVisible: true,
    otherViewPreserved: true,
  };

  phase = "Shift Delete explains native source ownership without changing task data";
  await selectRow(task0);
  const beforeNativeDelete = await model();
  await ui.keyboard.press("Shift+Delete");
  await modal.getByRole("button", { name: "Open task in Sources", exact: true }).waitFor();
  assert.equal(
    await modal.getByRole("button", { name: "Delete everywhere", exact: true }).count(),
    0,
  );
  await modal.getByRole("button", { name: "Close", exact: true }).click();
  assert.equal((await model()).checksum, beforeNativeDelete.checksum);
  await assertNativeUnchanged();
  observations.nativeGlobalDelete = {
    sourceOwnershipExplained: true,
    openSourcesAction: true,
    noDiagramOrSourceWrites: true,
  };

  phase = "held phase removal hides scoped descendants while preserving canonical tasks";
  await selectRow("phase-discovery");
  await ui.getByRole("button", { name: "Remove from scope", exact: true }).click();
  let releaseRemoval!: () => void, observedRemoval!: () => void;
  const removalGate = new Promise<void>((resolve) => {
    releaseRemoval = resolve;
  });
  const removalSeen = new Promise<void>((resolve) => {
    observedRemoval = resolve;
  });
  await ui.route(
    "**/api/models/*/changes",
    async (route) => {
      assert.equal(route.request().method(), "POST");
      const body = route.request().postDataJSON() as { operations: Operation[] };
      assert.deepEqual(body.operations, [
        { kind: "deleteRelationship", relationshipId: "contains-discovery" },
      ]);
      observedRemoval();
      await removalGate;
      await route.continue();
    },
    { times: 1 },
  );
  await modal.getByRole("button", { name: "Remove grouping", exact: true }).click();
  let removalTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      removalSeen,
      new Promise<never>((_, reject) => {
        removalTimer = setTimeout(
          () => reject(new Error("Planning removal was not submitted.")),
          15000,
        );
      }),
    ]);
  } finally {
    clearTimeout(removalTimer);
  }
  await modal.waitFor({ state: "hidden" });
  await row("phase-discovery").waitFor({ state: "hidden" });
  await row(task0).waitFor({ state: "hidden" });
  assert.equal(
    await row("scope-release").getAttribute("aria-selected"),
    "true",
    "Pending removal focuses the surviving scope.",
  );
  const heldRemoval = await model();
  assert(heldRemoval.document.relationships["contains-discovery"]);
  assert(heldRemoval.document.entities[task0]);
  await row("phase-delivery").locator('[data-column="0"]').focus();
  releaseRemoval();
  const removedPhase = await waitModel(
    (value) => !value.document.relationships["contains-discovery"],
  );
  await row("phase-discovery").waitFor({ state: "detached" });
  assert(
    removedPhase.document.entities["phase-discovery"] && removedPhase.document.entities[task0],
  );
  assert.equal(
    await row("phase-delivery").getAttribute("aria-selected"),
    "true",
    "The receipt must preserve navigation made during the request.",
  );
  await assertNativeUnchanged();
  await ui.waitForFunction(
    () => !(document.querySelector("#undo-edit") as HTMLButtonElement)?.disabled,
  );
  await row("phase-delivery").locator('[data-column="0"]').focus();
  await ui.keyboard.press("Control+z");
  await waitModel((value) => !!value.document.relationships["contains-discovery"]);
  await row("phase-discovery").waitFor();
  observations.pendingRemoval = {
    dialogNonblocking: true,
    scopedBranchHidden: true,
    sourceTaskPreserved: true,
    parentFocus: true,
    laterSelectionPreserved: true,
    undoRestoresGrouping: true,
  };

  phase = "milestone title and event date";
  await selectRow("phase-discovery");
  await ui.getByRole("button", { name: "+ Milestone", exact: true }).click();
  await modal.getByLabel("Planning title", { exact: true }).fill("Review cutover");
  await modal.getByLabel("Milestone date", { exact: true }).fill("11.12.2026");
  await saveDialog();
  const withMilestone = await waitModel((value) =>
    Object.values(value.document.entities).some((entity) => entity.label === "Review cutover"),
  );
  const milestone = Object.values(withMilestone.document.entities).find(
    (entity) => entity.label === "Review cutover",
  );
  assert(milestone);
  await selectRow(milestone.id, 1);
  await row(milestone.id).locator('[data-column="1"]').dblclick();
  await inline.getByLabel("Event date", { exact: true }).fill("12.12.2026");
  await ui.keyboard.press("Enter");
  await inline.waitFor({ state: "hidden" });
  await waitModel(
    (value) => value.document.entities[milestone.id]?.properties.date === "2026-12-12",
  );

  phase = "pointer date proposal and durable save";
  await selectRow(milestone.id, 3);
  const bar = row(milestone.id).locator(".planning-bar");
  const barBounds = await bar.boundingBox();
  assert(barBounds);
  const dayWidth = await ui
    .locator(".planning-editor")
    .evaluate((element) =>
      Number.parseFloat((element as HTMLElement).style.getPropertyValue("--planning-day-width")),
    );
  const beforeDrag = await model();
  await ui.mouse.move(barBounds.x + barBounds.width / 2, barBounds.y + barBounds.height / 2);
  await ui.mouse.down();
  await ui.mouse.move(
    barBounds.x + barBounds.width / 2 + dayWidth * 2,
    barBounds.y + barBounds.height / 2,
    { steps: 5 },
  );
  await ui.mouse.up();
  await inline.waitFor();
  assert.equal(await inline.getByLabel("Event date", { exact: true }).inputValue(), "14.12.2026");
  assert.equal(
    (await model()).checksum,
    beforeDrag.checksum,
    "Dragging proposes a date; Save is the canonical commit.",
  );
  await saveInline();
  assert.equal((await model()).document.entities[milestone.id]?.properties.date, "2026-12-14");
  observations.pointer = { dateProposal: true, explicitSave: true };

  phase = "typed calendar dependency";
  await selectRow(task0);
  await ui.getByRole("button", { name: "Dependency…", exact: true }).click();
  await modal.getByLabel("Predecessor or gate", { exact: true }).selectOption(task0);
  await modal.getByLabel("Successor or input", { exact: true }).selectOption(task2);
  await modal.getByLabel("Dependency type", { exact: true }).selectOption("SS");
  await modal.getByLabel("Lag in calendar days", { exact: true }).fill("-1");
  await saveDialog();
  assert(
    planning(await model()).links.some(
      (edge) =>
        edge.sourceId === task0 &&
        edge.targetId === task2 &&
        edge.dependency === "SS" &&
        edge.lagDays === -1,
    ),
  );
  await ui.getByLabel("Show dependency arrows", { exact: true }).check();
  await ui.waitForFunction(
    () => document.querySelectorAll(".planning-dependencies path").length > 0,
  );
  observations.dependency = { type: "SS", lagCalendarDays: -1, visibleArrows: true };

  phase = "explicit readiness decisions and pinned evidence";
  const decide = async (targetLabel: string) => {
    await selectRow(gateId);
    await ui.getByRole("button", { name: "Prerequisites…", exact: true }).click();
    await modal
      .locator(".planning-gate-input")
      .filter({ hasText: targetLabel })
      .getByRole("button", { name: "Review decision", exact: true })
      .click();
    await modal.getByLabel("Readiness decision", { exact: true }).selectOption("accepted");
    await modal
      .getByLabel("Evidence or reason", { exact: true })
      .fill(`Verified evidence for ${targetLabel}`);
    await saveDialog();
  };
  await decide("API contract tests");
  assert.equal(planning(await model()).rows.find((item) => item.id === gateId)?.gate?.accepted, 1);
  await decide("Consumer acceptance");
  assert.equal(
    planning(await model()).rows.find((item) => item.id === gateId)?.gate?.state,
    "satisfied",
  );
  await assertNativeUnchanged();
  const firstSourceId = fixture.sourceIds[0];
  assert(firstSourceId);
  const oldSource = completeWorkItem(await fixture.framework.get("work_item", firstSourceId));
  trace.push({ event: "external-task-change", at: Date.now() });
  let publishedExternal: ModelSnapshot | undefined;
  const stopExternalObservation = service.subscribe((id, value) => {
    if (
      id === modelId &&
      planning(value)
        .rows.find((item) => item.id === gateId)
        ?.gate?.clauses.some((clause) => clause.state === "stale")
    )
      publishedExternal = value;
  });
  await updateTask(fixture.framework, {
    requestId: "planning-smoke-external-task-change",
    id: oldSource.object.id,
    expectedChecksum: oldSource.checksum,
    title: "API contract tests revised",
    note: "Clarify the accepted task outcome",
  });
  const publicationDeadline = Date.now() + 15_000;
  while (!publishedExternal && Date.now() < publicationDeadline) await Bun.sleep(30);
  stopExternalObservation();
  await writeFile(path.join(artifacts, "source-change-trace.json"), JSON.stringify(trace, null, 2));
  assert(
    publishedExternal,
    "The native watcher publishes the changed source without a forced read or reconcile.",
  );
  const stale = await waitModel(
    (value) =>
      planning(value)
        .rows.find((item) => item.id === gateId)
        ?.gate?.clauses.some((clause) => clause.state === "stale") === true,
  );
  assert.equal(planning(stale).rows.find((item) => item.id === gateId)?.gate?.accepted, 1);
  const oldSourcePath = fixture.paths.get(oldSource.object.id);
  assert(oldSourcePath);
  fixture.bytes.set(oldSource.object.id, await readFile(oldSourcePath, "utf8"));
  await selectRow(gateId);
  await ui.getByRole("button", { name: "Prerequisites…", exact: true }).click();
  try {
    await modal.locator(".planning-gate-state.is-stale").waitFor();
  } finally {
    await writeFile(
      path.join(artifacts, "source-change-trace.json"),
      JSON.stringify(trace, null, 2),
    );
  }
  await screenshot("planning-readiness");
  await modal.getByRole("button", { name: "Close", exact: true }).click();
  observations.readiness = {
    noAutomaticAcceptance: true,
    evidencePinned: true,
    satisfiedWhenExplicit: true,
    changedSourceStalesDecision: true,
  };

  phase = "same task window reused in another scope";
  await scope("scope-followup");
  await selectRow(task0, 2);
  await ui.keyboard.press("F2");
  await inline.getByLabel("Planned finish", { exact: true }).fill("04.12.2026");
  await saveInline();
  const shared = await model();
  assert.equal(shared.document.relationships["schedule-task-0"]?.sourceId, "scope-release");
  assert.equal(planning(shared).rows.find((item) => item.id === task0)?.finishDate, "2026-12-04");
  await scope("scope-release");
  await assertNativeUnchanged();
  observations.sharedSchedule = { oneCanonicalWindow: true, owningScopePreserved: true };

  phase = "include externally added scope members";
  const base = await model();
  await apply(
    planningAddNodeOperations(base.document, service.getModelProfile(base.document), {
      id: "external-planning-milestone",
      kind: "milestone",
      label: "Externally added review",
      parentId: "phase-discovery",
      relationshipId: "contains-external-review",
      properties: { date: "2026-12-15" },
    }),
  );
  await ui.getByRole("button", { name: /^Include scope \(/ }).waitFor();
  assert.equal(await row("external-planning-milestone").count(), 0);
  await ui.getByRole("button", { name: /^Include scope \(/ }).click();
  await waitModel((value) =>
    Object.values(value.document.views.main?.nodes ?? {}).some(
      (node) => node.entityId === "external-planning-milestone",
    ),
  );
  await selectRow("external-planning-milestone");
  observations.savedMembership = { externalMemberHiddenUntilIncluded: true };

  phase = "task details use the canonical Sources editor";
  await selectRow(task0);
  await ui.getByRole("button", { name: "Task details ↗", exact: true }).click();
  await ui.locator("#source-editor[open]").waitFor();
  assert((await ui.locator("#source-editor-title").textContent())?.includes("Work item"));
  await ui.locator("#close-source-editor").click();
  await assertNativeUnchanged();
  observations.taskEditor = { nativeSourceEditor: true };

  if (process.env.PLANNING_SKIP_TASK_CREATE !== "1") {
    phase = "canonical task creation and membership";
    await selectRow("phase-discovery");
    await ui.getByRole("button", { name: "Add existing task", exact: true }).click();
    await modal.getByRole("button", { name: "Create task in Sources ↗", exact: true }).click();
    const create = ui.getByRole("dialog", { name: "Create canonical task", exact: true });
    await create.waitFor();
    await create.getByLabel("Task title", { exact: true }).fill("Browser-created canonical task");
    await create
      .getByLabel("Task description / outcome", { exact: true })
      .fill("Verify that planning references one native queued task.");
    await create
      .getByLabel("Definition of done (optional)", { exact: true })
      .fill("One canonical source and one scope membership");
    await create.getByLabel("Task owner (optional)", { exact: true }).fill("browser-owner");
    const pattern = "**/planning/tasks";
    let release!: () => void,
      finishRoute!: () => void,
      received!: (request: TaskCreateRequest) => void;
    let released = false,
      intercepted = false;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const routeFinished = new Promise<void>((resolve) => {
      finishRoute = resolve;
    });
    const requestReceived = new Promise<TaskCreateRequest>((resolve) => {
      received = resolve;
    });
    const releaseOnce = () => {
      if (!released) {
        released = true;
        release();
      }
    };
    await ui.route(pattern, async (route) => {
      intercepted = true;
      received(route.request().postDataJSON() as TaskCreateRequest);
      await held;
      try {
        await route.continue();
      } finally {
        finishRoute();
      }
    });
    let pendingTaskId: string | undefined;
    try {
      await create.getByRole("button", { name: "Create task", exact: true }).click();
      const request = await Promise.race([
        requestReceived,
        Bun.sleep(15_000).then(() => {
          throw new Error("Native task request was not dispatched.");
        }),
      ]);
      assert(request.name, "The native request reserves a stable task identity.");
      pendingTaskId = nativeId("work_item", request.name.toLowerCase());
      await create.waitFor({ state: "hidden" });
      await row(pendingTaskId).waitFor();
      assert(
        ["queued", "sending"].includes(
          (await row(pendingTaskId).getAttribute("data-sync-state")) ?? "",
        ),
        "The task appears immediately with its pending mark.",
      );
      assert(
        !(await model()).document.entities[pendingTaskId],
        "The task and grouping render before the native write starts.",
      );
      await row(pendingTaskId).locator('[data-column="1"]').focus();
      await ui.keyboard.press("F2");
      await inline.getByLabel("Planned start", { exact: true }).fill("16.12.2026");
      await inline.getByLabel("Planned finish", { exact: true }).fill("18.12.2026");
      await inline.getByRole("button", { name: "Save", exact: true }).click();
      await inline.waitFor({ state: "hidden" });
      assert.equal(
        await row(pendingTaskId).locator('[data-column="1"]').textContent(),
        "2026-12-16",
      );
      assert.equal(
        await row(pendingTaskId).locator('[data-column="2"]').textContent(),
        "2026-12-18",
      );
      const confirmedBeforeExport = await model();
      assert(
        !confirmedBeforeExport.document.entities[pendingTaskId],
        "A dependent schedule can be edited before task confirmation.",
      );
      const pendingExports: Record<
        string,
        ReturnType<typeof buildPlanningExport> & { sync?: WorkingExportSync }
      > = {};
      for (const format of ["json", "yaml"]) {
        const pendingDownload = ui.waitForEvent("download");
        await ui.getByRole("button", { name: `${format.toUpperCase()} ↓`, exact: true }).click();
        const download = await pendingDownload,
          exportFile = path.join(artifacts, `pending-planning.${format}`);
        await download.saveAs(exportFile);
        const source = await readFile(exportFile, "utf8");
        pendingExports[format] = format === "json" ? JSON.parse(source) : parseYaml(source);
      }
      assert.deepEqual(pendingExports.json, pendingExports.yaml);
      const pendingExport = pendingExports.json;
      assert(pendingExport);
      assert(pendingExport.nodes.some((value) => value.id === pendingTaskId));
      assert(
        pendingExport.rows.some(
          (value) =>
            value.id === pendingTaskId &&
            value.startDate === "2026-12-16" &&
            value.finishDate === "2026-12-18",
        ),
      );
      assert(pendingExport.sync);
      assert.equal(pendingExport.sync.status, "pending");
      assert.equal(pendingExport.sync.pendingChangeCount, 3);
      assert.equal(pendingExport.sync.checksumScope, "last-confirmed-model");
      assert.equal(pendingExport.model.checksum, confirmedBeforeExport.checksum);
      releaseOnce();
    } finally {
      releaseOnce();
      if (intercepted) await routeFinished;
      await ui.unroute(pattern);
    }
    const created = await waitModel((value) =>
      planning(value).rows.some(
        (item) =>
          item.label === "Browser-created canonical task" &&
          item.startDate === "2026-12-16" &&
          item.finishDate === "2026-12-18",
      ),
    );
    const newTask = planning(created).rows.find(
      (item) => item.label === "Browser-created canonical task",
    );
    assert(newTask?.task);
    assert.equal(
      newTask.id,
      pendingTaskId,
      "The canonical receipt keeps the optimistic task identity.",
    );
    assert.equal(newTask.parentId, "phase-discovery");
    assert.equal(newTask.task.queueId, "planning-queue");
    const native = completeWorkItem(
      await fixture.framework.get("work_item", newTask.task.sourceId),
    );
    assert(native.object.task);
    assert.equal(native.object.task.queueId, "planning-queue");
    assert.equal(native.object.title, "Browser-created canonical task");
    assert.equal(
      native.object.description,
      "Verify that planning references one native queued task.",
    );
    assert.equal(native.object.owner, "browser-owner");
    assert.equal(native.object.status, "planned");
    assert.equal(
      native.object.relations.parent,
      null,
      "Planning membership never reparents the native task.",
    );
    assert.equal(native.object.task.deadline, null);
    assert.deepEqual(native.object.acceptance, ["One canonical source and one scope membership"]);
    observations.taskCreation = {
      canonicalSource: true,
      attachedToSelectedPhase: true,
      visibleBeforeNativeWrite: true,
      scheduledBeforeNativeConfirmation: true,
      exportedBeforeNativeConfirmation: true,
      pendingExportMetadata: true,
    };
  }

  phase = "equivalent scope exports and ordinary graph identities";
  const exports: Record<string, unknown> = {};
  for (const format of ["json", "yaml"]) {
    const pending = ui.waitForEvent("download");
    await ui.getByRole("button", { name: `${format.toUpperCase()} ↓`, exact: true }).click();
    const download = await pending,
      filename = path.join(artifacts, download.suggestedFilename());
    await download.saveAs(filename);
    const source = await readFile(filename, "utf8");
    exports[format] = format === "json" ? JSON.parse(source) : parseYaml(source);
  }
  assert.deepEqual(exports.json, exports.yaml);
  const beforeGraph = await model();
  await ui.getByRole("button", { name: "All model ↗", exact: true }).click();
  await ui.locator(`[data-node-id="node:${task0}"]`).waitFor();
  assert.equal((await model()).checksum, beforeGraph.checksum);
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.getByRole("treegrid").waitFor();
  await scope("scope-release");
  observations.exports = { jsonYamlEquivalent: true, sharedGraphIdentity: true };

  phase = "shared Find across scopes";
  await selectRow("scope-release");
  await ui.keyboard.press("Control+f");
  assert.equal(
    await ui.locator("#find-query").evaluate((element) => element === document.activeElement),
    true,
  );
  const findRow = async (query: string, expectedId: string, expectedScope: string) => {
    await ui.locator("#find-query").fill(query);
    await ui.waitForFunction(
      () => (document.querySelector("#find-next") as HTMLButtonElement)?.disabled === false,
    );
    await ui.locator("#find-next").click();
    await ui.waitForFunction(
      ({ id, scope }) =>
        document.querySelector(`[data-planning-id="${id}"]`)?.getAttribute("aria-selected") ===
          "true" &&
        (document.querySelector(".planning-heading select") as HTMLSelectElement)?.value === scope,
      { id: expectedId, scope: expectedScope },
    );
    await ui.locator("#find-clear").click();
  };
  await findRow("Follow-up scope", "scope-followup", "scope-followup");
  await findRow("API contract tests revised", task0, "scope-followup");
  await findRow("Schema migration", task1, "scope-release");
  observations.find = { shortcut: true, switchesScope: true, sharedTaskKeepsCurrentScope: true };

  phase =
    "Shift Delete cancels or deletes a planning phase everywhere while preserving shared tasks";
  const beforeGlobalFixture = await model();
  const deletionPhase = "delete-review-phase";
  await apply(
    planningAddNodeOperations(
      beforeGlobalFixture.document,
      service.getModelProfile(beforeGlobalFixture.document),
      {
        id: deletionPhase,
        kind: "phase",
        label: "Delete review phase",
        parentId: "scope-followup",
        relationshipId: "delete-review-parent",
        viewId: "main",
      },
    ),
  );
  const withDeletionPhase = await model();
  await apply(
    planningAttachTaskOperations(
      withDeletionPhase.document,
      service.getModelProfile(withDeletionPhase.document),
      {
        taskId: task1,
        parentId: deletionPhase,
        relationshipId: "delete-review-child",
        viewId: "main",
      },
    ),
  );
  const withSharedTask = await model();
  const planningViewType = modelView(withSharedTask, "main").viewTypeId;
  assert(planningViewType);
  await apply([
    {
      kind: "createView",
      viewId: "delete-review",
      name: "Deletion review",
      viewTypeId: planningViewType,
    },
    {
      kind: "includeObjects",
      viewId: "delete-review",
      entityIds: ["scope-followup", deletionPhase, task1],
      includeRelations: true,
    },
    { kind: "includeObjects", viewId: "graph", entityIds: [deletionPhase], includeRelations: true },
  ]);
  await scope("scope-followup");
  await selectRow(deletionPhase);
  const beforeGlobalDelete = await model();
  await ui.keyboard.press("Alt+Delete");
  await row(deletionPhase)
    .locator('[data-column="0"]')
    .evaluate((element) =>
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Delete", repeat: true, bubbles: true }),
      ),
    );
  assert.equal(await modal.count(), 0);
  assert.equal((await model()).checksum, beforeGlobalDelete.checksum);
  await ui.keyboard.press("Shift+Delete");
  await modal.getByRole("button", { name: "Delete everywhere", exact: true }).waitFor();
  assert.match((await modal.textContent()) ?? "", /Tasks and other planning objects.*will remain/);
  assert.equal(
    (await model()).checksum,
    beforeGlobalDelete.checksum,
    "Opening confirmation must not delete anything.",
  );
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal((await model()).checksum, beforeGlobalDelete.checksum);
  await selectRow(deletionPhase);
  await ui.keyboard.press("Shift+Delete");
  await modal.getByRole("button", { name: "Delete everywhere", exact: true }).click();
  await modal.waitFor({ state: "hidden" });
  await row(deletionPhase).waitFor({ state: "hidden" });
  const globallyDeleted = await waitModel((value) => !value.document.entities[deletionPhase]);
  assert(globallyDeleted.document.entities[task1]);
  assert.deepEqual(
    globallyDeleted.document.relationships["schedule-task-1"],
    beforeGlobalDelete.document.relationships["schedule-task-1"],
  );
  assert(globallyDeleted.document.relationships["contains-task-1"]);
  assert(
    !globallyDeleted.document.relationships["delete-review-parent"] &&
      !globallyDeleted.document.relationships["delete-review-child"],
  );
  for (const view of Object.values(globallyDeleted.document.views))
    assert(!Object.values(view.nodes).some((node) => node.entityId === deletionPhase));
  assert(
    Object.values(modelView(globallyDeleted, "graph").nodes).some(
      (node) => node.entityId === task1,
    ),
  );
  assert(
    Object.values(modelView(globallyDeleted, "delete-review").nodes).some(
      (node) => node.entityId === task1,
    ),
  );
  assert(planning(globallyDeleted, "scope-release").rows.some((item) => item.id === task1));
  await assertNativeUnchanged();
  await ui.goto(`${app.url}/?model=${modelId}&view=delete-review`);
  await ui.getByRole("treegrid").waitFor();
  assert.equal(await row(deletionPhase).count(), 0);
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.getByRole("treegrid").waitFor();
  await scope("scope-release");
  observations.globalDeletion = {
    confirmationRequired: true,
    cancelPreservesEverything: true,
    modifierAndRepeatIgnored: true,
    phaseRemovedFromEveryView: true,
    childTaskAndSchedulePreserved: true,
    otherScopeMembershipPreserved: true,
    sourceBytesPreserved: true,
  };

  phase = "virtual keyboard boundary and responsive edit";
  await selectRow("scope-release");
  await ui.keyboard.press("Control+End");
  assert.equal(
    await ui.evaluate(
      () => document.activeElement?.closest<HTMLElement>("[data-planning-id]")?.dataset.planningId,
    ),
    gateId,
  );
  await ui.keyboard.press("Tab");
  assert.equal(await ui.evaluate(() => !!document.activeElement?.closest(".planning-row")), false);
  await ui.setViewportSize({ width: 390, height: 844 });
  await ui.reload();
  await ui.getByRole("treegrid").waitFor();
  await scope("scope-release");
  assert.equal(
    await ui.getByRole("button", { name: "List", exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  await selectRow(task0, 1);
  await ui.keyboard.press("F2");
  const bounds = await inline.boundingBox();
  assert(
    bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390,
    "Inline schedule fits a narrow screen.",
  );
  await screenshot("planning-mobile");
  await ui.keyboard.press("Escape");
  await assertNativeUnchanged();
  assert.deepEqual(errors, []);
  observations.final = {
    nativeSourceBytesPreserved: true,
    responsiveInline: true,
    errors: 0,
    revision: (await model()).document.revision,
  };
  const result = { status: "passed", observations, errors };
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify({ ...result, artifacts }, null, 2)}\n`);
} catch (error) {
  if (app && source)
    await writeFile(
      path.join(artifacts, "failure-model.json"),
      JSON.stringify(await app.service.getModel(source.modelId), null, 2),
    ).catch(() => undefined);
  if (page) {
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
    await writeFile(
      path.join(artifacts, "failure-body.txt"),
      await page
        .locator("body")
        .textContent()
        .then((text) => text ?? "")
        .catch(() => "unavailable"),
    );
  }
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, observations }, null, 2),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await source?.framework.close();
  await rm(directory, { recursive: true, force: true });
}
