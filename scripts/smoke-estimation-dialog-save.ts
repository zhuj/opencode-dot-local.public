/**
 * Full-dialog estimation saves: no-op, field deltas, durability and stale drafts.
 * Build first, then run with CHROMIUM_PATH=/path/to/chromium.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ChangeSet, Operation } from "#diagram/contracts.js";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.ESTIMATION_DIALOG_ARTIFACTS ??
  path.join(repository, ".tmp/estimation-dialog-save-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "estimation-dialog-save-"));
const modelId = "estimation-dialog-save";
const requests: ChangeSet[] = [];
const errors: string[] = [],
  expectedConflicts: string[] = [];
const observations: Record<string, unknown> = {};
let expectingConflict = false,
  phase = "startup";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;

async function within<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out during ${phase}.`)), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({
    id: modelId,
    name: "Dialog save verification",
    profileId: "estimation",
  });
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations: [
      ...estimationExampleOperations(service.getModelProfile(seeded.document)),
      ...["requirements", "scope-analysis-estimate", "follow-up-analysis-estimate"].map(
        (entityId) => ({ kind: "updateEntity" as const, entityId, unsetProperties: ["side"] }),
      ),
      { kind: "updateEntity", entityId: "scope-note", unsetProperties: ["kind", "side"] },
    ],
  });
  const model = () => service.getModel(modelId);
  const apply = async (operations: Operation[]) => {
    const base = await model();
    return service.apply(modelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() !== "error") return;
    if (expectingConflict && message.text().includes("409")) expectedConflicts.push(message.text());
    else errors.push(message.text());
  });
  const changesPath = `/api/models/${modelId}/changes`;
  ui.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === changesPath)
      requests.push(request.postDataJSON() as ChangeSet);
  });
  const node = (id: string) => ui.locator(`[data-estimation-id="${id}"]`);
  const modal = ui.locator(".estimation-dialog[open]");
  const open = async (id: string) => {
    await node(id).focus();
    await ui.waitForFunction(
      (id) =>
        document.querySelector(`[data-estimation-id="${id}"]`)?.getAttribute("aria-selected") ===
        "true",
      id,
    );
    await ui.keyboard.press("Shift+F2");
    await modal.waitFor();
  };
  const save = async () => {
    await modal.getByRole("button", { name: "Save", exact: true }).click();
    await modal.waitFor({ state: "hidden" });
  };
  const waitLabel = (id: string, label: string) =>
    ui.waitForFunction(
      ({ id, label }) =>
        document.querySelector(`[data-estimation-id="${id}"] .estimation-node-label`)
          ?.textContent === label,
      { id, label },
    );
  const unchangedSave = async (id: string) => {
    const before = await model(),
      requestCount = requests.length;
    const undoEnabled = await ui.locator("#undo-edit").isEnabled();
    await open(id);
    await save();
    const after = await model();
    assert.equal(requests.length, requestCount, "Unchanged Save must not submit a mutation.");
    assert.equal(after.checksum, before.checksum);
    assert.equal(after.document.revision, before.document.revision);
    assert.deepEqual(after.document.entities[id], before.document.entities[id]);
    assert.equal(await ui.locator("#undo-edit").isEnabled(), undoEnabled);
  };
  const expectChange = async (operation: Operation, edit: () => Promise<void>) => {
    const before = await model(),
      requestCount = requests.length;
    await edit();
    await save();
    assert.equal(requests.length, requestCount + 1);
    const request = requests[requestCount];
    assert(request);
    assert.equal(request.expectedChecksum, before.checksum);
    assert.equal(request.expectedRevision, before.document.revision);
    assert.deepEqual(request.operations, [operation]);
    const after = await model();
    assert.equal(after.document.revision, before.document.revision + 1);
    return after;
  };

  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await node("release").waitFor();
  await ui.getByRole("button", { name: "Outline", exact: true }).click();

  phase = "unchanged fields preserve absent defaults and history";
  for (const id of [
    "requirements",
    "scope-analysis-estimate",
    "follow-up-analysis-estimate",
    "scope-note",
  ])
    await unchangedSave(id);
  assert.equal((await model()).checksum, seeded.checksum);
  observations.unchangedSaves = { cases: 4, mutationRequests: 0, revisionUnchanged: true };

  phase = "changed title waits for durable receipt and writes only the title";
  const beforeTitle = await model();
  let release!: () => void, intercepted!: (change: ChangeSet) => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const arrived = new Promise<ChangeSet>((resolve) => {
    intercepted = resolve;
  });
  const pattern = `**${changesPath}`;
  await ui.route(pattern, async (route) => {
    const change = route.request().postDataJSON() as ChangeSet;
    intercepted(change);
    await held;
    await route.continue();
  });
  try {
    await open("requirements");
    await modal.getByLabel("Node title", { exact: true }).fill("Reviewed scope");
    await modal.getByRole("button", { name: "Save", exact: true }).click();
    const request = await within(arrived);
    assert.deepEqual(request.operations, [
      { kind: "updateEntity", entityId: "requirements", label: "Reviewed scope" },
    ]);
    assert.equal((await model()).checksum, beforeTitle.checksum);
    assert(await modal.isVisible(), "A real edit stays open until durability is acknowledged.");
    assert(await modal.getByRole("button", { name: "Save", exact: true }).isDisabled());
    assert(await modal.getByRole("button", { name: "Cancel", exact: true }).isDisabled());
    release();
    await modal.waitFor({ state: "hidden" });
  } finally {
    release();
    await ui.unroute(pattern);
  }
  assert.equal((await model()).document.entities.requirements?.label, "Reviewed scope");
  assert.deepEqual((await model()).document.entities.requirements?.properties, {});
  await ui.locator("#undo-edit").click();
  await waitLabel("requirements", "Agree on scope");
  await ui.locator("#redo-edit").click();
  await waitLabel("requirements", "Reviewed scope");
  await unchangedSave("requirements");
  observations.titleSave = { minimalDelta: true, waitedForReceipt: true, undoRedo: true };

  phase = "story point edits and explicit clearing";
  const estimateId = "scope-analysis-estimate";
  let after = await expectChange(
    { kind: "updateEntity", entityId: estimateId, properties: { mostLikely: 3 } },
    async () => {
      await open(estimateId);
      await modal.getByLabel("Most likely (SP)", { exact: true }).fill("3");
    },
  );
  assert.deepEqual(after.document.entities[estimateId]?.properties, {
    optimistic: 1,
    mostLikely: 3,
    pessimistic: 4,
  });
  after = await expectChange(
    {
      kind: "updateEntity",
      entityId: estimateId,
      unsetProperties: ["optimistic", "mostLikely", "pessimistic"],
    },
    async () => {
      await open(estimateId);
      for (const label of ["Optimistic (SP)", "Most likely (SP)", "Pessimistic (SP)"])
        await modal.getByLabel(label, { exact: true }).fill("");
    },
  );
  assert.deepEqual(after.document.entities[estimateId]?.properties, {});
  await unchangedSave(estimateId);
  after = await expectChange(
    {
      kind: "updateEntity",
      entityId: estimateId,
      properties: { optimistic: 0, mostLikely: 0, pessimistic: 0 },
    },
    async () => {
      await open(estimateId);
      for (const label of ["Optimistic (SP)", "Most likely (SP)", "Pessimistic (SP)"])
        await modal.getByLabel(label, { exact: true }).fill("0");
    },
  );
  assert.deepEqual(after.document.entities[estimateId]?.properties, {
    optimistic: 0,
    mostLikely: 0,
    pessimistic: 0,
  });
  observations.points = { partialDelta: true, clearToUnknown: true, explicitZero: true };

  phase = "explicit changes back to optional defaults are retained";
  await expectChange(
    {
      kind: "updateEntity",
      entityId: "requirements",
      properties: { description: "Review boundary", side: "left" },
    },
    async () => {
      await open("requirements");
      await modal.getByLabel("Scope and notes", { exact: true }).fill("Review boundary");
      await modal.getByLabel("Branch side", { exact: true }).selectOption("left");
    },
  );
  after = await expectChange(
    {
      kind: "updateEntity",
      entityId: "requirements",
      properties: { description: "", side: "auto" },
    },
    async () => {
      await open("requirements");
      await modal.getByLabel("Scope and notes", { exact: true }).fill("");
      await modal.getByLabel("Branch side", { exact: true }).selectOption("auto");
    },
  );
  assert.deepEqual(after.document.entities.requirements?.properties, {
    description: "",
    side: "auto",
  });
  await unchangedSave("requirements");
  await expectChange(
    { kind: "updateEntity", entityId: "scope-note", properties: { kind: "warning" } },
    async () => {
      await open("scope-note");
      await modal.getByLabel("Note kind", { exact: true }).selectOption("warning");
    },
  );
  await expectChange(
    { kind: "updateEntity", entityId: "scope-note", properties: { kind: "comment" } },
    async () => {
      await open("scope-note");
      await modal.getByLabel("Note kind", { exact: true }).selectOption("comment");
    },
  );
  await unchangedSave("scope-note");
  observations.optionalDefaults = { absentPreserved: true, explicitClearPreserved: true };

  phase = "unchanged save never overwrites a pending external update";
  await open("requirements");
  const requestsBeforeExternal = requests.length;
  const external = await apply([
    {
      kind: "updateEntity",
      entityId: "requirements",
      label: "External scope",
      properties: { description: "External description" },
    },
  ]);
  await save();
  assert.equal(requests.length, requestsBeforeExternal);
  assert.equal((await model()).checksum, external.checksum);
  await waitLabel("requirements", "External scope");
  observations.externalNoOp = { mutationRequests: 0, externalUpdatePreserved: true };

  phase = "changed stale draft retains conflict semantics";
  await open("requirements");
  await modal.getByLabel("Node title", { exact: true }).fill("My stale draft");
  const concurrent = await apply([
    {
      kind: "updateEntity",
      entityId: "requirements",
      properties: { description: "Concurrent description" },
    },
  ]);
  await ui.waitForFunction(() =>
    document.querySelector("[data-estimation-form-status]")?.textContent?.includes("model changed"),
  );
  expectingConflict = true;
  const conflictResponse = ui.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === changesPath && response.request().method() === "POST",
  );
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await conflictResponse).status(), 409);
  await ui.waitForFunction(() =>
    document.querySelector("[data-estimation-form-status]")?.textContent?.startsWith("Not saved."),
  );
  assert.equal(
    await modal.getByLabel("Node title", { exact: true }).inputValue(),
    "My stale draft",
  );
  assert.equal((await model()).checksum, concurrent.checksum);
  assert(await modal.getByRole("button", { name: "Save", exact: true }).isEnabled());
  assert(await modal.getByRole("button", { name: "Cancel", exact: true }).isEnabled());
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  await modal.waitFor({ state: "hidden" });
  expectingConflict = false;
  observations.staleDraft = {
    rejectedWith409: true,
    draftRetained: true,
    externalUpdatePreserved: true,
  };

  assert.deepEqual(errors, []);
  const beforeReload = await model();
  await ui.reload();
  await node("requirements").waitFor();
  assert.equal((await model()).checksum, beforeReload.checksum);
  const result = {
    status: "passed",
    observations,
    mutationRequests: requests.length,
    errors,
    expectedConflicts,
  };
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify({ ...result, artifacts }, null, 2)}\n`);
} catch (error) {
  if (app)
    await writeFile(
      path.join(artifacts, "failure-model.json"),
      JSON.stringify(await app.service.getModel(modelId), null, 2),
    ).catch(() => undefined);
  if (page)
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      { phase, error: String(error), requests, observations, errors, expectedConflicts },
      null,
      2,
    ),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
