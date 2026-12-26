/** Focused first-class view Sources smoke. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { parse as parseYaml } from "yaml";
import type { ModelSnapshot } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceList, SourceMutationResult } from "#diagram/dot-local/storage-contracts.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repositoryPath = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to the Chromium executable.");
const artifacts =
  process.env.DOMAIN_SOURCES_UI_ARTIFACTS ??
  path.join(repositoryPath, ".tmp/domain-sources-ui-smoke");
await mkdir(artifacts, { recursive: true });
const native = await workflowFixture();
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [];
const cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};

try {
  const now = new Date("2026-11-28T12:00:00.000Z");
  await native.framework.create("project", {
    id: "source-ui-project",
    name: "source-ui-project",
    title: "Sources shared project",
    description: "Browser smoke fixture",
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
    publicDirectory: path.join(repositoryPath, "dist/editor"),
  });
  const { service } = app;
  const url = app.url;
  const backend = service.repository;
  assert(backend instanceof DotLocalRepository);
  const [primary] = await service.listModels();
  assert(primary);
  await backend.createSource(primary.id, {
    type: "node:universal:annotation",
    object: {
      id: "source-ui-note",
      type: "universal:annotation",
      label: "Sources shared annotation",
      properties: { text: "One canonical note" },
    },
  });
  const target = await service.createModel({
    id: "source-ui-target",
    name: "Source target model",
    profileId: "universal",
  });
  const targetId = target.document.id;
  const viewId = "source-review";
  const referenceId = viewReferenceId(targetId, viewId);
  const sourcePath = `${app.url}/api/storages/${targetId}/sources`;
  let primaryBefore = await service.getModel(primary.id);
  if (!primaryBefore.document.views.main)
    primaryBefore = await service.apply(primary.id, {
      expectedRevision: primaryBefore.document.revision,
      expectedChecksum: primaryBefore.checksum,
      operations: [
        { kind: "createView", viewId: "main", name: "Workspace board", viewTypeId: "general" },
      ],
    });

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
  await observeContentSecurityPolicy(ui, cspViolations);
  const panel = ui.locator("#storage-panel");
  const editor = ui.locator("#source-editor");
  const model = () => service.getModel(primary.id);
  const activeIsPrimary = async () =>
    assert.equal(await ui.locator("#top-model").textContent(), primary.name);
  const waitModel = async (check: (snapshot: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 15_000;
    do {
      const current = await model();
      if (check(current)) return current;
      await Bun.sleep(30);
    } while (Date.now() < deadline);
    throw new Error(`The source result did not settle during ${phase}.`);
  };
  let browsing = primary.id;
  const browse = async (storageId: string) => {
    if (!(await panel.isVisible())) {
      if (!(await ui.locator("#storage-open").isVisible()))
        await ui.locator("#workspace-menu > summary").click();
      await ui.locator("#storage-open").click();
      await panel.getByLabel(/^Source storage/).waitFor();
      browsing = primary.id;
    }
    if (browsing !== storageId) {
      const response = ui.waitForResponse(
        (response) => response.url() === `${url}/api/storages/${storageId}/source-types`,
      );
      await panel.getByLabel(/^Source storage/).selectOption(storageId);
      assert.equal((await response).status(), 200);
      await panel.getByLabel(/^Source type/).waitFor();
      browsing = storageId;
    }
    assert.equal(await panel.getByLabel(/^Source storage/).inputValue(), storageId);
    await activeIsPrimary();
  };
  const selectType = async (type: string): Promise<SourceList> => {
    const response = ui.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === `/api/storages/${browsing}/sources` &&
        url.searchParams.get("type") === type
      );
    });
    await panel.getByLabel(/^Source type/).selectOption(type);
    return (await response).json() as Promise<SourceList>;
  };
  const row = (label: string) =>
    panel.locator(".storage-result").filter({ has: ui.getByText(label, { exact: true }) });
  const save = async (method: "POST" | "PUT") => {
    const response = ui.waitForResponse(
      (response) =>
        response.request().method() === method &&
        response.url() === (method === "POST" ? sourcePath : `${sourcePath}/view/${viewId}`),
    );
    await editor.getByRole("button", { name: "Save source", exact: true }).click();
    const result = await response;
    assert(result.ok(), `Source save failed: ${await result.text()}`);
    const body = (await result.json()) as SourceMutationResult;
    assert(!("committed" in body));
    await editor.waitFor({ state: "hidden" });
    return body;
  };

  phase = "browse shared native and domain sources";
  await ui.goto(`${app.url}/?model=${encodeURIComponent(primary.id)}&view=main`, {
    waitUntil: "networkidle",
  });
  await ui.locator("#canvas-host svg.sprotty-graph").waitFor();
  await browse(primary.id);
  const nativePrimary = await selectType("project");
  await row("Sources shared project").waitFor();
  const domainPrimary = await selectType("node:universal:annotation");
  await row("Sources shared annotation").waitFor();
  await browse(targetId);
  const nativePeer = await selectType("project");
  await row("Sources shared project").waitFor();
  const domainPeer = await selectType("node:universal:annotation");
  await row("Sources shared annotation").waitFor();
  const identities = (list: SourceList) =>
    list.objects.map((source) => ({
      id: source.id,
      entityId: source.entityId,
      checksum: source.checksum,
    }));
  assert.deepEqual(identities(nativePeer), identities(nativePrimary));
  assert.deepEqual(identities(domainPeer), identities(domainPrimary));
  observations.sharedRows = {
    native: identities(nativePeer),
    domain: identities(domainPeer),
    activeModelUnchanged: true,
  };

  phase = "create a first-class view source";
  await selectType("view");
  await panel.getByRole("button", { name: "New source", exact: true }).click();
  await editor.locator('[data-source-path="id"]').fill(viewId);
  await editor.locator('[data-source-path="name"]').fill("Remote review");
  await editor.getByLabel("Add to current view", { exact: true }).uncheck();
  assert.equal(await editor.locator("#source-markdown").isVisible(), false);
  const created = await save("POST");
  assert.equal(created.source.entityId, referenceId);
  assert.deepEqual(created.source.object, {
    id: viewId,
    name: "Remote review",
    nodes: {},
    edges: {},
  });
  assert.equal((await model()).document.entities[referenceId], undefined);
  await activeIsPrimary();

  phase = "edit the view source without changing its identity";
  await row("Remote review").getByRole("button", { name: "Open source", exact: true }).click();
  assert.equal(await editor.locator('[data-source-path="id"]').getAttribute("readonly"), "");
  await editor.locator('[data-source-path="name"]').fill("Reviewed remote scope");
  const edited = await save("PUT");
  assert.equal(edited.source.entityId, referenceId);
  assert.notEqual(edited.source.checksum, created.source.checksum);
  assert.deepEqual(edited.source.object, {
    id: viewId,
    name: "Reviewed remote scope",
    nodes: {},
    edges: {},
  });
  assert.deepEqual((await model()).document.views.main, primaryBefore.document.views.main);
  await activeIsPrimary();
  observations.viewSource = { created: created.source, edited: edited.source };

  phase = "add the remote view to the active model";
  await row("Reviewed remote scope")
    .getByRole("button", { name: "Add to view", exact: true })
    .click();
  await panel.waitFor({ state: "hidden" });
  const attached = await waitModel((snapshot) =>
    Object.values(snapshot.document.views.main?.nodes ?? {}).some(
      (node) => node.entityId === referenceId,
    ),
  );
  assert.deepEqual(attached.document.entities[referenceId]?.properties, {
    modelId: targetId,
    viewId,
  });
  assert.equal(
    Object.values(attached.document.entities).filter(
      (entity) => entity.properties.modelId === targetId && entity.properties.viewId === viewId,
    ).length,
    1,
  );
  assert.equal(
    Object.values(attached.document.views.main?.nodes ?? {}).filter(
      (node) => node.entityId === referenceId,
    ).length,
    1,
  );
  await ui.locator(`[data-node-id][data-entity-id="${referenceId}"]`).first().waitFor();
  await activeIsPrimary();
  const canonical = parseYaml(
    await readFile(
      path.join(native.directory, ".local", ".objects", "nodes", `${referenceId}.yaml`),
      "utf8",
    ),
  );
  assert.equal(canonical.type, "universal:view");
  assert.deepEqual(canonical.properties, { modelId: targetId, viewId });
  assert.equal(Object.hasOwn(canonical, "nodes"), false);
  await ui.screenshot({ path: path.join(artifacts, "remote-view-reference.png"), fullPage: true });

  phase = "repeat inclusion without duplicating identity or occurrence";
  await browse(targetId);
  await selectType("view");
  await row("Reviewed remote scope")
    .getByRole("button", { name: "Add to view", exact: true })
    .click();
  await panel.waitFor({ state: "hidden" });
  const repeated = await model();
  assert.deepEqual(repeated.document.entities, attached.document.entities);
  assert.deepEqual(repeated.document.views.main, attached.document.views.main);
  observations.reference = { id: referenceId, source: canonical, occurrenceCount: 1 };

  phase = "open the canonical target view";
  await browse(targetId);
  await selectType("view");
  await row("Reviewed remote scope")
    .getByRole("button", { name: "Open view", exact: true })
    .click();
  await panel.waitFor({ state: "hidden" });
  await ui.waitForURL(
    (url) => url.searchParams.get("model") === targetId && url.searchParams.get("view") === viewId,
  );
  assert.equal(await ui.locator("#top-model").textContent(), target.document.name);
  assert.equal(await ui.locator("#view-title").textContent(), "Reviewed remote scope");
  const targetAfter = await service.getModel(targetId);
  assert.deepEqual(targetAfter.document.views[viewId], edited.source.object);
  await ui.screenshot({ path: path.join(artifacts, "opened-target-view.png"), fullPage: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, [], "No CSP violations during editor startup or source editing");
  const result = { status: "passed", observations, errors, cspViolations };
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify(result, null, 2));
  process.stdout.write(
    `${JSON.stringify({ status: result.status, phases: 6, referenceId, artifacts, errors, cspViolations }, null, 2)}\n`,
  );
} catch (error) {
  if (page) {
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
    await writeFile(
      path.join(artifacts, "failure-body.txt"),
      (await page
        .locator("body")
        .textContent()
        .catch(() => "unavailable")) ?? "",
    );
  }
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, cspViolations, observations }, null, 2),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await native.close();
}
