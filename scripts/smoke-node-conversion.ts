/** Real Chromium regression for reviewed concept generation, specialization, link mapping and merge continuation. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { ModelSnapshot, Operation, Profile } from "#diagram/contracts.js";
import type {
  ObjectConversionPlan,
  ObjectMergeApplyResult,
  ObjectMergePlan,
} from "#diagram/object-merge/service.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const root = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a real Chromium executable.");
const artifacts =
  process.env.NODE_CONVERSION_ARTIFACTS ?? path.join(root, ".tmp/node-conversion-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "node-conversion-browser-"));
const profileDirectory = path.join(directory, "profiles");
await mkdir(profileDirectory);
const fixture: Profile = {
  id: "conversion-ui",
  version: "1.0.0",
  label: "Conversion test",
  description: "Typed links and restricted views for the browser regression.",
  dependencies: [{ id: "universal", version: "1.0.0" }],
  nodeReferences: ["universal:concept"],
  constraints: [],
  nodeTypes: [
    {
      id: "item",
      label: "Specialized item",
      shape: "rect",
      color: "#345678",
      properties: {
        code: { type: "string", label: "Code", required: true },
        effort: { type: "number", label: "Effort", minimum: 0, default: 0 },
      },
    },
  ],
  edgeTypes: [
    {
      id: "concept-link",
      label: "Concept link",
      sources: ["universal:concept"],
      targets: ["universal:concept"],
      allowSelf: false,
    },
    {
      id: "concept-to-item",
      label: "Concept to item",
      sources: ["universal:concept"],
      targets: ["item"],
      allowSelf: false,
    },
    {
      id: "connect",
      label: "Specialized connection",
      sources: ["item"],
      targets: ["item"],
      allowSelf: false,
      properties: { strength: { type: "number", label: "Strength", minimum: 0, default: 1 } },
    },
  ],
  viewTypes: [
    {
      id: "concepts",
      label: "Concepts only",
      nodeTypes: ["universal:concept"],
      edgeTypes: ["concept-link"],
    },
  ],
};
await writeFile(path.join(profileDirectory, "conversion.json"), JSON.stringify(fixture));
const app = await startServer({
  dataDirectory: path.join(directory, "models"),
  profileDirectory,
  port: 0,
  publicDirectory: path.join(root, "dist/editor"),
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  violations: unknown[] = [],
  checks: string[] = [];
const modelId = "conversion-ui-model";
const qualified = (id: string) => `conversion-ui:${id}`;
function required<T>(value: T | undefined, message: string): T {
  assert(value !== undefined, message);
  return value;
}
const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
const check = (text: string) => {
  checks.push(text);
  process.stdout.write(`PASS ${text}\n`);
};
const applyOperations = async (operations: Operation[]) =>
  app.service.apply(modelId, { ...guard(await app.service.getModel(modelId)), operations });
const occurrenceOf = (snapshot: ModelSnapshot, id: string, viewId = "main") => {
  const view = snapshot.document.views[viewId];
  assert(view, `Expected fixture view ${viewId}`);
  const occurrence = Object.values(view.nodes).find((node) => node.entityId === id);
  assert(occurrence, `Expected ${id} in ${viewId}`);
  return occurrence.id;
};
async function saved(ui: Page) {
  await ui.locator('#save-state[data-saving="false"]').filter({ hasText: /Saved/ }).waitFor();
  await ui.locator("#new-view:not([disabled])").waitFor({ state: "attached" });
}
async function select(ui: Page, ids: string[]) {
  await saved(ui);
  const snapshot = await app.service.getModel(modelId);
  for (const [index, id] of ids.entries())
    await ui
      .locator(`[data-node-id="node:${occurrenceOf(snapshot, id)}"]`)
      .click({ modifiers: index ? ["Shift"] : [] });
}
async function conversionAction(ui: Page, ids: string[]) {
  await select(ui, ids);
  await ui.locator("#edit-menu-trigger").click();
  await ui.locator("#editor-actions-dialog").locator('[data-action-id="convert-concepts"]').click();
  const dialog = ui.locator("#object-conversion-dialog");
  await dialog.waitFor();
  return dialog;
}
async function preview(ui: Page, dialog: Locator): Promise<ObjectConversionPlan> {
  const response = ui.waitForResponse(
    (value) =>
      new URL(value.url()).pathname.endsWith("/object-conversion/preview") &&
      value.request().method() === "POST",
  );
  await dialog.getByTestId("object-conversion-preview").click();
  const received = await response;
  assert.equal(received.status(), 200, await received.text());
  const result = (await received.json()) as ObjectConversionPlan;
  await dialog.locator('[data-testid="object-conversion-review"] h3').first().waitFor();
  return result;
}
async function applyConversion(ui: Page, dialog: Locator): Promise<ObjectMergeApplyResult> {
  const response = ui.waitForResponse(
    (value) =>
      new URL(value.url()).pathname.endsWith("/object-conversion/apply") &&
      value.request().method() === "POST",
  );
  await dialog.getByTestId("object-conversion-apply").click();
  const received = await response;
  assert.equal(received.status(), 200, await received.text());
  const result = (await received.json()) as ObjectMergeApplyResult;
  await ui.locator('#object-conversion-dialog[data-conversion-state="applied"]').waitFor();
  await saved(ui);
  return result;
}
async function mergePreview(ui: Page, dialog: Locator): Promise<ObjectMergePlan> {
  const response = ui.waitForResponse(
    (value) =>
      new URL(value.url()).pathname.endsWith("/object-merge/preview") &&
      value.request().method() === "POST",
  );
  await dialog.getByTestId("object-merge-preview").click();
  const received = await response;
  assert.equal(received.status(), 200, await received.text());
  return (await received.json()) as ObjectMergePlan;
}

try {
  let snapshot = await app.service.createModel({
    id: modelId,
    name: "Conversion review",
    profileId: "universal",
  });
  const profile = app.service.getModelProfile(snapshot.document);
  const concept = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "concept",
  )?.id;
  const same = profile.edgeTypes.find((type) => type.universalKind === "is-the-same")?.id;
  assert(concept && same);
  snapshot = await applyOperations([
    {
      kind: "createEntity",
      entity: {
        id: "a",
        type: concept,
        label: "First concept",
        properties: { code: "A", notes: "Retain A" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "b",
        type: concept,
        label: "Second concept",
        properties: { code: "B", notes: "Retain B" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "c",
        type: concept,
        label: "Duplicate item",
        properties: { notes: "Retain C" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "d",
        type: qualified("item"),
        label: "Existing endpoint",
        properties: { code: "D", effort: 2 },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "e",
        type: qualified("item"),
        label: "Equivalent existing item",
        properties: { code: "E", effort: 3 },
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "ab",
        type: qualified("concept-link"),
        sourceId: "a",
        targetId: "b",
        properties: { notes: "Retain AB" },
      },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "cd",
        type: qualified("concept-to-item"),
        sourceId: "c",
        targetId: "d",
        properties: { notes: "Retain CD" },
      },
    },
    {
      kind: "createRelationship",
      relationship: { id: "ce", type: same, sourceId: "c", targetId: "e", properties: {} },
    },
    {
      kind: "includeObjects",
      viewId: "main",
      entityIds: ["a", "b", "c", "d", "e"],
      includeRelations: true,
    },
    { kind: "createView", viewId: "second", name: "Other saved appearances" },
    { kind: "includeObjects", viewId: "second", entityIds: ["c", "d"], includeRelations: true },
    {
      kind: "createView",
      viewId: "restricted",
      name: "Concept-only review",
      viewTypeId: qualified("concepts"),
    },
    { kind: "includeObjects", viewId: "restricted", entityIds: ["a", "b"], includeRelations: true },
  ]);
  snapshot = await applyOperations([
    ...["a", "b", "c", "d", "e"].map(
      (id, index): Operation => ({
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: occurrenceOf(snapshot, id),
        bounds: {
          x: 60 + (index % 3) * 260,
          y: 80 + Math.floor(index / 3) * 220,
          width: 185,
          height: 85,
        },
      }),
    ),
  ]);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => errors.push(`${phase}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${phase}: ${message.text()}`);
  });
  await observeContentSecurityPolicy(page, violations);
  await page.goto(`${app.url}/?model=${modelId}&view=main`);
  await saved(page);
  await page.locator("#zoom-fit").click();

  phase = "generate equivalent concept from a specialized node";
  const original = await app.service.getModel(modelId);
  await page.locator(`[data-node-id="node:${occurrenceOf(original, "d")}"]`).dblclick();
  await page.locator('#node-action-dialog [data-node-action="generate-concept"]').click();
  let dialog = page.locator("#object-conversion-dialog");
  await dialog.waitFor();
  assert.equal(
    await dialog.getByTestId("object-conversion-mode").inputValue(),
    "equivalent-concept",
  );
  assert.equal(
    await dialog
      .getByTestId("object-conversion-mode")
      .locator('option[value="in-place"]')
      .evaluate((option) => (option as HTMLOptionElement).disabled),
    true,
  );
  let plan = await preview(page, dialog);
  assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
  assert.equal(
    (await app.service.getModel(modelId)).checksum,
    original.checksum,
    "Preview cannot write the model.",
  );
  assert.deepEqual(plan.proposed.entities.d, original.document.entities.d);
  assert.equal(plan.nodeChanges.length, 1);
  assert.equal(plan.nodeChanges[0]?.toTypeId, concept);
  const conceptId = plan.resultingEntityIds[0];
  assert(conceptId, "The plan must identify its generated concept.");
  const generated = await applyConversion(page, dialog);
  assert.equal(generated.snapshot.document.entities[conceptId]?.type, concept);
  assert.deepEqual(generated.snapshot.document.entities.d, original.document.entities.d);
  assert(
    Object.values(generated.snapshot.document.relationships).some(
      (link) =>
        link.type === same &&
        [link.sourceId, link.targetId].includes("d") &&
        [link.sourceId, link.targetId].includes(conceptId),
    ),
  );
  await dialog.getByTestId("object-conversion-cancel").click();
  check(
    "Any node can generate a separately reviewed equivalent concept without changing its source.",
  );

  phase = "explicit mapping and required fields";
  await select(page, ["c"]);
  await page.locator("#inspector-convert-concept").click();
  dialog = page.locator("#object-conversion-dialog");
  await dialog.waitFor();
  await dialog.getByTestId("object-conversion-target").selectOption(qualified("item"));
  const beforeConversion = await app.service.getModel(modelId);
  plan = await preview(page, dialog);
  assert.equal(plan.canApply, false);
  assert(await dialog.getByTestId("object-conversion-apply").isDisabled());
  assert(plan.diagnostics.some((item) => item.severity === "error"));
  assert.equal((await app.service.getModel(modelId)).checksum, beforeConversion.checksum);
  await dialog
    .locator('[data-conversion-owner="node:c"][data-conversion-property="code"]')
    .fill("C");
  await dialog
    .locator('[data-conversion-owner="node:c"][data-conversion-property="effort"]')
    .fill("8");
  await dialog.locator('[data-conversion-link-type="cd"]').selectOption(qualified("connect"));
  plan = await preview(page, dialog);
  assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
  assert(plan.affectedViews.some((view) => view.viewId === "second"));
  assert.equal(plan.proposed.relationships.cd?.type, qualified("connect"));
  assert.deepEqual(plan.proposed.entities.c?.metadata?.objectConversionSource, {
    id: "c",
    type: concept,
    properties: required(beforeConversion.document.entities.c, "The source concept exists")
      .properties,
  });
  assert.equal(plan.proposed.entities.c?.properties.effort, 8);
  await dialog.locator(".object-merge-body").evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: path.join(artifacts, "conversion-preview-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await dialog.evaluate(
      (element) =>
        element.scrollWidth <= element.clientWidth + 1 &&
        element.getBoundingClientRect().right <= innerWidth + 1,
    ),
    "The conversion dialog and its contents fit a mobile viewport.",
  );
  await page.screenshot({ path: path.join(artifacts, "conversion-preview-mobile.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  check(
    "Invalid properties and incompatible incident links block apply until explicit fields and link mappings are reviewed.",
  );

  phase = "stale preview fence";
  await applyOperations([
    { kind: "updateEntity", entityId: "d", label: "Updated external endpoint" },
  ]);
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLButtonElement>('[data-testid="object-conversion-apply"]')
        ?.disabled === true,
  );
  plan = await preview(page, dialog);
  assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
  check(
    "A concurrent model change invalidates the conversion preview and requires a fresh review.",
  );

  phase = "in-place conversion and merge continuation";
  const beforeApplied = await app.service.getModel(modelId),
    secondBefore = structuredClone(
      required(beforeApplied.document.views.second, "The second view exists").nodes,
    );
  const converted = await applyConversion(page, dialog);
  assert.equal(converted.snapshot.document.entities.c?.type, qualified("item"));
  assert.equal(converted.snapshot.document.relationships.cd?.type, qualified("connect"));
  assert.deepEqual(converted.snapshot.document.views.second?.nodes, secondBefore);
  assert.deepEqual(converted.snapshot.document.entities.c?.metadata?.objectConversionSource, {
    id: "c",
    type: concept,
    properties: required(beforeApplied.document.entities.c, "The source concept still exists")
      .properties,
  });
  const convertedChecksum = (await app.service.getModel(modelId)).checksum;
  await dialog.getByTestId("object-conversion-continue-merge").click();
  const merge = page.locator("#object-merge-dialog");
  await merge.waitFor();
  assert.equal(
    await merge.locator("input[data-merge-member]:checked").count(),
    2,
    "Continue to merge selects the compatible equivalence group.",
  );
  assert.equal(
    (await app.service.getModel(modelId)).checksum,
    convertedChecksum,
    "Opening merge cannot save another change.",
  );
  await merge.getByTestId("object-merge-survivor").selectOption("c");
  let mergePlan = await mergePreview(page, merge);
  for (let round = 0; !mergePlan.canApply && round < 4; round++) {
    assert(
      !mergePlan.diagnostics.some((item) => item.severity === "error"),
      JSON.stringify(mergePlan.diagnostics),
    );
    for (const conflict of mergePlan.conflicts.filter((conflict) => !conflict.resolved)) {
      const choice = merge.locator(
        `[data-merge-conflict="${conflict.id}"] select[data-merge-resolution]`,
      );
      const candidate = conflict.values.findIndex((value) => value.memberId === "c");
      if (conflict.allowedChoices.includes("member") && candidate >= 0)
        await choice.selectOption(`member:${candidate}`);
      else if (conflict.allowedChoices.includes("drop")) await choice.selectOption("drop");
      else if (conflict.allowedChoices.includes("retain")) await choice.selectOption("retain");
      else throw new Error(`Unexpected merge conflict ${conflict.code}`);
    }
    mergePlan = await mergePreview(page, merge);
  }
  assert.equal(mergePlan.canApply, true, JSON.stringify(mergePlan.conflicts));
  const mergeResponse = page.waitForResponse(
    (value) =>
      new URL(value.url()).pathname.endsWith("/object-merge/apply") &&
      value.request().method() === "POST",
  );
  await merge.getByTestId("object-merge-apply").click();
  const mergedResponse = await mergeResponse;
  assert.equal(mergedResponse.status(), 200, await mergedResponse.text());
  await page.locator('#object-merge-dialog[data-merge-state="applied"]').waitFor();
  const merged = await app.service.getModel(modelId);
  assert(merged.document.entities.c);
  assert(!merged.document.entities.e);
  await merge.getByTestId("object-merge-cancel").click();
  check(
    "In-place conversion preserves identities and all appearances; Continue to merge opens a separate conflict-resolution preview.",
  );

  phase = "all-view validation and source-preserving related copies";
  dialog = await conversionAction(page, ["a", "b"]);
  await dialog.getByTestId("object-conversion-target").selectOption(qualified("item"));
  await dialog.locator('[data-conversion-link-type="ab"]').selectOption(qualified("connect"));
  const beforeCopies = await app.service.getModel(modelId);
  plan = await preview(page, dialog);
  assert.equal(plan.canApply, false);
  assert(
    plan.affectedViews.some((view) => view.viewId === "restricted" && view.blocked),
    "A non-current typed view must block an incompatible in-place conversion.",
  );
  assert(
    await dialog.locator('[data-conversion-view="restricted"][data-blocked="true"]').isVisible(),
  );
  assert.equal((await app.service.getModel(modelId)).checksum, beforeCopies.checksum);
  await dialog.getByTestId("object-conversion-mode").selectOption("related");
  plan = await preview(page, dialog);
  assert.equal(plan.canApply, true, JSON.stringify(plan.diagnostics));
  for (const id of ["a", "b"])
    assert.deepEqual(plan.proposed.entities[id], beforeCopies.document.entities[id]);
  assert.deepEqual(plan.proposed.relationships.ab, beforeCopies.document.relationships.ab);
  assert.deepEqual(plan.proposed.views.restricted, beforeCopies.document.views.restricted);
  const copied = plan.relationshipChanges.find((change) => change.sourceRelationshipId === "ab");
  assert(copied);
  assert(
    plan.resultingEntityIds.includes(copied.sourceId) &&
      plan.resultingEntityIds.includes(copied.targetId),
  );
  assert.equal(copied.toTypeId, qualified("connect"));
  await applyConversion(page, dialog);
  const copies = await app.service.getModel(modelId);
  for (const id of ["a", "b"])
    assert.deepEqual(copies.document.entities[id], beforeCopies.document.entities[id]);
  assert.deepEqual(copies.document.relationships.ab, beforeCopies.document.relationships.ab);
  assert.deepEqual(copies.document.views.restricted, beforeCopies.document.views.restricted);
  assert.equal(plan.nodeChanges.length, 2);
  assert.equal(plan.relationshipChanges.filter((change) => change.equivalence).length, 2);
  await dialog.getByTestId("object-conversion-cancel").click();
  check(
    "Every view is validated; related mode copies selected concepts and links while preserving source data and incompatible views.",
  );

  phase = "existing merge entry point";
  await select(page, ["a"]);
  await page.locator("#edit-menu-trigger").click();
  await page
    .locator("#editor-actions-dialog")
    .getByRole("button", { name: "Equivalence & merge…", exact: true })
    .click();
  await page.locator("#object-merge-dialog").getByTestId("object-merge-convert").click();
  dialog = page.locator("#object-conversion-dialog");
  await dialog.waitFor();
  assert.equal(await dialog.getByTestId("object-conversion-mode").inputValue(), "in-place");
  await dialog.getByTestId("object-conversion-cancel").click();
  check("The existing equivalence and merge workflow can begin a concept conversion.");

  assert.deepEqual(errors, [], "The browser must have no page or console errors.");
  assert.deepEqual(violations, [], "The browser must have no content security policy violations.");
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ checks, errors, violations }, null, 2),
  );
} catch (error) {
  process.stderr.write(`FAILED ${phase}: ${error instanceof Error ? error.stack : error}\n`);
  if (page)
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, checks, errors, violations }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
