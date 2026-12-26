/** Real Chromium regression for reviewed identity consolidation, Markdown, and selection-generated views. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import { prefillSourceOperation } from "#diagram/client/view-prefill-state.js";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { ObjectMergeApplyResult, ObjectMergePlan } from "#diagram/object-merge/service.js";
import { startServer } from "#diagram/server/api.js";
import { compileViewPrefill, selectionViewTypes } from "#diagram/view-prefill/index.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a real Chromium executable.");
const artifacts =
  process.env.OBJECT_MERGE_ARTIFACTS ?? path.join(repository, ".tmp/object-merge-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "object-merge-browser-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let native: Awaited<ReturnType<typeof workflowFixture>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "authored fixture";
const errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
function required<T>(value: T | undefined | null, label: string): T {
  assert(value !== undefined && value !== null, label);
  return value;
}
function occurrenceOf(snapshot: ModelSnapshot, id: string): string {
  const view = required(snapshot.document.views.main, "The fixture main view must exist.");
  return required(
    Object.values(view.nodes).find((value) => value.entityId === id),
    `Expected occurrence for ${id}`,
  ).id;
}
const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
const shape = (snapshot: ModelSnapshot) => ({
  entities: snapshot.document.entities,
  relationships: snapshot.document.relationships,
  views: snapshot.document.views,
  aliases: snapshot.document.identityAliases,
  allLayout: snapshot.document.allLayout,
});
const node = (
  id: string,
  type: string,
  label: string,
  properties: Record<string, string> = {},
): Operation => ({ kind: "createEntity", entity: { id, type, label, properties } });
const edge = (id: string, type: string, sourceId: string, targetId: string): Operation => ({
  kind: "createRelationship",
  relationship: { id, type, sourceId, targetId, properties: {} },
});
async function newPage() {
  assert(browser);
  const ui = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page = ui;
  ui.setDefaultTimeout(20_000);
  const record = (text: string) => {
    errors.push(text);
    process.stderr.write(`[${phase}] ${text}\n`);
  };
  ui.on("pageerror", (error) => record(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") record(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  return ui;
}
async function saved(ui: Page) {
  await ui.locator('#save-state[data-saving="false"]').filter({ hasText: /Saved/ }).waitFor();
}
async function open(ui: Page, modelId: string, viewId = "main") {
  assert(app);
  await ui.goto(
    `${app.url}/?model=${encodeURIComponent(modelId)}&view=${encodeURIComponent(viewId)}`,
  );
  await ui.locator("#new-view:not([disabled])").waitFor({ state: "attached" });
  await saved(ui);
}
async function poll(
  modelId: string,
  predicate: (snapshot: ModelSnapshot) => boolean,
): Promise<ModelSnapshot> {
  assert(app);
  const deadline = Date.now() + 20_000;
  do {
    const value = await app.service.getModel(modelId);
    if (predicate(value)) return value;
    await Bun.sleep(30);
  } while (Date.now() < deadline);
  throw new Error(`Expected model state did not arrive during ${phase}`);
}
async function chooseNodes(ui: Page, ids: string[]) {
  for (let index = 0; index < ids.length; index++)
    await ui
      .locator(`[data-node-id="node:${ids[index]}"]`)
      .click({ modifiers: index ? ["Shift"] : [] });
}
async function mergeSelected(ui: Page, ids: string[]) {
  await chooseNodes(ui, ids);
  await ui.locator("#edit-menu-trigger").click();
  await ui
    .locator("#editor-actions-dialog")
    .getByRole("button", { name: "Merge selected objects…", exact: true })
    .click();
  const dialog = ui.locator("#object-merge-dialog");
  await dialog.waitFor();
  return dialog;
}
async function previewMerge(ui: Page, dialog: Locator): Promise<ObjectMergePlan> {
  const response = ui.waitForResponse(
    (value) =>
      /\/(object-merge|equivalence)\/preview$/.test(new URL(value.url()).pathname) &&
      value.request().method() === "POST",
  );
  await dialog.getByTestId("object-merge-preview").click();
  const value = await response;
  assert.equal(value.status(), 200, await value.text());
  const plan = (await value.json()) as ObjectMergePlan;
  await dialog.locator('[data-testid="object-merge-review"] h3').first().waitFor();
  return plan;
}
async function resolveMerge(ui: Page, dialog: Locator, survivor: string): Promise<ObjectMergePlan> {
  let plan = await previewMerge(ui, dialog);
  for (let round = 0; !plan.canApply && round < 5; round++) {
    assert(
      !plan.diagnostics.some((item) => item.severity === "error"),
      JSON.stringify(plan.diagnostics),
    );
    assert(plan.unresolvedConflictIds.length, "A blocked merge must explain its conflicts.");
    for (const conflict of plan.conflicts.filter((value) => !value.resolved)) {
      const row = dialog.locator(`[data-merge-conflict="${conflict.id}"]`);
      const choice = row.locator("select[data-merge-resolution]");
      if (
        conflict.path.join(".") === "properties.owner" &&
        conflict.allowedChoices.includes("value")
      ) {
        await choice.selectOption("value");
        await row.locator("textarea[data-merge-custom]").fill("Orders platform team");
      } else if (
        conflict.kind === "source" &&
        conflict.allowedChoices.includes("replace-expression")
      ) {
        await choice.selectOption("replace-expression");
        await row.locator("textarea[data-merge-custom]").fill('{nodeIds:["a"],edgeIds:[]}');
      } else if (conflict.code === "NEW_SELF_LINK" && conflict.allowedChoices.includes("drop"))
        await choice.selectOption("drop");
      else if (conflict.allowedChoices.includes("member")) {
        const index = Math.max(
          0,
          conflict.values.findIndex((value) => value.memberId === "merge-combined-bodies"),
        );
        const preferred = conflict.values.some(
          (value) => value.memberId === "merge-combined-bodies",
        )
          ? index
          : Math.max(
              0,
              conflict.values.findIndex((value) => value.memberId === survivor),
            );
        await choice.selectOption(`member:${preferred}`);
      } else if (conflict.allowedChoices.includes("retain")) await choice.selectOption("retain");
      else if (conflict.allowedChoices.includes("drop")) await choice.selectOption("drop");
      else throw new Error(`Unhandled review choice: ${JSON.stringify(conflict)}`);
      assert(
        await dialog.getByTestId("object-merge-apply").isDisabled(),
        "Changing a resolution invalidates the previous plan.",
      );
    }
    plan = await previewMerge(ui, dialog);
  }
  assert(
    plan.canApply,
    JSON.stringify({ conflicts: plan.conflicts, diagnostics: plan.diagnostics }),
  );
  await dialog.getByTestId("object-merge-apply").waitFor();
  return plan;
}
async function applyMerge(
  ui: Page,
  dialog: Locator,
): Promise<{ result: ObjectMergeApplyResult; command: { planId: string; requestId: string } }> {
  const response = ui.waitForResponse(
    (value) =>
      /\/(object-merge|equivalence)\/apply$/.test(new URL(value.url()).pathname) &&
      value.request().method() === "POST",
  );
  await dialog.getByTestId("object-merge-apply").click();
  const value = await response;
  assert.equal(value.status(), 200, await value.text());
  const result = (await value.json()) as ObjectMergeApplyResult;
  const command = value.request().postDataJSON() as { planId: string; requestId: string };
  await dialog.locator(".object-merge-applied").waitFor();
  await dialog.getByTestId("object-merge-cancel").click();
  await saved(ui);
  return { result, command };
}
async function mobile(ui: Page, dialog: Locator, name: string) {
  await ui.setViewportSize({ width: 390, height: 844 });
  if (name.startsWith("markdown-editor"))
    await dialog
      .getByTestId("markdown-editor")
      .evaluate((element) => element.scrollIntoView({ block: "start" }));
  assert(
    await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    "The mobile dialog must not overflow horizontally.",
  );
  assert(
    await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "The mobile page must not overflow horizontally.",
  );
  await ui.screenshot({ path: path.join(artifacts, `${name}-mobile.png`) });
  await ui.setViewportSize({ width: 1440, height: 1000 });
}
async function genericPreview(dialog: Locator) {
  await dialog.getByTestId("prefill-preview").click();
  await dialog.locator('[data-testid="prefill-result"][data-prefill-status="ready"]').waitFor();
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const modelId = "object-merge-ui",
    service = app.service;
  let snapshot = await service.createModel({
    id: modelId,
    name: "Order identity review",
    profileId: "archimate4",
  });
  const profile = service.getModelProfile(snapshot.document);
  const same = required(
    profile.edgeTypes.find((type) => type.universalKind === "is-the-same"),
    "Universal equivalence must be available.",
  ).id;
  snapshot = await service.apply(modelId, {
    ...guard(snapshot),
    operations: [
      node("start", "event", "Order received"),
      node("a", "process", "Review order", {
        owner: "Operations",
        documentation: "## Review policy\n\nUse **recorded evidence** before acceptance.",
      }),
      node("b", "process", "Duplicate order review", {
        owner: "Platform",
        documentation: "## Review policy\n\nUse **recorded evidence** before acceptance.",
      }),
      node("finish", "process", "Fulfil order"),
      node("actor", "businessActor", "Order operations"),
      node("isolated", "process", "Unconnected review"),
      edge("start-a", "triggering", "start", "a"),
      edge("start-b", "triggering", "start", "b"),
      edge("a-b", "triggering", "a", "b"),
      edge("a-finish", "triggering", "a", "finish"),
      edge("b-finish", "triggering", "b", "finish"),
      edge("same", same, "a", "b"),
      edge("same-actor", same, "b", "actor"),
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: ["start", "a", "b", "finish", "actor", "isolated"],
        includeRelations: true,
      },
      { kind: "createView", viewId: "only-b", name: "Downstream handoff" },
      {
        kind: "includeObjects",
        viewId: "only-b",
        entityIds: ["b", "finish"],
        includeRelations: true,
      },
      { kind: "createView", viewId: "opaque", name: "Reviewed query source" },
      {
        kind: "setViewSources",
        viewId: "opaque",
        sources: [
          { id: "raw", name: "Explicit identity query", expression: '{nodeIds:["b"],edgeIds:[]}' },
        ],
      },
      { kind: "createView", viewId: "builder", name: "Filter source" },
      {
        kind: "setViewSources",
        viewId: "builder",
        sources: [
          {
            id: "filter",
            name: "Selected duplicate",
            nodeFilters: [{ field: "id", operator: "equals", value: "b" }],
          },
        ],
      },
      {
        kind: "createView",
        viewId: "recipe",
        name: "Reusable process source",
        viewTypeId: "process",
      },
    ],
  });
  const compiled = compileViewPrefill(
    snapshot.document,
    profile,
    "process",
    "archimate.event-process",
    { start: "b" },
  );
  const source = prefillSourceOperation(snapshot, "recipe", "process", compiled, "process-query");
  assert(source);
  const positions = [
    ["start", 40, 110],
    ["a", 350, 60],
    ["b", 350, 240],
    ["finish", 660, 120],
    ["actor", 60, 370],
    ["isolated", 660, 370],
  ] as const;
  const main = required(snapshot.document.views.main, "The main view exists.");
  snapshot = await service.apply(modelId, {
    ...guard(snapshot),
    operations: [
      source,
      ...positions.map(([id, x, y]): Operation => {
        const occurrence = required(
          Object.values(main.nodes).find((value) => value.entityId === id),
          "Every fixture node has an occurrence.",
        );
        return {
          kind: "updateNodeOccurrence",
          viewId: "main",
          occurrenceId: occurrence.id,
          bounds: { x, y, width: 180, height: 80 },
        };
      }),
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "a-repeated", entityId: "a", x: 350, y: 430, width: 180, height: 80 },
        includeRelations: false,
      },
    ],
  });
  const occurrence = (id: string) => occurrenceOf(snapshot, id);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  const ui = await newPage();
  await open(ui, modelId);

  phase = "authored Markdown rendering";
  await chooseNodes(ui, [occurrence("a")]);
  await ui
    .locator("#inspector-content .studio-markdown h2")
    .filter({ hasText: "Review policy" })
    .waitFor({ state: "attached" });
  await ui.locator(`[data-node-id="node:${occurrence("a")}"]`).dblclick();
  const detail = ui.locator("#node-action-dialog");
  await detail.waitFor();
  assert.equal(
    await detail
      .locator(".studio-markdown strong")
      .filter({ hasText: "recorded evidence" })
      .count(),
    1,
  );
  await detail.locator('[data-node-action="close"]').click();

  phase = "guarded authored merge preview";
  let dialog = await mergeSelected(ui, [occurrence("a"), occurrence("b")]);
  await dialog.getByTestId("object-merge-survivor").selectOption("a");
  const baseline = await service.getModel(modelId);
  let plan = await resolveMerge(ui, dialog, "a");
  assert.deepEqual(
    shape(await service.getModel(modelId)),
    shape(baseline),
    "Preview and resolution choices must not edit model objects or views.",
  );
  assert(plan.changes.some((change) => change.kind === "source"));
  assert(plan.conflicts.some((value) => value.code === "NEW_SELF_LINK"));
  assert.equal(plan.proposed.entities.a?.properties.owner, "Orders platform team");
  await dialog.locator(".object-merge-body").evaluate((element) => {
    element.scrollTop = 0;
  });
  await ui.screenshot({ path: path.join(artifacts, "merge-review-desktop.png") });
  await mobile(ui, dialog, "merge-review");
  await dialog.getByTestId("object-merge-cancel").click();
  assert.deepEqual(
    shape(await service.getModel(modelId)),
    shape(baseline),
    "Cancelling a reviewed merge must preserve all model state.",
  );

  phase = "mixed-type equivalence class";
  await chooseNodes(ui, [occurrence("a")]);
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#merge-objects").click();
  dialog = ui.locator("#object-merge-dialog");
  await dialog.getByTestId("object-merge-origin").selectOption("class");
  await dialog.getByTestId("object-merge-type").selectOption("");
  assert(
    await dialog.getByTestId("object-merge-preview").isDisabled(),
    "A mixed-type class cannot merge into one type.",
  );
  await dialog.getByTestId("object-merge-type").selectOption("process");
  assert.equal(await dialog.locator("input[data-merge-member]:checked").count(), 2);
  await dialog.getByTestId("object-merge-origin").selectOption("choose");
  await dialog.getByTestId("object-merge-type").selectOption("process");
  assert.equal(
    await dialog.locator("input[data-merge-member]:checked").count(),
    0,
    "Filtering model objects must not select every object for merging.",
  );
  await dialog.getByTestId("object-merge-cancel").click();

  phase = "stale merge review";
  dialog = await mergeSelected(ui, [occurrence("a"), occurrence("b")]);
  await dialog.getByTestId("object-merge-survivor").selectOption("a");
  plan = await resolveMerge(ui, dialog, "a");
  const external = await service.apply(modelId, {
    ...guard(await service.getModel(modelId)),
    operations: [{ kind: "updateEntity", entityId: "finish", label: "Fulfil verified order" }],
  });
  await dialog.getByTestId("object-merge-apply").waitFor();
  await ui.waitForFunction(
    () =>
      document.querySelector<HTMLButtonElement>('[data-testid="object-merge-apply"]')?.disabled ===
      true,
  );
  const rejected = await fetch(`${app.url}/api/models/${modelId}/object-merge/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
    body: JSON.stringify({ planId: plan.planId, requestId: "stale-browser-review" }),
  });
  assert.equal(rejected.status, 409);
  assert.equal((await service.getModel(modelId)).checksum, external.checksum);
  plan = await resolveMerge(ui, dialog, "a");
  const before = await service.getModel(modelId);
  const camera = await ui
    .locator("#canvas-host svg.sprotty-graph > g[transform]")
    .first()
    .getAttribute("transform");
  assert(camera);
  const applied = await applyMerge(ui, dialog);
  const after = await poll(modelId, (value) => !value.document.entities.b);
  assert.deepEqual(after.document, applied.result.snapshot.document);
  assert.deepEqual(after.document, plan.proposed);
  assert.equal(after.document.identityAliases?.entities.b, "a");
  assert.equal(after.document.entities.a?.properties.owner, "Orders platform team");
  assert(!after.document.relationships["a-b"]);
  assert.equal(after.document.views.recipe?.sources?.[0]?.recipe?.parameters.start, "a");
  for (const view of Object.values(after.document.views))
    assert(!Object.values(view.nodes).some((value) => value.entityId === "b"));
  assert.equal(new URL(ui.url()).searchParams.get("view"), "main");
  assert.equal(
    await ui
      .locator("#canvas-host svg.sprotty-graph > g[transform]")
      .first()
      .getAttribute("transform"),
    camera,
    "Applying a merge must preserve the canvas camera.",
  );
  await ui.screenshot({ path: path.join(artifacts, "merge-applied.png") });
  await ui.locator("#undo-edit").click();
  const undone = await poll(modelId, (value) => !!value.document.entities.b);
  await saved(ui);
  assert.deepEqual(
    shape(undone),
    shape(before),
    "Undo restores exact views, sources, relationships and aliases.",
  );
  await ui.locator("#redo-edit").click();
  const redone = await poll(modelId, (value) => !value.document.entities.b);
  await saved(ui);
  assert.deepEqual(shape(redone), shape(after), "Redo restores the exact applied identity merge.");
  const replayResponse = await fetch(`${app.url}/api/models/${modelId}/object-merge/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
    body: JSON.stringify(applied.command),
  });
  assert.equal(replayResponse.status, 200);
  const replayed = (await replayResponse.json()) as ObjectMergeApplyResult;
  assert.equal(replayed.replayed, true);
  assert.equal((await service.getModel(modelId)).checksum, redone.checksum);
  observations.authoredMerge = {
    conflicts: plan.conflicts.length,
    affectedViews: plan.changes.filter((value) => value.kind === "view").length,
    exactUndoRedo: true,
    staleRejected: true,
    replaySafe: true,
  };

  phase = "selection-generated typed view";
  snapshot = await service.getModel(modelId);
  const startOccurrence = occurrenceOf(snapshot, "start");
  await ui.locator(`[data-node-id="node:${startOccurrence}"]`).dblclick();
  await ui.locator('#node-action-dialog [data-node-action="generate-view"]').click();
  let generated = ui.locator("#view-dialog");
  await generated.waitFor();
  assert.equal(
    await generated.getByTestId("prefill-recipe").inputValue(),
    "any.expand-neighborhood",
  );
  await generated.locator("#view-preset").selectOption("process");
  const available = await generated
    .locator("#view-preset option")
    .evaluateAll((elements) => elements.map((element) => (element as HTMLOptionElement).value));
  assert.deepEqual(
    new Set(available),
    new Set(
      selectionViewTypes(snapshot.document, profile, ["start"])
        .filter((value) => value.compatible)
        .map((value) => value.id),
    ),
  );
  await generated.getByTestId("prefill-recipe").selectOption("archimate.event-process");
  assert.equal(await generated.locator('[data-prefill-parameter="start"]').inputValue(), "start");
  await generated.locator("#view-name").fill("Generated event process");
  await genericPreview(generated);
  assert.equal((await service.getModel(modelId)).checksum, snapshot.checksum);
  await generated.getByTestId("prefill-save-source").check();
  await generated.locator(".prefill-query > summary").click();
  assert.match((await generated.getByTestId("prefill-parameters").textContent()) ?? "", /start/);
  await generated.evaluate((element) => {
    element.scrollTop = 0;
  });
  await ui.screenshot({ path: path.join(artifacts, "generate-selection-desktop.png") });
  await mobile(ui, generated, "generate-selection");
  await generated.locator("#view-submit").click();
  await generated.waitFor({ state: "hidden" });
  await saved(ui);
  const generatedSnapshot = await poll(modelId, (value) =>
    Object.values(value.document.views).some((view) => view.name === "Generated event process"),
  );
  const created = Object.values(generatedSnapshot.document.views).find(
    (view) => view.name === "Generated event process",
  );
  assert(created);
  assert(created.sources?.[0]?.recipe);
  assert.equal(created.generation?.policy, "review");
  assert(
    Object.values(created.nodes).some(
      (value) => value.entityId === "start" && created.generation?.support.nodes[value.id]?.manual,
    ),
  );
  assert.deepEqual(generatedSnapshot.document.entities, snapshot.document.entities);
  assert.deepEqual(generatedSnapshot.document.relationships, snapshot.document.relationships);

  phase = "generic connected and disconnected selections";
  await open(ui, modelId);
  snapshot = await service.getModel(modelId);
  const inMain = (id: string) => occurrenceOf(snapshot, id);
  await chooseNodes(ui, [inMain("start"), inMain("finish")]);
  await ui.locator("#edit-menu-trigger").click();
  await ui
    .locator("#editor-actions-dialog")
    .getByRole("button", { name: "Generate view from selection…", exact: true })
    .click();
  generated = ui.locator("#view-dialog");
  await generated.waitFor();
  await generated.locator("#view-preset").selectOption("process");
  for (const recipeId of ["any.expand-neighborhood", "any.connect-selected"]) {
    await generated.getByTestId("prefill-recipe").selectOption(recipeId);
    for (const id of ["start", "finish"]) {
      const original = generated.locator(`[data-prefill-node-candidate="${id}"]`);
      assert(await original.isChecked());
      assert(
        await original.isDisabled(),
        "Original selections are required in both generic templates.",
      );
    }
    const additional = generated.locator('[data-prefill-node-candidate="a"]');
    assert(await additional.isEnabled(), "Additional generic seeds remain editable.");
    await additional.check();
    assert.equal(
      await generated.locator('[data-prefill-parameter="seeds"] input:checked').count(),
      3,
    );
    await additional.uncheck();
  }
  assert.equal(
    await generated.locator('[data-prefill-parameter="seeds"] input:checked').count(),
    2,
  );
  await genericPreview(generated);
  await generated.getByTestId("prefill-save-source").check();
  await generated.locator("#view-name").fill("Connecting selected objects");
  await generated.locator("#view-submit").click();
  await generated.waitFor({ state: "hidden" });
  await saved(ui);
  const pathSnapshot = await poll(modelId, (value) =>
    Object.values(value.document.views).some((view) => view.name === "Connecting selected objects"),
  );
  const pathView = Object.values(pathSnapshot.document.views).find(
    (view) => view.name === "Connecting selected objects",
  );
  assert(pathView);
  assert.deepEqual(pathView.sources?.[0]?.recipe?.parameters.seeds, ["finish", "start"]);
  assert.equal(pathView.sources?.[0]?.viewTypeId, "general");
  await open(ui, modelId);
  snapshot = await service.getModel(modelId);
  await chooseNodes(ui, [inMain("start"), inMain("isolated")]);
  await ui.locator("#edit-menu-trigger").click();
  await ui
    .locator("#editor-actions-dialog")
    .getByRole("button", { name: "Generate view from selection…", exact: true })
    .click();
  generated = ui.locator("#view-dialog");
  await generated.locator("#view-preset").selectOption("process");
  const assertReusedSeeds = async () => {
    assert.equal(
      await generated.getByTestId("prefill-recipe").inputValue(),
      "any.connect-selected",
    );
    const checked = await generated
      .locator('[data-prefill-parameter="seeds"] input:checked')
      .evaluateAll((elements) =>
        elements
          .map((element) => (element as HTMLInputElement).dataset.prefillNodeCandidate)
          .sort(),
      );
    assert.deepEqual(checked, ["finish", "isolated", "start"]);
    const parameters = JSON.parse(
      (await generated.getByTestId("prefill-parameters").textContent()) ?? "{}",
    );
    assert.deepEqual(
      parameters.seeds,
      ["finish", "isolated", "start"],
      "The executable query includes every original selection after reuse.",
    );
    for (const id of ["start", "isolated"]) {
      assert(await generated.locator(`[data-prefill-node-candidate="${id}"]`).isDisabled());
    }
    assert(await generated.locator('[data-prefill-node-candidate="finish"]').isEnabled());
  };
  await generated.getByRole("button", { name: "Reuse last settings", exact: true }).click();
  await assertReusedSeeds();
  // Remove an added root, then restore the saved source. Neither reuse path may
  // replace the disconnected original with the previous successful selection.
  await generated.locator('[data-prefill-node-candidate="finish"]').uncheck();
  const connectingSource = required(pathView.sources?.[0], "The connecting source must be saved.");
  await generated
    .getByTestId("prefill-saved-recipe")
    .selectOption(`${pathView.id}\u0000${connectingSource.id}`);
  await assertReusedSeeds();
  await generated.getByTestId("prefill-preview").click();
  await generated.locator('[data-query-failure="PREFILL_DISCONNECTED"]').waitFor();
  assert(await generated.locator("#view-submit").isDisabled());
  assert(!((await generated.locator(".prefill-error").textContent()) ?? "").includes("jq: error"));
  await generated.locator("#cancel-view").click();
  assert.equal((await service.getModel(modelId)).checksum, snapshot.checksum);
  observations.selectionViews = {
    singleDetailEntry: true,
    multiContextEntry: true,
    automaticAnchors: true,
    selectedMembershipManual: true,
    structuredSeedReuse: true,
    originalGenericSeedsRequired: true,
    lastAndSavedReusePreserveOriginalSeeds: true,
    disconnectedCannotApply: true,
  };

  phase = "equivalence join and detach controls";
  await chooseNodes(ui, [inMain("start"), inMain("isolated")]);
  await ui.locator("#edit-menu-trigger").click();
  await ui
    .locator("#editor-actions-dialog")
    .getByRole("button", { name: "Merge selected objects…", exact: true })
    .click();
  dialog = ui.locator("#object-merge-dialog");
  await dialog.waitFor();
  const linking = ui.waitForResponse((value) =>
    new URL(value.url()).pathname.endsWith("/equivalence/preview"),
  );
  await dialog.getByTestId("object-equivalence-join").click();
  const linkingPlan = (await (await linking).json()) as ObjectMergePlan;
  assert(linkingPlan.canApply);
  const linked = await applyMerge(ui, dialog);
  assert(
    linked.result.snapshot.document.entities.start &&
      linked.result.snapshot.document.entities.isolated,
  );
  assert(
    Object.values(linked.result.snapshot.document.relationships).some(
      (value) => value.type === same && new Set([value.sourceId, value.targetId]).has("isolated"),
    ),
  );
  await chooseNodes(ui, [inMain("isolated")]);
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#merge-objects").click();
  dialog = ui.locator("#object-merge-dialog");
  await dialog.getByTestId("object-merge-membership").waitFor();
  const detaching = ui.waitForResponse((value) =>
    new URL(value.url()).pathname.endsWith("/equivalence/preview"),
  );
  await dialog.getByTestId("object-equivalence-detach").click();
  let detachedPlan = (await (await detaching).json()) as ObjectMergePlan;
  if (!detachedPlan.canApply) detachedPlan = await resolveMerge(ui, dialog, "isolated");
  assert(detachedPlan.canApply);
  const detached = await applyMerge(ui, dialog);
  assert(
    !Object.values(detached.result.snapshot.document.relationships).some(
      (value) => value.type === same && new Set([value.sourceId, value.targetId]).has("isolated"),
    ),
  );
  assert(detached.result.snapshot.document.entities.isolated);
  observations.equivalenceControls = {
    joinReviewed: true,
    detachReviewed: true,
    objectIdentitiesPreserved: true,
  };

  await ui.close();
  await app.close();
  app = undefined;
  phase = "native fixture";
  native = await workflowFixture();
  const framework = native.framework;
  const base = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    title: "Order evidence",
    description: "Synthetic review example",
    createdAt: "2026-11-28T12:00:00.000Z",
    updatedAt: "2026-11-28T12:00:00.000Z",
    retiredAt: null,
    tags: {},
    metadata: {},
    ...extra,
  });
  const originalMarkdown =
    "Order review\n============\n\nUse __explicit evidence__ before acceptance.\n\n- [x] Inputs agreed\n- [ ] Decision recorded\n\n| Item | Owner |\n| --- | --- |\n| Order | Operations |\n\n";
  const unsupportedMarkdown =
    '<!-- keep exact authored comment -->\n\n# Legacy evidence\n\n[Reference][evidence]\n\n[evidence]: https://example.com/evidence "Do not remove"\n\n<script>window.__markdownUnsafe = true</script>\n<a href="javascript:alert(1)">Unsafe link</a>\n';
  await framework.create("project", base("project", { relations: { partOf: null } }));
  await framework.create(
    "feature",
    base("first", {
      relations: { project: "project", commitment: { goals: [] } },
      metadata: { first: true },
    }),
    originalMarkdown,
  );
  await framework.create(
    "feature",
    base("second", {
      relations: { project: "project", commitment: { goals: [] } },
      metadata: { second: true },
    }),
    "# Additional evidence\n\nKeep **second record** details.\n",
  );
  await framework.create(
    "feature",
    base("legacy", { relations: { project: "project", commitment: { goals: [] } } }),
    unsupportedMarkdown,
  );
  await framework.create(
    "scenario",
    base("scenario", {
      relations: {
        project: "project",
        partOf: null,
        dependsOn: [],
        commitment: { features: ["first", "second"] },
      },
    }),
    "# Recorded scenario\n",
  );
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: framework.config,
    facade: framework,
  });
  app = await startServer({
    ...host,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const nativeService = app.service,
    backend = nativeService.repository;
  assert(backend instanceof DotLocalRepository);
  const nativeId = "native-identity-review";
  let nativeSnapshot = await nativeService.createModel({
    id: nativeId,
    name: "Native feature review",
    profileId: "structree",
  });
  const first = (await backend.getSource(nativeId, "feature", "first")).entityId;
  const second = (await backend.getSource(nativeId, "feature", "second")).entityId;
  const legacy = (await backend.getSource(nativeId, "feature", "legacy")).entityId;
  const scenario = (await backend.getSource(nativeId, "scenario", "scenario")).entityId;
  assert(first && second && legacy && scenario, "All native source identities must exist.");
  nativeSnapshot = await nativeService.apply(nativeId, {
    ...guard(nativeSnapshot),
    operations: [
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: [first, second, legacy, scenario],
        includeRelations: true,
      },
      { kind: "createView", viewId: "secondary", name: "Native verification scope" },
      {
        kind: "includeObjects",
        viewId: "secondary",
        entityIds: [second, scenario],
        includeRelations: true,
      },
    ],
  });
  const nativeOccurrence = (id: string) => occurrenceOf(nativeSnapshot, id);
  const peer = await nativeService.createModel({
    id: "native-shared-peer",
    name: "Shared project model",
    profileId: "structree",
  });
  await nativeService.apply(peer.document.id, {
    ...guard(peer),
    operations: [
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: [second, scenario],
        includeRelations: true,
      },
    ],
  });
  const nativeUI = await newPage();
  await open(nativeUI, nativeId);
  phase = "native Markdown inspector and details";
  await chooseNodes(nativeUI, [nativeOccurrence(first)]);
  await nativeUI
    .locator('[data-testid="inspector-markdown-body"] .studio-markdown h1')
    .waitFor({ state: "attached" });
  await nativeUI.locator(`[data-node-id="node:${nativeOccurrence(first)}"]`).dblclick();
  const nativeDetail = nativeUI.locator("#node-action-dialog");
  await nativeDetail.locator('[data-testid="node-markdown-body"] .studio-markdown table').waitFor();
  assert.equal(
    await nativeDetail.locator('[data-testid="node-markdown-body"] input[type="checkbox"]').count(),
    2,
  );
  await nativeUI.screenshot({ path: path.join(artifacts, "markdown-detail.png") });
  await nativeDetail.locator('[data-node-action="properties"]').click();
  let editor = nativeUI.locator("#source-editor");
  await editor.getByTestId("markdown-editor").waitFor();
  await editor.locator('[data-markdown-mode="visual"]').waitFor();
  const storedBefore = await backend.getSource(nativeId, "feature", "first");
  await editor.locator('[data-markdown-mode-button="source"]').click();
  assert.equal(await editor.locator("#source-markdown").inputValue(), storedBefore.body);
  const sourceHeight = await editor
    .locator("#source-markdown")
    .evaluate((element) => element.getBoundingClientRect().height);
  assert(sourceHeight >= 350, "The Markdown source field should have room for sustained editing.");
  await editor.locator('[data-markdown-mode-button="preview"]').click();
  await editor.locator('[data-markdown-mode-button="visual"]').click();
  assert.equal(
    await editor.locator("#source-markdown").inputValue(),
    storedBefore.body,
    "Viewing all editor modes must preserve exact raw Markdown.",
  );
  await editor.getByTestId("markdown-editor").scrollIntoViewIfNeeded();
  await nativeUI.screenshot({ path: path.join(artifacts, "markdown-editor-desktop.png") });
  await mobile(nativeUI, editor, "markdown-editor");
  await editor.locator("#close-source-editor").click();
  assert.equal(
    (await backend.getSource(nativeId, "feature", "first")).checksum,
    storedBefore.checksum,
  );
  await nativeUI.locator(`[data-node-id="node:${nativeOccurrence(first)}"]`).dblclick();
  await nativeUI.locator('#node-action-dialog [data-node-action="properties"]').click();
  editor = nativeUI.locator("#source-editor");
  await editor.locator('[data-markdown-mode="visual"]').waitFor();
  const rich = editor.locator('.tiptap[contenteditable="true"]');
  await rich.click();
  await rich.press("Control+End");
  await rich.press("Enter");
  await rich.pressSequentially("Additional approved evidence.");
  await editor.getByRole("button", { name: "Save source", exact: true }).click();
  await editor.waitFor({ state: "hidden" });
  await saved(nativeUI);
  const edited = await backend.getSource(nativeId, "feature", "first");
  assert.match(edited.body, /Additional approved evidence\./);
  assert.match(edited.body, /\*\*explicit evidence\*\*/);
  assert.match(edited.body, /\[x\] Inputs agreed/);
  assert.match(edited.body, /\| Item/);

  phase = "unsupported Markdown preservation and sanitization";
  await nativeUI.locator(`[data-node-id="node:${nativeOccurrence(legacy)}"]`).dblclick();
  await nativeUI.locator('[data-testid="node-markdown-body"] .studio-markdown').waitFor();
  assert.equal(await nativeUI.evaluate(() => "__markdownUnsafe" in window), false);
  assert.equal(
    await nativeUI
      .locator(
        '[data-testid="node-markdown-body"] script, [data-testid="node-markdown-body"] a[href^="javascript:"]',
      )
      .count(),
    0,
  );
  await nativeUI.locator('#node-action-dialog [data-node-action="properties"]').click();
  editor = nativeUI.locator("#source-editor");
  await editor.locator('[data-markdown-mode="source"]').waitFor();
  assert(await editor.locator('[data-markdown-mode-button="visual"]').isDisabled());
  const legacyBody = (await backend.getSource(nativeId, "feature", "legacy")).body;
  assert.equal(await editor.locator("#source-markdown").inputValue(), legacyBody);
  await editor.locator("#source-markdown").fill(`${legacyBody}\nAdditional raw evidence.\n`);
  await editor.getByRole("button", { name: "Save source", exact: true }).click();
  await editor.waitFor({ state: "hidden" });
  await saved(nativeUI);
  assert.equal(
    (await backend.getSource(nativeId, "feature", "legacy")).body,
    `${legacyBody}\nAdditional raw evidence.\n`,
  );
  observations.markdown = {
    authoredInspectorAndDetail: true,
    nativeInspectorAndDetail: true,
    visualEditor: true,
    uneditedRawPreserved: true,
    unsupportedSourcePreserved: true,
    scriptSanitized: true,
    sourceHeight,
  };

  phase = "native merge body and shared-model review";
  nativeSnapshot = await nativeService.getModel(nativeId);
  const sourceBefore = await Promise.all(
    ["first", "second"].map((id) => backend.getSource(nativeId, "feature", id)),
  );
  const bytesBefore = await Promise.all(
    sourceBefore.map((source) =>
      readFile(
        path.join(required(native, "Native fixture remains open.").directory, source.path),
        "utf8",
      ),
    ),
  );
  dialog = await mergeSelected(nativeUI, [nativeOccurrence(first), nativeOccurrence(second)]);
  await dialog.getByTestId("object-merge-survivor").selectOption(first);
  const nativePlan = await resolveMerge(nativeUI, dialog, first);
  assert(nativePlan.nativeChanges?.length);
  assert(nativePlan.peerChanges?.some((value) => value.modelId === peer.document.id));
  await dialog.getByTestId("object-merge-native-changes").waitFor();
  await dialog.getByTestId("object-merge-peer-changes").waitFor();
  for (let index = 0; index < sourceBefore.length; index++)
    assert.equal(
      await readFile(
        path.join(
          required(native, "Native fixture remains open.").directory,
          required(sourceBefore[index], "Source index must exist.").path,
        ),
        "utf8",
      ),
      bytesBefore[index],
    );
  const changedSource = dialog.locator('[data-native-change="first"]');
  await changedSource.locator("summary").first().click();
  await changedSource.getByText("Markdown body", { exact: true }).click();
  await changedSource.locator(".studio-markdown").last().waitFor();
  const renderedBody = changedSource.locator(".studio-markdown").last();
  assert.equal(
    await renderedBody
      .locator("strong")
      .first()
      .evaluate((element) => getComputedStyle(element).display),
    "inline",
    "Bold Markdown must remain inline in the merge comparison.",
  );
  await changedSource.scrollIntoViewIfNeeded();
  await nativeUI.screenshot({ path: path.join(artifacts, "native-merge-markdown-review.png") });
  const nativeApplied = await applyMerge(nativeUI, dialog);
  assert(nativeApplied.result.native);
  const combined = await backend.getSource(nativeId, "feature", "first");
  assert.match(combined.body, /Additional approved evidence/);
  assert.match(combined.body, /second record/);
  const scenarioSource = await backend.getSource(nativeId, "scenario", "scenario");
  assert.deepEqual(
    (scenarioSource.object.relations as { commitment: { features: string[] } }).commitment.features,
    ["first"],
  );
  const peerAfter = await nativeService.getModel(peer.document.id);
  assert(
    !Object.values(required(peerAfter.document.views.main, "Peer main view exists.").nodes).some(
      (value) => value.entityId === second,
    ),
  );
  assert.equal(
    (await nativeService.getModel(nativeId)).document.identityAliases?.entities[second],
    first,
  );
  observations.nativeMerge = {
    nativeSources: nativePlan.nativeChanges.length,
    peerModels: nativePlan.peerChanges?.length,
    explicitCombinedMarkdown: true,
    nativeInboundLinksRewritten: true,
    savedOnlyAfterReview: true,
  };
  assert.deepEqual(cspViolations, []);
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(artifacts, "observations.json"),
    `${JSON.stringify({ observations, errors, cspViolations }, null, 2)}\n`,
  );
  console.log(JSON.stringify({ ok: true, artifacts, observations }, null, 2));
} catch (error) {
  if (page && !page.isClosed()) {
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
    await writeFile(path.join(artifacts, "failure.html"), await page.content()).catch(
      () => undefined,
    );
  }
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, cspViolations }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await native?.close();
  await rm(directory, { recursive: true, force: true });
}
