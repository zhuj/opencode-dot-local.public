/** Native Structree creation/editing regression for identity, optional fields and managed dates. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceMutationResult } from "#diagram/dot-local/storage-contracts.js";
import { startServer } from "#diagram/server/api.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts = path.join(repository, ".tmp/structree-creation-ui");
await mkdir(artifacts, { recursive: true });
const native = await workflowFixture();
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
const timestamp = (value: unknown) => {
  assert.equal(typeof value, "string");
  const result = Date.parse(value as string);
  assert(Number.isFinite(result));
  return result;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

try {
  const now = new Date();
  await native.framework.create("project", {
    id: "creation-fixture",
    name: "creation-fixture",
    title: "Creation fixture project",
    description: "Existing native source for browser setup",
    createdAt: now,
    updatedAt: now,
    retiredAt: null,
    tags: {},
    metadata: {},
    relations: { partOf: null },
  });
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: native.framework.config,
    facade: native.framework,
  });
  app = await startServer({
    ...host,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const backend = app.service.repository;
  assert(backend instanceof DotLocalRepository);
  const [primary] = await app.service.listModels();
  assert(primary);
  const sourcePath = `${app.url}/api/storages/${encodeURIComponent(primary.id)}/sources`;
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  ui.on("pageerror", (error) => errors.push(`[${phase}] ${error.message}`));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(`[${phase}] ${message.text()}`);
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const panel = ui.locator("#storage-panel"),
    editor = ui.locator("#source-editor");
  const field = (name: string) => editor.locator(`[data-source-path="${name}"]`);
  const row = (title: string) =>
    panel.locator(".storage-result").filter({ has: ui.getByText(title, { exact: true }) });
  const raw = async () => {
    if (!(await editor.locator("#source-header-json").isVisible()))
      await editor.getByText("Advanced JSON", { exact: true }).click();
    return JSON.parse(await editor.locator("#source-header-json").inputValue()) as Record<
      string,
      unknown
    >;
  };
  const noManagedFields = async () => {
    for (const name of ["createdAt", "updatedAt"])
      assert.equal(
        await field(name).count(),
        0,
        `${name} must not be an editable generated field.`,
      );
    const value = await raw();
    assert(
      !Object.hasOwn(value, "createdAt") && !Object.hasOwn(value, "updatedAt"),
      "Advanced JSON must not expose server-managed timestamps for editing.",
    );
    return value;
  };
  const assertRetirementOptional = async () => {
    const retirement = field("retiredAt");
    await retirement.waitFor();
    assert.notEqual(await retirement.getAttribute("aria-required"), "true");
    assert(
      !(await retirement.evaluate((element) => {
        const field = element.closest(".source-field");
        if (!field) throw new Error("Retirement field container is missing.");
        return [...field.querySelectorAll(".source-field-badge")].some(
          (badge) => badge.textContent === "Required",
        );
      })),
      "A nullable blank retirement date must not be marked Required.",
    );
  };
  const newSource = async () => {
    await panel.getByRole("button", { name: "New source", exact: true }).click();
    await editor.waitFor();
    await field("id").waitFor();
  };
  const save = async (method: "POST" | "PUT", id?: string) => {
    let endpoint = sourcePath;
    if (method === "PUT") {
      assert(id);
      endpoint = `${sourcePath}/project/${encodeURIComponent(id)}`;
    }
    const response = ui.waitForResponse(
      (candidate) => candidate.request().method() === method && candidate.url() === endpoint,
    );
    const started = Date.now();
    await editor.getByRole("button", { name: "Save source", exact: true }).click();
    const result = await response;
    assert(result.ok(), `Source write failed: ${await result.text()}`);
    const request = result.request().postDataJSON() as { object: Record<string, unknown> };
    assert(
      !Object.hasOwn(request.object, "createdAt") && !Object.hasOwn(request.object, "updatedAt"),
      "Source writes must omit managed timestamps.",
    );
    const body = (await result.json()) as SourceMutationResult;
    assert(!("committed" in body), "The source projection must complete.");
    await editor.waitFor({ state: "hidden" });
    return { body, request, started, finished: Date.now() };
  };
  await ui.goto(`${app.url}/?model=${encodeURIComponent(primary.id)}&view=%40all`);
  await ui.locator("#canvas-host svg.sprotty-graph").waitFor();
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#view-display-settings > summary").click();
  await ui.locator("#presentation-mode").selectOption("structree");
  await ui.locator("#view-menu > summary").click();
  if (!(await ui.locator("#storage-open").isVisible()))
    await ui.locator("#workspace-menu > summary").click();
  await ui.locator("#storage-open").click();
  await panel.getByLabel(/^Source type/).waitFor();
  const listing = ui.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === `/api/storages/${primary.id}/sources` &&
      url.searchParams.get("type") === "project"
    );
  });
  await panel.getByLabel(/^Source type/).selectOption("project");
  await listing;

  phase = "generated editable identity and required marks";
  await newSource();
  const firstId = await field("id").inputValue();
  assert(uuid.test(firstId));
  assert(await field("id").isEditable());
  assert.equal(await field("id").getAttribute("aria-required"), "true");
  await assertRetirementOptional();
  await noManagedFields();
  await field("id").fill("user-chosen-project-id");
  assert.equal((await raw()).id, "user-chosen-project-id");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await editor.waitFor({ state: "hidden" });
  await newSource();
  const generatedId = await field("id").inputValue();
  assert(uuid.test(generatedId));
  assert.notEqual(generatedId, firstId);
  await assertRetirementOptional();
  await noManagedFields();
  check(
    "New sources receive distinct editable UUIDs, real required fields stay marked, and retirement is optional",
  );

  phase = "create without authored retirement or timestamps";
  await field("name").fill("created-through-structree");
  await field("title").fill("Created through Structree");
  await field("description").fill(
    "Created from the native form without authored system timestamps.",
  );
  const draft = await noManagedFields();
  delete draft.retiredAt;
  await editor.locator("#source-header-json").fill(JSON.stringify(draft, null, 2));
  await editor.getByText("Advanced JSON", { exact: true }).click();
  await ui.screenshot({ path: path.join(artifacts, "create-desktop.png"), fullPage: true });
  await ui.setViewportSize({ width: 390, height: 844 });
  await editor.getByRole("button", { name: "Save source", exact: true }).scrollIntoViewIfNeeded();
  assert(
    await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "The creation dialog must not create page overflow.",
  );
  assert(await editor.getByRole("button", { name: "Save source", exact: true }).isVisible());
  await ui.screenshot({ path: path.join(artifacts, "create-narrow.png"), fullPage: true });
  await ui.setViewportSize({ width: 1440, height: 1000 });
  const created = await save("POST");
  assert.equal(created.body.source.id, generatedId);
  assert(
    !Object.hasOwn(created.request.object, "retiredAt"),
    "Creation must work with an omitted retirement date.",
  );
  const persisted = await backend.getSource(primary.id, "project", generatedId);
  assert.equal(persisted.object.retiredAt, null);
  const createdAt = timestamp(persisted.object.createdAt),
    updatedAt = timestamp(persisted.object.updatedAt);
  assert(createdAt >= created.started - 1000 && createdAt <= created.finished + 1000);
  assert(updatedAt >= created.started - 1000 && updatedAt <= created.finished + 1000);
  observations.created = {
    id: generatedId,
    createdAt: persisted.object.createdAt,
    updatedAt: persisted.object.updatedAt,
    retiredAt: persisted.object.retiredAt,
  };
  check(
    "Timestamp-free creation persists server dates and a null retirement date; desktop and narrow dialogs remain usable",
  );

  phase = "edit preserves creation time and advances update time";
  await row("Created through Structree").waitFor();
  await row("Created through Structree")
    .getByRole("button", { name: "Open source", exact: true })
    .click();
  await field("id").waitFor();
  assert.equal(await field("id").inputValue(), generatedId);
  assert(!(await field("id").isEditable()));
  await assertRetirementOptional();
  await noManagedFields();
  await field("title").fill("Edited through Structree");
  await editor.getByText("Advanced JSON", { exact: true }).click();
  const edited = await save("PUT", generatedId);
  const after = await backend.getSource(primary.id, "project", generatedId);
  assert.equal(after.object.title, "Edited through Structree");
  assert.equal(after.object.createdAt, persisted.object.createdAt);
  assert(
    timestamp(after.object.updatedAt) > updatedAt,
    "A source edit must advance its server-managed update time.",
  );
  assert(
    timestamp(after.object.updatedAt) >= edited.started - 1000 &&
      timestamp(after.object.updatedAt) <= edited.finished + 1000,
  );
  assert.equal(after.object.retiredAt, null);
  await row("Edited through Structree")
    .getByRole("button", { name: "Open source", exact: true })
    .click();
  await field("title").waitFor();
  assert.equal(await field("title").inputValue(), "Edited through Structree");
  await noManagedFields();
  await ui.screenshot({ path: path.join(artifacts, "edit-managed-fields.png"), fullPage: true });
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  check(
    "Edit forms and Advanced JSON omit managed dates; saves preserve createdAt and refresh updatedAt",
  );

  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await Promise.all(
    ["failure.json", "failure.png", "failure-body.txt"].map((name) =>
      rm(path.join(artifacts, name), { force: true }),
    ),
  );
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, checks, observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(`${JSON.stringify({ ok: true, artifacts, checks }, null, 2)}\n`);
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  if (page)
    await writeFile(
      path.join(artifacts, "failure-body.txt"),
      (await page
        .locator("body")
        .textContent()
        .catch(() => "Unavailable")) ?? "",
    );
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: error instanceof Error ? error.stack : String(error),
        checks,
        observations,
        errors,
        cspViolations,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await native.close();
}
