/**
 * Real-browser estimation checks against an isolated example model.
 * Build first, then run: CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-estimation-ui.ts
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type Request } from "playwright-core";
import { parse as parseYaml } from "yaml";
import type { WorkingExportSync } from "#diagram/client/working-export.js";
import type { ChangeSet, ModelSnapshot } from "#diagram/contracts.js";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import { startServer } from "#diagram/server/api.js";
import type { EstimationExport } from "../src/subsystems/estimation/model.ts";
import { calculateEstimation } from "../src/subsystems/estimation/model.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.ESTIMATION_UI_ARTIFACTS ?? path.join(repository, ".tmp/estimation-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "estimation-ui-browser-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const observations: Record<string, unknown> = {};

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  let seeded = await app.service.createModel({
    id: "estimation-ui",
    name: "Estimation browser verification",
    profileId: "estimation",
  });
  seeded = await app.service.apply(seeded.document.id, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations: estimationExampleOperations(app.service.getModelProfile(seeded.document)),
  });
  const service = app.service;
  const profile = service.getModelProfile(seeded.document);
  const url = app.url;
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const model = async (): Promise<ModelSnapshot> =>
    (await ui.request.get(`${url}/api/models/estimation-ui`)).json();
  const heldCreations: { name: string; trace: Record<string, unknown>[] }[] = [];
  observations.heldCreations = heldCreations;
  const holdCreation = async (name: string) => {
    const pattern = "**/api/models/estimation-ui/changes";
    const trace: Record<string, unknown>[] = [];
    heldCreations.push({ name, trace });
    const record = (event: string, details: Record<string, unknown> = {}) =>
      trace.push({ event, at: performance.now(), ...details });
    const onRequest = (request: Request) => {
      if (request.url().endsWith("/api/models/estimation-ui/changes")) {
        record("page-request", { method: request.method(), body: request.postDataJSON() });
      }
    };
    ui.on("request", onRequest);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let released = false,
      didHold = false;
    let finishRoute!: () => void;
    const routeFinished = new Promise<void>((resolve) => {
      finishRoute = resolve;
    });
    let didIntercept!: (request: Request) => void;
    const intercepted = new Promise<Request>((resolve) => {
      didIntercept = resolve;
    });
    let holdNextCreation = true;
    await ui.route(pattern, async (route) => {
      const request = route.request();
      const body = request.postDataJSON() as ChangeSet | null;
      record("route-enter", { method: request.method(), body });
      const holding =
        holdNextCreation &&
        request.method() === "POST" &&
        !!body?.operations?.some((operation) => operation.kind === "createEntity");
      if (holding) {
        holdNextCreation = false;
        didHold = true;
        record("creation-intercepted");
        didIntercept(request);
        await held;
      }
      record("route-continue", { method: request.method() });
      try {
        await route.continue();
      } finally {
        if (holding) finishRoute();
      }
    });
    return {
      async wait() {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const request = await Promise.race([
            intercepted,
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(new Error(`Creation request was not intercepted: ${name}.`)),
                15_000,
              );
            }),
          ]);
          assert.equal(request.method(), "POST");
          const body = request.postDataJSON() as ChangeSet;
          assert(
            body.operations.some((operation) => operation.kind === "createEntity"),
            "The held request must be the canonical node creation.",
          );
          return body;
        } finally {
          clearTimeout(timer);
        }
      },
      release() {
        if (released) return;
        released = true;
        record("released");
        release();
      },
      record,
      requestCount() {
        return trace.filter((item) => item.event === "page-request" && item.method === "POST")
          .length;
      },
      async dispose() {
        if (!released) {
          released = true;
          release();
        }
        if (didHold) await routeFinished;
        ui.off("request", onRequest);
        await ui.unroute(pattern);
      },
    };
  };
  const node = (id: string) => ui.locator(`[data-estimation-id="${id}"]`);
  const selected = async (id: string) => {
    await node(id).focus();
    await ui.waitForFunction(
      (id) =>
        document.querySelector(`[data-estimation-id="${id}"]`)?.getAttribute("aria-selected") ===
        "true",
      id,
    );
    await ui.waitForFunction(() => {
      const edit = [
        ...document.querySelectorAll<HTMLButtonElement>(".estimation-tools button"),
      ].find((button) => button.textContent === "Edit");
      return !!edit && !edit.disabled;
    });
  };
  const parentOf = (snapshot: ModelSnapshot, id: string) =>
    Object.values(snapshot.document.relationships).find(
      (edge) =>
        edge.targetId === id && (edge.type === "parent-of" || edge.type.endsWith(":parent-of")),
    );
  const hasPlacement = (snapshot: ModelSnapshot, id: string, viewId = "main") =>
    Object.values(snapshot.document.views[viewId]?.nodes ?? {}).some(
      (node) => node.entityId === id,
    );
  const hasRelationshipPlacement = (snapshot: ModelSnapshot, id: string, viewId = "main") =>
    Object.values(snapshot.document.views[viewId]?.edges ?? {}).some(
      (edge) => edge.relationshipId === id,
    );
  const waitForModel = async (predicate: (value: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 15_000;
    do {
      const value = await model();
      if (predicate(value)) return value;
      await Bun.sleep(30);
    } while (Date.now() < deadline);
    throw new Error(`Model condition did not settle during ${phase}.`);
  };
  const entityNamed = async (label: string) => {
    const snapshot = await waitForModel((value) =>
      Object.values(value.document.entities).some((item) => item.label === label),
    );
    const entity = Object.values(snapshot.document.entities).find((item) => item.label === label);
    assert(entity);
    await node(entity.id).waitFor();
    return entity.id;
  };
  const saveDialog = async () => {
    const dialog = ui.locator(".estimation-dialog[open]");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  const saveInline = async () => {
    const editor = ui.locator(".estimation-inline");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await editor.waitFor({ state: "hidden" });
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  const totals = (snapshot: ModelSnapshot) =>
    calculateEstimation(snapshot.document, profile).summary;

  phase = "desktop startup and accessible tree";
  await ui.goto(`${url}/?model=estimation-ui&view=main`);
  await node("release").waitFor();
  await ui.waitForFunction(
    () => document.querySelector(".estimation-total")?.textContent === "Known subtotal 21 SP",
  );
  assert.equal(await ui.getByRole("tree", { name: "Estimation hierarchy" }).count(), 1);
  assert.equal(await ui.getByRole("treeitem").count(), 35);
  assert.equal(await ui.locator('.estimation-tree [tabindex="0"]').count(), 1);
  await ui.evaluate(() =>
    Reflect.set(
      window,
      "__originalEstimationRoot",
      document.querySelector('[data-estimation-id="release"]'),
    ),
  );
  assert(
    await ui.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-estimation-id="release"]');
      if (!root?.parentElement) return false;
      const tree = root.parentElement;
      const x =
        parseFloat(root.style.left) +
        parseFloat(tree.style.left) +
        parseFloat(root.style.width) / 2;
      const y =
        parseFloat(root.style.top) + parseFloat(tree.style.top) + parseFloat(root.style.height) / 2;
      const branches = [
        ...document.querySelectorAll<SVGPathElement>(
          '.estimation-branch[data-source-id="release"]',
        ),
      ];
      return (
        branches.length >= 2 &&
        branches.every((branch) => {
          const match = /^M([\d.-]+),([\d.-]+)/.exec(branch.getAttribute("d") ?? "");
          return (
            !!match &&
            Math.abs(Number(match[1]) - x) < 0.01 &&
            Math.abs(Number(match[2]) - y) < 0.01
          );
        })
      );
    }),
    "Each root branch starts at the center of the root.",
  );
  await screenshot("estimation-desktop");
  observations.initial = { nodes: 35, edges: 37, knownWeightedSP: 21, complete: false };

  phase = "collapse is presentation only";
  await selected("define");
  await ui.keyboard.press("Control+/");
  assert.equal(await node("define").getAttribute("aria-expanded"), "false");
  assert((await ui.getByRole("treeitem").count()) < 35);
  assert.equal((await model()).checksum, seeded.checksum);
  assert.equal(await ui.locator(".estimation-total").textContent(), "Known subtotal 21 SP");
  await ui.keyboard.press("Control+/");
  assert.equal(await ui.getByRole("treeitem").count(), 35);

  phase = "keyboard editing and invalid SP";
  await ui.evaluate(() => {
    const branch = document.querySelector('.estimation-branch[data-target-id="define"]');
    Reflect.set(window, "__unchangedEstimationBranch", branch);
    Reflect.set(window, "__unchangedEstimationBranchPath", branch?.getAttribute("d"));
  });
  await selected("follow-up-analysis-estimate");
  await ui.keyboard.press("F2");
  await ui.locator(".estimation-inline").waitFor();
  assert.equal(await ui.locator(".estimation-dialog[open]").count(), 0);
  await ui.locator(".estimation-inline").getByLabel("Optimistic (SP)", { exact: true }).fill("8");
  await ui.locator(".estimation-inline").getByLabel("Most likely (SP)", { exact: true }).fill("3");
  await ui.locator(".estimation-inline").getByLabel("Pessimistic (SP)", { exact: true }).fill("5");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  assert(await ui.locator(".estimation-inline").isVisible());
  assert.equal(
    (await model()).checksum,
    seeded.checksum,
    "An invalid triple must not write anything.",
  );
  await ui.locator(".estimation-inline").getByLabel("Optimistic (SP)", { exact: true }).fill("2");
  await ui.locator(".estimation-inline").getByLabel("Optimistic (SP)", { exact: true }).focus();
  await ui.keyboard.press("Tab");
  assert.equal(
    await ui
      .locator(".estimation-inline")
      .getByLabel("Most likely (SP)", { exact: true })
      .evaluate((item) => item === document.activeElement),
    true,
  );
  await saveInline();
  const completed = await waitForModel(
    (value) => value.document.entities["follow-up-analysis-estimate"]?.properties.optimistic === 2,
  );
  assert.equal(totals(completed).complete, true);
  assert(Math.abs((totals(completed).total?.weighted ?? 0) - 145 / 6) < 1e-12);
  await ui.waitForFunction(() =>
    document.querySelector(".estimation-total")?.textContent?.startsWith("Total 24.17 SP"),
  );
  assert(
    await ui.evaluate(() => {
      const branch = document.querySelector('.estimation-branch[data-target-id="define"]');
      return (
        branch === Reflect.get(window, "__unchangedEstimationBranch") &&
        branch?.getAttribute("d") === Reflect.get(window, "__unchangedEstimationBranchPath")
      );
    }),
    "An SP edit must preserve branch elements and geometry.",
  );

  phase = "outline navigation and child/sibling creation";
  await ui.getByRole("button", { name: "Outline", exact: true }).click();
  await selected("define");
  await ui.keyboard.press("ArrowRight");
  assert.equal(await node("requirements").getAttribute("aria-selected"), "true");
  await selected("define");
  const heldCreation = await holdCreation("queued keyboard title");
  await ui.keyboard.press("Insert");
  await ui.locator(".estimation-inline.is-draft").waitFor();
  await ui.locator('[data-estimation-id][data-creation-state="draft"]').waitFor();
  assert.equal((await model()).checksum, completed.checksum);
  assert.equal(
    heldCreation.requestCount(),
    0,
    "Opening a keyboard draft must not send a placeholder write.",
  );
  assert.equal(
    await ui.locator(".estimation-dialog[open]").count(),
    0,
    "Insert must not open a dialog.",
  );
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Keyboard task");
  await ui.keyboard.press("Enter");
  const creationRequest = await heldCreation.wait();
  assert.equal(creationRequest.expectedRevision, completed.document.revision);
  assert.equal(creationRequest.expectedChecksum, completed.checksum);
  assert.equal(
    creationRequest.operations.find((operation) => operation.kind === "createEntity")?.entity.label,
    "Keyboard task",
  );
  const beforeCreationRelease = await model();
  heldCreation.record("before-release-model", {
    revision: beforeCreationRelease.document.revision,
    checksum: beforeCreationRelease.checksum,
  });
  assert.equal(
    beforeCreationRelease.checksum,
    completed.checksum,
    "The editor is usable before the guarded creation response.",
  );
  heldCreation.release();
  await ui.locator(".estimation-inline").waitFor({ state: "hidden" });
  assert.equal(
    heldCreation.requestCount(),
    1,
    "Final title and creation must be one guarded mutation.",
  );
  await heldCreation.dispose();
  const taskId = await entityNamed("Keyboard task");
  assert.equal(parentOf(await model(), taskId)?.sourceId, "define");
  await selected(taskId);
  await ui.keyboard.press("Enter");
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Keyboard sibling");
  await saveInline();
  const siblingId = await entityNamed("Keyboard sibling");
  await selected(siblingId);
  await ui.keyboard.press("Alt+ArrowUp");
  await waitForModel(
    (value) =>
      Number(parentOf(value, siblingId)?.properties.order) <
      Number(parentOf(value, taskId)?.properties.order),
  );
  phase = "view removal preserves canonical objects and other views";
  const beforeGraphInclude = await model();
  const includeSibling = await ui.request.post(`${url}/api/models/estimation-ui/changes`, {
    headers: { "X-Diagram-Client": "1" },
    data: {
      expectedRevision: beforeGraphInclude.document.revision,
      expectedChecksum: beforeGraphInclude.checksum,
      operations: [
        {
          kind: "includeObjects",
          viewId: "graph",
          entityIds: ["define", siblingId],
          includeRelations: true,
        },
      ],
    },
  });
  assert(includeSibling.ok());
  await ui.reload();
  await selected(siblingId);
  await ui.evaluate(() =>
    Reflect.set(
      window,
      "__originalEstimationRoot",
      document.querySelector('[data-estimation-id="release"]'),
    ),
  );
  const beforeRemoval = await model(),
    siblingParent = parentOf(beforeRemoval, siblingId);
  assert(siblingParent);
  await ui.keyboard.press("Delete");
  await node(siblingId).waitFor({ state: "hidden" });
  assert.equal(
    await ui.locator(".estimation-dialog[open]").count(),
    0,
    "View removal does not ask for global deletion.",
  );
  const removedFromView = await waitForModel((value) => !hasPlacement(value, siblingId));
  assert.deepEqual(removedFromView.document.entities, beforeRemoval.document.entities);
  assert.deepEqual(removedFromView.document.relationships, beforeRemoval.document.relationships);
  assert.deepEqual(removedFromView.document.views.graph, beforeRemoval.document.views.graph);
  assert.equal(parentOf(removedFromView, siblingId)?.id, siblingParent.id);
  assert(
    await ui.evaluate(
      () =>
        Reflect.get(window, "__originalEstimationRoot") ===
        document.querySelector('[data-estimation-id="release"]'),
    ),
    "View-only removal retains unrelated node elements.",
  );
  await ui.reload();
  await node("define").waitFor();
  assert.equal(await node(siblingId).count(), 0, "A removed placement stays absent after reload.");
  await ui.goto(`${url}/?model=estimation-ui&view=graph`);
  await ui.locator(`[data-node-id="node:${siblingId}"]`).waitFor();
  await ui.goto(`${url}/?model=estimation-ui&view=%40all`);
  await ui.locator(`[data-node-id="node:${siblingId}"]`).waitFor();
  await ui.goto(`${url}/?model=estimation-ui&view=main`);
  await selected("define");
  await ui.evaluate(() =>
    Reflect.set(
      window,
      "__originalEstimationRoot",
      document.querySelector('[data-estimation-id="release"]'),
    ),
  );
  await ui.getByRole("button", { name: "Include subtree", exact: true }).click();
  await waitForModel((value) => hasPlacement(value, siblingId));
  await selected(siblingId);
  const beforeCancel = await model();
  await ui.keyboard.press("Shift+Delete");
  await ui.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal((await model()).checksum, beforeCancel.checksum);
  await selected(siblingId);
  await ui.keyboard.press("Shift+Delete");
  await ui.getByRole("button", { name: "Delete everywhere", exact: true }).click();
  await ui.locator(".estimation-dialog[open]").waitFor({ state: "hidden" });
  const deletedEverywhere = await waitForModel((value) => !value.document.entities[siblingId]);
  assert(!hasPlacement(deletedEverywhere, siblingId, "graph"));
  assert(!deletedEverywhere.document.relationships[siblingParent.id]);
  observations.deletion = {
    viewOnlyPreservesCanonicalObjects: true,
    otherViewUnchanged: true,
    allModelPreserved: true,
    removalSurvivesReload: true,
    shiftDeleteCancelNoWrite: true,
    shiftDeleteConfirmedEverywhere: true,
  };

  phase = "zero estimate and typed note";
  await selected(taskId);
  await ui.getByRole("button", { name: "+ Child", exact: true }).click();
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Node type", { exact: true })
    .selectOption("estimate");
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Node title", { exact: true })
    .fill("Explicit zero estimate");
  for (const label of ["Optimistic (SP)", "Most likely (SP)", "Pessimistic (SP)"])
    await ui.locator(".estimation-dialog[open]").getByLabel(label, { exact: true }).fill("0");
  await saveDialog();
  const zeroId = await entityNamed("Explicit zero estimate");
  assert.equal(totals(await model()).complete, true, "A real 0/0/0 estimate covers the new task.");
  await selected(zeroId);
  await ui.keyboard.press("Insert");
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Zero is intentional");
  await saveInline();
  const noteId = await entityNamed("Zero is intentional");
  await node(noteId).click({ modifiers: ["Shift"] });
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Note kind", { exact: true })
    .selectOption("assumption");
  await saveDialog();
  assert.equal((await model()).document.entities[noteId]?.properties.kind, "assumption");
  assert.equal(parentOf(await model(), noteId)?.sourceId, zeroId);

  phase = "mouse editing and move alternative";
  await node(taskId).dblclick();
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Verified keyboard and mouse task");
  await saveInline();
  await selected(taskId);
  await ui.getByRole("button", { name: "Move…", exact: true }).click();
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Find a new parent", { exact: true })
    .fill("Stage 3");
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("New parent", { exact: true })
    .selectOption("share");
  await saveDialog();
  await waitForModel((value) => parentOf(value, taskId)?.sourceId === "share");
  assert.equal(
    parentOf(await model(), zeroId)?.sourceId,
    taskId,
    "Moving keeps descendants attached.",
  );

  phase = "inline cancellation and retained DOM";
  await selected(taskId);
  const beforeInlineCancel = await model();
  await ui.keyboard.press("F2");
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Discard this draft");
  await ui.keyboard.press("Escape");
  assert.equal((await model()).checksum, beforeInlineCancel.checksum);
  await selected(taskId);
  const beforeDraft = await model();
  await ui.keyboard.press("Enter");
  await ui.locator(".estimation-inline.is-draft").waitFor();
  const draftId = await ui
    .locator('[data-estimation-id][data-creation-state="draft"]')
    .getAttribute("data-estimation-id");
  assert(draftId);
  await ui.keyboard.press("Escape");
  await ui.locator(".estimation-inline").waitFor({ state: "hidden" });
  await node(draftId).waitFor({ state: "detached" });
  assert.equal(
    (await model()).checksum,
    beforeDraft.checksum,
    "Escape discards the unsent draft without a create/delete round trip.",
  );
  assert(
    await ui.evaluate(
      () =>
        Reflect.get(window, "__originalEstimationRoot") ===
        document.querySelector('[data-estimation-id="release"]'),
    ),
    "Unchanged nodes retain their DOM elements across add/edit/delete.",
  );

  phase = "pointer branch drag";
  await selected(taskId);
  await node(taskId).scrollIntoViewIfNeeded();
  const beforeDrag = await model();
  await writeFile(path.join(artifacts, "before-drag.json"), JSON.stringify(beforeDrag, null, 2));
  await ui.evaluate(() => {
    const events: unknown[] = [];
    Reflect.set(window, "__estimationDragEvents", events);
    for (const type of ["dragstart", "dragover", "drop", "dragend"]) {
      document.addEventListener(
        type,
        (event) => {
          const target =
            event.target instanceof Element ? event.target.closest("[data-estimation-id]") : null;
          if (type !== "dragover" || events.length < 20)
            events.push({
              type,
              id: target?.getAttribute("data-estimation-id"),
              data: (event as DragEvent).dataTransfer?.getData("application/x-estimation-node"),
            });
        },
        true,
      );
    }
  });
  await node(taskId).dragTo(node("improve"));
  observations.drag = {
    requestedSource: taskId,
    requestedTarget: "improve",
    events: await ui.evaluate(() => Reflect.get(window, "__estimationDragEvents")),
  };
  await waitForModel((value) => parentOf(value, taskId)?.sourceId === "improve");
  assert.equal(totals(await model()).total?.weighted, totals(completed).total?.weighted);

  phase = "cross-link and shared undo/redo";
  await selected(taskId);
  await ui.getByRole("button", { name: "Link…", exact: true }).click();
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Relationship type", { exact: true })
    .selectOption("requires");
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Find link target", { exact: true })
    .fill("Export JSON");
  await ui
    .locator(".estimation-dialog[open]")
    .getByLabel("Link target", { exact: true })
    .selectOption("exports");
  await saveDialog();
  const linked = await model();
  const crossLink = Object.values(linked.document.relationships).find(
    (edge) => edge.sourceId === taskId && edge.targetId === "exports",
  );
  assert(crossLink);
  assert(crossLink.type.endsWith("requires"));
  assert.equal(totals(linked).total?.weighted, totals(completed).total?.weighted);
  await selected(taskId);
  await ui.keyboard.press("Control+z");
  await waitForModel((value) => !value.document.relationships[crossLink.id]);
  await selected(taskId);
  await ui.keyboard.press("Control+Shift+z");
  await waitForModel((value) => !!value.document.relationships[crossLink.id]);
  phase = "view-only cross-link and hierarchy placement removal";
  await selected(taskId);
  const crossLinkRow = ui.locator(`.estimation-link-row[data-relationship-id="${crossLink.id}"]`);
  await crossLinkRow
    .getByRole("button", { name: "Remove cross-link from this view", exact: true })
    .click();
  await crossLinkRow.waitFor({ state: "hidden" });
  const crossLinkRemoved = await waitForModel(
    (value) => !hasRelationshipPlacement(value, crossLink.id),
  );
  assert.deepEqual(crossLinkRemoved.document.relationships[crossLink.id], crossLink);
  const hierarchyEdge = parentOf(crossLinkRemoved, taskId);
  assert(hierarchyEdge);
  const hierarchyPlacement = Object.values(crossLinkRemoved.document.views.main?.edges ?? {}).find(
    (edge) => edge.relationshipId === hierarchyEdge.id,
  );
  assert(hierarchyPlacement);
  const removeHierarchy = await ui.request.post(`${url}/api/models/estimation-ui/changes`, {
    headers: { "X-Diagram-Client": "1" },
    data: {
      expectedRevision: crossLinkRemoved.document.revision,
      expectedChecksum: crossLinkRemoved.checksum,
      operations: [
        { kind: "removeOccurrence", viewId: "main", occurrenceId: hierarchyPlacement.id },
      ],
    },
  });
  assert(removeHierarchy.ok());
  await ui.reload();
  await selected(taskId);
  await ui.locator(".estimation-links:not(.is-pending)").waitFor();
  assert.equal(
    await crossLinkRow.count(),
    0,
    "An absent cross-link occurrence stays absent from the relation panel.",
  );
  assert.equal(
    await ui.locator(`.estimation-branch[data-target-id="${taskId}"]`).count(),
    0,
    "An absent parent-of occurrence does not reappear as a tree connector.",
  );
  const afterEdgeRemoval = await model();
  assert.deepEqual(
    afterEdgeRemoval.document.relationships,
    crossLinkRemoved.document.relationships,
  );
  assert.deepEqual(afterEdgeRemoval.document.views.graph, crossLinkRemoved.document.views.graph);
  await selected("release");
  await ui.getByRole("button", { name: "Include subtree", exact: true }).click();
  await waitForModel(
    (value) =>
      hasRelationshipPlacement(value, hierarchyEdge.id) &&
      hasRelationshipPlacement(value, crossLink.id),
  );
  await selected(taskId);
  await ui.getByLabel("Show on map", { exact: true }).check();
  const crossLinkPath = ui.locator(
    `.estimation-cross-link[data-relationship-id="${crossLink.id}"]`,
  );
  await crossLinkPath.focus();
  const beforeLinkCancel = await model();
  await ui.keyboard.press("Shift+Delete");
  await ui.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal((await model()).checksum, beforeLinkCancel.checksum);
  await crossLinkPath.focus();
  await ui.keyboard.press("Shift+Delete");
  await ui.getByRole("button", { name: "Delete everywhere", exact: true }).click();
  await waitForModel((value) => !value.document.relationships[crossLink.id]);
  assert((await model()).document.entities[taskId] && (await model()).document.entities.exports);
  await selected(taskId);
  await ui.keyboard.press("Control+z");
  await waitForModel((value) => !!value.document.relationships[crossLink.id]);
  observations.relationshipRemoval = {
    viewOnlyPreservesCanonicalRelation: true,
    parentOfSemanticsPreserved: true,
    omittedEdgesStayOmittedAfterReload: true,
    shiftDeleteCancelNoWrite: true,
    shiftDeleteDeletesOnlyRelationship: true,
  };
  observations.editing = {
    keyboardCreation: true,
    invalidTripleRejected: true,
    zeroIsComplete: true,
    reparent: true,
    pointerDrag: true,
    inlineEditing: true,
    immediateKeyboardDraft: true,
    finalValuesInSingleCreate: true,
    inlineCancellation: true,
    rootCenterConnectors: true,
    retainedNodeElements: true,
    undoRedo: true,
  };

  phase = "external ordinary graph edit and saved-view membership";
  const beforeExternal = await model();
  const estimateType = profile.nodeTypes.find(
    (type) =>
      (type.localTypeId ?? type.id) === "estimate" &&
      (type.systemId ?? profile.id) === "estimation",
  );
  const parentType = profile.edgeTypes.find(
    (type) =>
      (type.localTypeId ?? type.id) === "parent-of" &&
      (type.systemId ?? profile.id) === "estimation",
  );
  assert(estimateType && parentType);
  await service.apply("estimation-ui", {
    expectedRevision: beforeExternal.document.revision,
    expectedChecksum: beforeExternal.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: {
          id: "external-estimate",
          type: estimateType.id,
          label: "Created through generic graph operations",
          properties: { optimistic: 1, mostLikely: 2, pessimistic: 3 },
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "external-parent",
          type: parentType.id,
          sourceId: "release",
          targetId: "external-estimate",
          properties: { order: 99 },
        },
      },
    ],
  });
  await ui.waitForFunction(() =>
    document
      .querySelector(".estimation-membership")
      ?.textContent?.includes("1 scoped nodes are outside"),
  );
  assert.equal(await node("external-estimate").count(), 0);
  assert(Math.abs((totals(await model()).total?.weighted ?? 0) - (145 / 6 + 2)) < 1e-12);
  await selected("release");
  await ui.getByRole("button", { name: "Include subtree", exact: true }).click();
  await node("external-estimate").waitFor();
  assert.equal(await ui.locator(".estimation-membership").textContent(), "");

  phase = "JSON/YAML browser downloads";
  const exports: Record<string, unknown> = {};
  for (const format of ["json", "yaml"] as const) {
    const pending = ui.waitForEvent("download");
    await ui.getByRole("button", { name: `${format.toUpperCase()} ↓`, exact: true }).click();
    const download = await pending;
    const filename = path.join(artifacts, download.suggestedFilename());
    await download.saveAs(filename);
    const content = await readFile(filename, "utf8");
    exports[format] = format === "json" ? JSON.parse(content) : parseYaml(content);
  }
  assert.deepEqual(exports.json, exports.yaml);
  const fromApi = await (
    await ui.request.get(`${url}/api/models/estimation-ui/estimation/export?format=json`)
  ).json();
  assert.deepEqual(exports.json, fromApi);
  observations.exports = { equivalent: true, matchAuthoritativeApi: true };

  phase = "queued inline save survives sidebar navigation";
  await selected(zeroId);
  const navigationCreation = await holdCreation("queued sidebar navigation");
  try {
    await ui.keyboard.press("Insert");
    await ui.locator(".estimation-inline.is-draft").waitFor();
    await ui
      .locator(".estimation-inline")
      .getByLabel("Node title", { exact: true })
      .fill("Queued navigation note");
    await ui.keyboard.press("Enter");
    const heldRequest = await navigationCreation.wait();
    const queuedCreate = heldRequest.operations.find(
      (operation) => operation.kind === "createEntity",
    );
    assert(queuedCreate?.kind === "createEntity");
    const queuedNoteId = queuedCreate.entity.id;
    await ui.getByRole("button", { name: "All model", exact: true }).click();
    const queuedGraphNode = ui.locator(`[data-node-id="node:${queuedNoteId}"]`);
    await queuedGraphNode.waitFor();
    assert.equal(
      await ui.locator(".estimation-inline").count(),
      0,
      "Local acceptance finishes the inline form before navigation.",
    );
    assert(
      ["queued", "sending"].includes((await queuedGraphNode.getAttribute("data-sync-state")) ?? ""),
      "The pending canonical node stays marked in General.",
    );
    assert(
      (await queuedGraphNode.textContent())?.includes("Queued navigation note"),
      "The inline title survives the view change before acknowledgement.",
    );
    assert(
      !(await model()).document.entities[queuedNoteId],
      "The graph switch and pending node render precede backend creation.",
    );
    navigationCreation.release();
    await ui.locator('[data-node-id="node:follow-up-analysis-estimate"]').waitFor();
    const afterNavigation = await waitForModel((value) =>
      Object.values(value.document.entities).some(
        (entity) => entity.label === "Queued navigation note",
      ),
    );
    const queuedNote = Object.values(afterNavigation.document.entities).find(
      (entity) => entity.label === "Queued navigation note",
    );
    assert(queuedNote);
    assert.equal(
      queuedNote.id,
      queuedNoteId,
      "The optimistic node keeps its identity on confirmation.",
    );
    assert.equal(parentOf(afterNavigation, queuedNote.id)?.sourceId, zeroId);
    await ui.getByRole("button", { name: "Estimation tree", exact: true }).click();
    await node(queuedNote.id).waitFor();
    await selected(queuedNote.id);
    await ui.keyboard.press("Shift+Delete");
    await ui.getByRole("button", { name: "Delete everywhere", exact: true }).click();
    await ui.locator(".estimation-dialog[open]").waitFor({ state: "hidden" });
    await waitForModel((value) => !value.document.entities[queuedNote.id]);
    observations.queuedNavigationSave = true;
  } finally {
    navigationCreation.release();
    await navigationCreation.dispose();
  }

  phase = "pending parent accepts children and further edits";
  await selected("release");
  const parentCreation = await holdCreation("pending parent and child");
  try {
    await ui.keyboard.press("Insert");
    await ui
      .locator(".estimation-inline")
      .getByLabel("Node title", { exact: true })
      .fill("Queued parent");
    await ui.keyboard.press("Enter");
    const first = await parentCreation.wait();
    const create = first.operations.find((operation) => operation.kind === "createEntity");
    assert(create?.kind === "createEntity");
    const parentId = create.entity.id;
    await ui.locator(".estimation-inline").waitFor({ state: "hidden" });
    await selected(parentId);
    assert(
      ["queued", "sending"].includes((await node(parentId).getAttribute("data-sync-state")) ?? ""),
    );
    await ui.keyboard.press("Insert");
    await ui
      .locator(".estimation-inline")
      .getByLabel("Node title", { exact: true })
      .fill("Queued child");
    await ui.keyboard.press("Enter");
    await ui.locator(".estimation-inline").waitFor({ state: "hidden" });
    const child = ui
      .locator(".estimation-node")
      .filter({ has: ui.locator(".estimation-node-label", { hasText: /^Queued child$/ }) });
    await child.waitFor();
    const childId = await child.getAttribute("data-estimation-id");
    assert(childId);
    assert.equal(await child.getAttribute("data-sync-state"), "queued");
    assert.equal(
      await ui
        .locator(`.estimation-branch[data-target-id="${childId}"]`)
        .getAttribute("data-sync-state"),
      "queued",
    );
    await selected(parentId);
    await ui.keyboard.press("F2");
    await ui
      .locator(".estimation-inline")
      .getByLabel("Node title", { exact: true })
      .fill("Queued parent renamed");
    await ui.keyboard.press("Enter");
    await ui.locator(".estimation-inline").waitFor({ state: "hidden" });
    assert((await node(parentId).textContent())?.includes("Queued parent renamed"));
    assert.equal(
      parentCreation.requestCount(),
      1,
      "Dependent edits queue while the first request remains held.",
    );
    const confirmedBeforeExport = await model();
    assert(
      !confirmedBeforeExport.document.entities[parentId],
      "Both nodes and the later rename render before persistence.",
    );
    const pendingExports: Record<string, EstimationExport & { sync?: WorkingExportSync }> = {};
    for (const format of ["json", "yaml"]) {
      const pendingDownload = ui.waitForEvent("download");
      await ui.getByRole("button", { name: `${format.toUpperCase()} ↓`, exact: true }).click();
      const download = await pendingDownload,
        exportFile = path.join(artifacts, `pending-estimation.${format}`);
      await download.saveAs(exportFile);
      const source = await readFile(exportFile, "utf8");
      pendingExports[format] = format === "json" ? JSON.parse(source) : parseYaml(source);
    }
    assert.deepEqual(pendingExports.json, pendingExports.yaml);
    const pendingExport = pendingExports.json;
    assert(pendingExport);
    assert(
      pendingExport.nodes.some(
        (value) => value.id === parentId && value.label === "Queued parent renamed",
      ),
    );
    assert(pendingExport.nodes.some((value) => value.id === childId));
    assert(pendingExport.sync);
    assert.equal(pendingExport.sync.status, "pending");
    assert.equal(pendingExport.sync.pendingChangeCount, 3);
    assert.equal(pendingExport.sync.checksumScope, "last-confirmed-model");
    assert.equal(pendingExport.model.checksum, confirmedBeforeExport.checksum);
    assert.equal(
      parentCreation.requestCount(),
      1,
      "Export uses local content while the first write is still held.",
    );
    await selected(parentId);
    await ui.keyboard.press("Delete");
    await node(parentId).waitFor({ state: "hidden" });
    await node(childId).waitFor({ state: "hidden" });
    assert.equal(await node("release").getAttribute("aria-selected"), "true");
    assert.equal(
      parentCreation.requestCount(),
      1,
      "View removal queues behind the pending creation without blocking the tree.",
    );
    await ui.getByRole("button", { name: "All model", exact: true }).click();
    await ui.locator(`[data-node-id="node:${parentId}"]`).waitFor();
    await ui.locator(`[data-node-id="node:${childId}"]`).waitFor();
    parentCreation.release();
    const confirmed = await waitForModel(
      (value) =>
        value.document.entities[parentId]?.label === "Queued parent renamed" &&
        !!value.document.entities[childId] &&
        !hasPlacement(value, parentId) &&
        !hasPlacement(value, childId),
    );
    assert.equal(parentOf(confirmed, childId)?.sourceId, parentId);
    await ui.getByRole("button", { name: "Estimation tree", exact: true }).click();
    await selected("release");
    assert.equal(await node(parentId).count(), 0);
    await ui.getByRole("button", { name: "Include subtree", exact: true }).click();
    await waitForModel((value) => hasPlacement(value, parentId) && hasPlacement(value, childId));
    await selected(parentId);
    await ui.keyboard.press("Shift+Delete");
    await ui.getByRole("button", { name: "Delete everywhere", exact: true }).click();
    await waitForModel(
      (value) => !value.document.entities[parentId] && !value.document.entities[childId],
    );
    observations.pendingParent = {
      childCreatedBeforeParentAcknowledgement: true,
      renamedBeforeAcknowledgement: true,
      relationshipConfirmed: true,
      exportedBeforeAcknowledgement: true,
      pendingExportMetadata: true,
      removedFromViewBeforeAcknowledgement: true,
      removedBranchPreservedInAllModel: true,
    };
  } finally {
    parentCreation.release();
    await parentCreation.dispose();
  }

  phase = "normal graph views use the same objects";
  await ui.getByRole("button", { name: "All model ↗", exact: true }).click();
  await ui.locator('[data-node-id="node:follow-up-analysis-estimate"]').waitFor();
  assert.equal(await ui.getByRole("tree", { name: "Estimation hierarchy" }).count(), 0);
  await ui.goto(`${url}/?model=estimation-ui&view=graph`);
  await ui.locator('[data-node-id="node:follow-up-analysis-estimate"]').waitFor();
  await screenshot("estimation-general-graph");
  await ui.goto(`${url}/?model=estimation-ui&view=main`);
  await node("external-estimate").waitFor();
  await ui.getByRole("button", { name: "Outline", exact: true }).click();
  await selected(taskId);
  await ui.keyboard.press("Control+f");
  assert.equal(
    await ui.locator("#find-query").evaluate((item) => item === document.activeElement),
    true,
    "Find remains reachable from tree focus.",
  );
  await ui.locator("#find-query").fill("Verified keyboard");
  await ui.locator("#find-query").fill("");
  await selected(taskId);
  await ui.keyboard.press("Tab");
  assert.equal(
    await ui.evaluate(() => !!document.activeElement?.closest('[role="treeitem"]')),
    false,
    "Tab must leave the tree.",
  );
  await selected(taskId);
  await ui.keyboard.press("Shift+F10");
  await ui.getByRole("dialog", { name: "Verified keyboard and mouse task", exact: true }).waitFor();
  await ui.keyboard.press("Escape");
  await ui.locator(".estimation-dialog[open]").waitFor({ state: "hidden" });
  await screenshot("estimation-outline");

  phase = "narrow layout and persisted reload";
  const beforeReload = await model();
  await ui.setViewportSize({ width: 390, height: 844 });
  await selected("release");
  await ui.getByRole("button", { name: "Edit", exact: true }).click();
  const inlineBounds = await ui.locator(".estimation-inline").boundingBox();
  assert(
    inlineBounds && inlineBounds.x >= 0 && inlineBounds.width <= 390,
    "Inline editing fits a narrow viewport.",
  );
  await screenshot("estimation-mobile-inline");
  await ui.keyboard.press("Escape");
  await selected("release");
  await ui.keyboard.press("Shift+F2");
  const modal = ui.getByRole("dialog", { name: "Edit root", exact: true });
  const bounds = await modal.boundingBox();
  assert(bounds && bounds.x >= 0 && bounds.width <= 390, "The edit dialog fits a narrow viewport.");
  await screenshot("estimation-mobile-dialog");
  await ui.keyboard.press("Escape");
  await screenshot("estimation-mobile-outline");
  await ui.reload();
  await node("external-estimate").waitFor();
  assert.equal((await model()).checksum, beforeReload.checksum);
  assert.equal(
    (await model()).document.entities[taskId]?.label,
    "Verified keyboard and mouse task",
  );
  observations.final = {
    revision: beforeReload.document.revision,
    nodes: Object.keys(beforeReload.document.entities).length,
    summary: totals(beforeReload),
    persistedReload: true,
    narrowDialogFits: true,
  };
  assert.deepEqual(errors, [], "Browser must not log errors.");
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ status: "passed", observations, errors }, null, 2),
  );
  process.stdout.write(
    `${JSON.stringify({ status: "passed", artifacts, observations }, null, 2)}\n`,
  );
} catch (error) {
  if (app)
    await writeFile(
      path.join(artifacts, "failure-model.json"),
      JSON.stringify(await app.service.getModel("estimation-ui"), null, 2),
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
        .then((text) => text ?? "unavailable")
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
  await rm(directory, { recursive: true, force: true });
}
