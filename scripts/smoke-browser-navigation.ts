/** Build first, then bun scripts/smoke-browser-navigation.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const root = path.resolve(import.meta.dir, "..");
const artifacts = path.join(root, ".tmp/browser-navigation-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "browser-navigation-"));
const app = await startServer({
  dataDirectory: directory,
  port: 0,
  publicDirectory: path.join(root, "dist/editor"),
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
let expectedLocation: { model: string; view: string; selection: string[] } | undefined;
const navigationChecks: { model: string; view: string; selection: string[]; completed: boolean }[] =
  [];
const errors: string[] = [],
  violations: unknown[] = [],
  checks: string[] = [];
const id = "browser-navigation",
  remote = "browser-navigation-remote";
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};

try {
  const created = await app.service.createModel({
    id,
    name: "Navigation history",
    profileId: "universal",
  });
  await app.service.createModel({ id: remote, name: "Remote destination", profileId: "universal" });
  const profile = app.service.getModelProfile(created.document);
  const viewType = profile.nodeTypes.find((type) => type.special === "view")?.id;
  const relationType = profile.edgeTypes.find((type) => type.universalKind === "relates")?.id;
  assert(viewType && relationType);
  const apply = async (operations: Operation[]) => {
    const base = await app.service.getModel(id);
    return app.service.apply(id, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  const place = (
    viewId: string,
    occurrenceId: string,
    entityId: string,
    x: number,
    y: number,
  ): Operation => ({
    kind: "addNodeOccurrence",
    viewId,
    occurrence: { id: occurrenceId, entityId, x, y, width: 180, height: 80 },
    includeRelations: false,
  });
  const reference = viewReferenceId(remote, "main");
  const seeded = await apply([
    { kind: "createView", viewId: "detail", name: "Detail" },
    { kind: "createView", viewId: "empty", name: "Empty" },
    { kind: "createView", viewId: "doomed", name: "Deleted later" },
    { kind: "createView", viewId: "filter", name: "Temporary filter history" },
    ...["a", "b"].map((entityId) => ({
      kind: "createEntity" as const,
      entity: {
        id: entityId,
        type: "concept",
        label: entityId === "a" ? "Alpha" : "Beta",
        properties: {},
      },
    })),
    ...["a", "b"].map((suffix) => ({
      kind: "createEntity" as const,
      entity: {
        id: `filter-${suffix}`,
        type: "concept",
        label: suffix === "a" ? "Filter Alpha" : "Filter Beta",
        properties: {},
      },
    })),
    {
      kind: "createEntity",
      entity: {
        id: reference,
        type: viewType,
        label: "Remote view",
        properties: { modelId: remote, viewId: "main" },
      },
    },
    {
      kind: "createRelationship",
      relationship: { id: "rel", type: relationType, sourceId: "a", targetId: "b", properties: {} },
    },
    place("main", "a-main", "a", 50, 50),
    place("main", "b-main", "b", 350, 50),
    place("main", "remote-ref", reference, 50, 240),
    place("detail", "a-detail", "a", 50, 50),
    // Keep this selection-history fixture independent of relationship endpoint
    // context, which intentionally retains Alpha in the connected main view.
    place("filter", "a-filter", "filter-a", 50, 50),
    place("filter", "b-filter", "filter-b", 350, 50),
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "rel-main",
        relationshipId: "rel",
        sourceOccurrenceId: "a-main",
        targetOccurrenceId: "b-main",
      },
    },
  ]);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const ui = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page = ui;
  ui.setDefaultTimeout(20_000);
  let holdNextModel = false;
  let releaseModel: (() => void) | undefined;
  await ui.routeWebSocket("**/glsp", (socket) => {
    const backend = socket.connectToServer();
    backend.onMessage((message) => {
      if (holdNextModel) {
        holdNextModel = false;
        releaseModel = () => socket.send(message);
      } else socket.send(message);
    });
  });
  await ui.addInitScript(() => {
    const writes: unknown[] = [];
    Reflect.set(window, "__navigationHistoryWrites", writes);
    const push = history.pushState.bind(history),
      replace = history.replaceState.bind(history);
    history.pushState = (...args) => {
      writes.push({ kind: "push", before: location.href, url: String(args[2]) });
      push(...args);
    };
    history.replaceState = (...args) => {
      writes.push({ kind: "replace", before: location.href, url: String(args[2]) });
      replace(...args);
    };
    window.addEventListener("popstate", () =>
      writes.push({ kind: "popstate", url: location.href }),
    );
  });
  ui.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(ui, violations);
  const node = (occurrenceId: string) =>
    ui.locator(`#canvas-host [data-node-id="node:${occurrenceId}"]`).first();
  const ready = () => ui.locator("#new-view:not(:disabled)").waitFor();
  const length = () => ui.evaluate(() => history.length);
  const selected = () =>
    ui
      .locator("#canvas-host .workspace-node.selected, #canvas-host .link-selected[data-edge-id]")
      .evaluateAll((elements) =>
        elements
          .map(
            (element) =>
              element.getAttribute("data-node-id") ?? element.getAttribute("data-edge-id"),
          )
          .sort(),
      );
  const at = async (model: string, view: string, selection: string[]) => {
    expectedLocation = { model, view, selection };
    const navigationCheck = { ...expectedLocation, completed: false };
    navigationChecks.push(navigationCheck);
    await ui.waitForFunction(
      ({ model, view, selection }) => {
        const params = new URL(location.href).searchParams;
        const actual = [
          ...document.querySelectorAll(
            "#canvas-host .workspace-node.selected, #canvas-host .link-selected[data-edge-id]",
          ),
        ]
          .map(
            (element) =>
              element.getAttribute("data-node-id") ?? element.getAttribute("data-edge-id"),
          )
          .sort();
        return (
          params.get("model") === model &&
          params.get("view") === view &&
          JSON.stringify(params.getAll("select").sort()) === JSON.stringify(selection) &&
          document.querySelector("#views .view-item.active")?.getAttribute("data-view-id") ===
            view &&
          JSON.stringify(actual) === JSON.stringify(selection)
        );
      },
      { model, view, selection: [...selection].sort() },
    );
    await ready();
    navigationCheck.completed = true;
  };
  const choose = async (occurrenceId: string, add = false) => {
    await node(occurrenceId).click({ position: { x: 45, y: 30 }, modifiers: add ? ["Shift"] : [] });
  };
  const view = async (viewId: string) => {
    await ui.locator(`#views .view-item[data-view-id="${viewId}"]`).click();
  };
  const menu = ui.locator("#canvas-context-menu");
  const nodeMenu = async (occurrenceId: string) => {
    await node(occurrenceId).click({ button: "right", position: { x: 45, y: 30 } });
    await menu.waitFor({ state: "visible" });
  };

  await ui.goto(`${app.url}/?model=${id}&view=main`);
  await at(id, "main", []);
  const initialLength = await length();
  const initialMount = await ui.locator(".diagram-mount").getAttribute("id");
  phase = "selection back and forward";
  await choose("a-main");
  await at(id, "main", ["node:a-main"]);
  await choose("b-main");
  await at(id, "main", ["node:b-main"]);
  assert.equal(await length(), initialLength + 2);
  await ui.goBack();
  await at(id, "main", ["node:a-main"]);
  await ui.goBack();
  await at(id, "main", []);
  await ui.goForward();
  await at(id, "main", ["node:a-main"]);
  await ui.goForward();
  await at(id, "main", ["node:b-main"]);
  assert.equal(
    await ui.locator(".diagram-mount").getAttribute("id"),
    initialMount,
    "Selection history must not remount the canvas.",
  );
  assert.equal(
    await length(),
    initialLength + 2,
    "History replay cannot add entries or discard Forward.",
  );
  await choose("a-main", true);
  await at(id, "main", ["node:a-main", "node:b-main"]);
  await ui.goBack();
  await at(id, "main", ["node:b-main"]);
  await ui.goForward();
  await at(id, "main", ["node:a-main", "node:b-main"]);
  await ui.locator("#canvas-host").click({ position: { x: 8, y: 8 } });
  await at(id, "main", []);
  await ui.goBack();
  await at(id, "main", ["node:a-main", "node:b-main"]);
  check(
    "Back/Forward restores single, multiple and empty selections without remounting or adding entries.",
  );

  phase = "atomic usage follow";
  await choose("a-main");
  await at(id, "main", ["node:a-main"]);
  await nodeMenu("a-main");
  await menu.locator('[data-action-id="node-actions"]').click();
  await ui.locator('#node-action-dialog[open] [data-node-action="view:detail"]').click();
  await at(id, "detail", ["node:a-detail"]);
  await ui.goBack();
  await at(id, "main", ["node:a-main"]);
  await ui.goForward();
  await at(id, "detail", ["node:a-detail"]);
  await view("empty");
  await at(id, "empty", []);
  await ui.goBack();
  await at(id, "detail", ["node:a-detail"]);
  await ui.goForward();
  await at(id, "empty", []);
  check(
    "Following a usage records the destination view and selected occurrence as one navigation step.",
  );

  phase = "cross-model reference follow";
  await view("main");
  await ready();
  await choose("remote-ref");
  await at(id, "main", ["node:remote-ref"]);
  await nodeMenu("remote-ref");
  await menu.locator('[data-action-id="open-reference"]').click();
  await at(remote, "main", []);
  await ui.goBack();
  await at(id, "main", ["node:remote-ref"]);
  await ui.goForward();
  await at(remote, "main", []);
  await ui.goBack();
  await at(id, "main", ["node:remote-ref"]);
  check("Reference follow restores both models and the originating reference selection.");

  phase = "rapid history during delayed view load";
  await choose("a-main");
  await at(id, "main", ["node:a-main"]);
  await view("detail");
  await at(id, "detail", ["node:a-detail"]);
  await ui.goBack();
  await at(id, "main", ["node:a-main"]);
  const historyBeforeRapid = await length();
  holdNextModel = true;
  await ui.goForward();
  const deadline = Date.now() + 10_000;
  while (!releaseModel && Date.now() < deadline) await Bun.sleep(10);
  assert(
    releaseModel,
    "The destination's actual GLSP response must be held before traversing Back.",
  );
  await ui.goBack();
  releaseModel();
  await at(id, "main", ["node:a-main"]);
  await ui.goForward();
  await at(id, "detail", ["node:a-detail"]);
  assert.equal(await length(), historyBeforeRapid);
  check(
    "Rapid Back/Forward leaves the latest requested destination active and preserves the Forward entry.",
  );

  phase = "reload and deep linked relationship selection";
  await ui.reload();
  await at(id, "detail", ["node:a-detail"]);
  const edgeURL = new URL(`${app.url}/`);
  edgeURL.searchParams.set("model", id);
  edgeURL.searchParams.set("view", "main");
  edgeURL.searchParams.append("select", "edge:rel-main");
  await ui.goto(edgeURL.href);
  await at(id, "main", ["edge:rel-main"]);
  await ui.reload();
  await at(id, "main", ["edge:rel-main"]);
  assert.deepEqual(await selected(), ["edge:rel-main"]);
  await choose("a-main");
  await at(id, "main", ["node:a-main"]);
  await ui.goBack();
  await at(id, "main", ["edge:rel-main"]);
  assert.equal(
    (await app.service.getModel(id)).checksum,
    seeded.checksum,
    "Navigation and selection are read-only.",
  );
  check("URLs and reload restore node and edge occurrence selections without changing model data.");

  phase = "historical selection hidden by a temporary filter";
  await view("filter");
  await at(id, "filter", []);
  await choose("a-filter");
  await at(id, "filter", ["node:a-filter"]);
  await ui.keyboard.press("Control+f");
  await ui.locator("#filter-options > summary").click();
  await ui.locator("#view-filter-mode").selectOption("visible");
  await ui.locator("#filter-options > summary").click();
  await ui.locator("#find-query").fill("Filter Beta");
  await node("a-filter").waitFor({ state: "detached" });
  await node("b-filter").waitFor();
  await at(id, "filter", []);
  const filteredLength = await length();
  await ui.goBack();
  await at(id, "filter", ["node:a-filter"]);
  assert.equal(await ui.locator("#find-query").inputValue(), "");
  await ui.goForward();
  await at(id, "filter", []);
  assert.equal(await length(), filteredLength);
  assert.equal((await app.service.getModel(id)).checksum, seeded.checksum);
  check("Back reveals a historical selection hidden by a temporary filter and preserves Forward.");

  phase = "removed history destinations";
  await view("doomed");
  await at(id, "doomed", []);
  await view("empty");
  await at(id, "empty", []);
  await apply([{ kind: "deleteView", viewId: "doomed" }]);
  await ui.locator('#views .view-item[data-view-id="doomed"]').waitFor({ state: "detached" });
  await ui.goBack();
  await ui.waitForFunction(() => new URL(location.href).searchParams.get("view") === "@all");
  await ready();
  await ui.goForward();
  await at(id, "empty", []);
  check(
    "Deleted destinations fall back to All model without trapping or discarding Forward navigation.",
  );

  assert.deepEqual(errors, [], "Browser navigation must not produce client errors.");
  assert.deepEqual(
    violations,
    [],
    "Navigation must preserve the application's content security policy.",
  );
  await ui.screenshot({ path: path.join(artifacts, "browser-history.png") });
  await writeFile(
    path.join(artifacts, "results.json"),
    `${JSON.stringify({ status: "passed", checks, errors, violations }, null, 2)}\n`,
  );
} catch (error) {
  const actualLocation = await page
    ?.evaluate(() => ({
      url: location.href,
      writes: Reflect.get(window, "__navigationHistoryWrites"),
      length: history.length,
      selection: [
        ...document.querySelectorAll(
          "#canvas-host .workspace-node.selected, #canvas-host .link-selected[data-edge-id]",
        ),
      ]
        .map(
          (element) => element.getAttribute("data-node-id") ?? element.getAttribute("data-edge-id"),
        )
        .sort(),
    }))
    .catch(() => undefined);
  await page?.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify({ phase, error: String(error), expectedLocation, navigationChecks, actualLocation, checks, errors, violations }, null, 2)}\n`,
  );
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
