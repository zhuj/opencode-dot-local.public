/** Build first, then run with CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-view-refresh-ui.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.VIEW_REFRESH_UI_ARTIFACTS ?? path.join(repository, ".tmp/view-refresh-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "view-refresh-ui-"));
const modelId = "view-refresh-ui";
const targets: string[] = [],
  completed: string[] = [],
  httpTargets: string[] = [],
  failedRequests: string[] = [],
  errors: string[] = [];
const modelReads: unknown[] = [],
  modelFrames: unknown[] = [];
let phase = "fixture",
  restore: (() => void) | undefined,
  releaseHeld: (() => void) | undefined;
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function bounded<T>(promise: Promise<T>, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
function membership(snapshot: ModelSnapshot, viewId: string) {
  const view = snapshot.document.views[viewId];
  assert(view);
  return structuredClone({
    nodes: view.nodes,
    edges: view.edges,
    sourceMembership: view.sourceMembership,
  });
}
function members(snapshot: ModelSnapshot, viewId: string): string[] {
  return Object.values(membership(snapshot, viewId).nodes)
    .map((node) => node.entityId)
    .sort();
}
function node(id: string, bucket: string): Operation {
  return {
    kind: "createEntity",
    entity: { id, type: "topic", label: id, properties: {}, metadata: { bucket } },
  };
}
const refreshTarget = (url: string) =>
  new URL(url).pathname.match(/^\/api\/models\/view-refresh-ui\/views\/([^/]+)\/refresh$/)?.[1];

try {
  const server = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  app = server;
  const service = server.service;
  const apply = async (operations: Operation[]) => {
    const before = await service.getModel(modelId);
    return service.apply(modelId, {
      expectedRevision: before.document.revision,
      expectedChecksum: before.checksum,
      operations,
    });
  };
  await service.createModel({ id: modelId, name: "Lazy view refresh", profileId: "mindmap" });
  let seeded = await apply([
    node("manual", "manual"),
    node("a-seed", "a"),
    node("b-seed", "b"),
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "manual-node", entityId: "manual", x: 80, y: 80, width: 180, height: 75 },
    },
    { kind: "createView", viewId: "view-a", name: "View A" },
    { kind: "createView", viewId: "view-b", name: "View B" },
  ]);
  // Saving rules is explicit work. Start tracking only after both initial memberships exist.
  for (const bucket of ["a", "b"]) {
    seeded = await service.setViewSources(modelId, `view-${bucket}`, {
      expectedRevision: seeded.document.revision,
      expectedChecksum: seeded.checksum,
      sources: [
        {
          id: `source-${bucket}`,
          nodeFilters: [{ field: "metadata", path: ["bucket"], operator: "equals", value: bucket }],
        },
      ],
    });
  }
  const originalA = membership(seeded, "view-a"),
    originalB = membership(seeded, "view-b");
  seeded = await apply([node("a-later", "a"), node("b-later", "b")]);
  assert.deepEqual(membership(seeded, "view-a"), originalA);
  assert.deepEqual(membership(seeded, "view-b"), originalB);

  const originalRefresh = service.refreshViewSources;
  let holdNextA = false;
  const held = deferred<AbortSignal>(),
    aborted = deferred<void>(),
    settled = deferred<void>();
  service.refreshViewSources = async (id, viewId, options = {}) => {
    assert.equal(id, modelId);
    targets.push(viewId);
    if (holdNextA && viewId === "view-a") {
      holdNextA = false;
      const signal = options.signal;
      assert(signal, "The HTTP refresh must supply its disconnect signal.");
      let cleanup = () => {};
      try {
        await new Promise<never>((_, reject) => {
          const cancel = () => {
            aborted.resolve();
            reject(signal.reason ?? new DOMException("Refresh cancelled", "AbortError"));
          };
          const timer = setTimeout(
            () => reject(new Error("The superseded refresh was not cancelled.")),
            10_000,
          );
          cleanup = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", cancel);
          };
          releaseHeld = () => reject(new DOMException("Smoke cleanup", "AbortError"));
          signal.addEventListener("abort", cancel, { once: true });
          held.resolve(signal);
          if (signal.aborted) cancel();
        });
      } finally {
        cleanup();
        releaseHeld = undefined;
        settled.resolve();
      }
    }
    const result = await originalRefresh.call(service, id, viewId, options);
    completed.push(viewId);
    return result;
  };
  restore = () => {
    service.refreshViewSources = originalRefresh;
  };

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  const ui = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page = ui;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  ui.on("request", (request) => {
    const target = refreshTarget(request.url());
    if (target && request.method() === "POST") httpTargets.push(target);
  });
  ui.on("requestfailed", (request) => {
    if (refreshTarget(request.url()))
      failedRequests.push(request.failure()?.errorText ?? "Unknown request failure");
  });
  ui.on("response", (response) => {
    if (new URL(response.url()).pathname !== `/api/models/${modelId}`) return;
    void response
      .json()
      .then((value) =>
        modelReads.push({
          status: response.status(),
          revision: value.document?.revision,
          checksum: value.checksum,
        }),
      )
      .catch(() => {});
  });
  ui.on("websocket", (socket) =>
    socket.on("framereceived", (frame) => {
      try {
        const value = JSON.parse(String(frame.payload));
        const action = value.params?.action ?? value.action;
        modelFrames.push({
          method: value.method,
          kind: action?.kind,
          revision: action?.revision,
          rootRevision: action?.newRoot?.revision,
          keys: action && Object.keys(action),
        });
        if (modelFrames.length > 30) modelFrames.shift();
      } catch {
        /* Non-JSON heartbeat frames do not affect model publication. */
      }
    }),
  );
  const waitRevision = (revision: number) =>
    ui.waitForFunction(
      (value) => document.querySelector("#revision")?.textContent === `Revision ${value}`,
      revision,
    );
  const open = async (viewId: string) => {
    await ui.locator(`#views .view-item[data-view-id="${viewId}"]`).click();
    await ui.waitForURL((url) => url.searchParams.get("view") === viewId);
  };

  phase = "opening A refreshes only A";
  await ui.goto(`${server.url}/?model=${modelId}&view=view-a`);
  await ui.locator('.workspace-node[data-entity-id="a-later"]').waitFor();
  let current = await service.getModel(modelId);
  assert.deepEqual(targets, ["view-a"]);
  assert.deepEqual(httpTargets, targets);
  assert.deepEqual(members(current, "view-a"), ["a-later", "a-seed"]);
  assert.deepEqual(
    membership(current, "view-b"),
    originalB,
    "Opening A preserves B's saved membership and geometry.",
  );
  const openedA = membership(current, "view-a");

  phase = "passive notifications and view listing";
  current = await apply([
    node("a-passive", "a"),
    node("b-passive", "b"),
    { kind: "updateEntity", entityId: "a-seed", label: "A updated through watch" },
  ]);
  await waitRevision(current.document.revision);
  await ui
    .locator('.workspace-node[data-entity-id="a-seed"][data-label="A updated through watch"]')
    .waitFor();
  assert.deepEqual(membership(current, "view-a"), openedA);
  assert.deepEqual(membership(current, "view-b"), originalB);
  assert.equal((await ui.request.get(`${server.url}/api/models`)).status(), 200);
  await ui.locator("#manage-views").click();
  await ui.locator('#view-manager-table tr[data-view-id="view-b"]').waitFor();
  await ui.locator("#view-manager-close").click();
  await ui.waitForTimeout(250); // Let deferred watch/chrome work run before checking the negative assertion.
  assert.deepEqual(targets, ["view-a"]);
  assert.deepEqual(httpTargets, targets);

  phase = "passive renderer remount";
  const estimationType = service
    .getModelProfile(current.document)
    .viewTypes?.find((type) => type.systemId === "estimation" && type.localTypeId === "tree");
  assert(estimationType);
  current = await apply([{ kind: "setViewType", viewId: "view-a", viewTypeId: estimationType.id }]);
  await ui.locator("#canvas-host .estimation-editor").waitFor();
  await waitRevision(current.document.revision);
  assert.deepEqual(targets, ["view-a"], "A passive renderer change must not refresh membership.");
  current = await apply([{ kind: "setViewType", viewId: "view-a", viewTypeId: "general" }]);
  await ui.locator('.workspace-node[data-entity-id="a-seed"]').waitFor();
  await waitRevision(current.document.revision);
  assert.deepEqual(membership(current, "view-a"), openedA);
  assert.deepEqual(membership(current, "view-b"), originalB);
  assert.deepEqual(targets, ["view-a"]);
  assert.deepEqual(httpTargets, targets);

  phase = "opening B refreshes only B";
  await open("view-b");
  await ui.locator('.workspace-node[data-entity-id="b-passive"]').waitFor();
  current = await service.getModel(modelId);
  assert.deepEqual(targets, ["view-a", "view-b"]);
  assert.deepEqual(httpTargets, targets);
  assert.deepEqual(members(current, "view-b"), ["b-later", "b-passive", "b-seed"]);
  assert.deepEqual(membership(current, "view-a"), openedA);

  phase = "superseded opening cancels its HTTP refresh";
  const beforeCancellation = await apply([node("a-abandoned", "a")]);
  await waitRevision(beforeCancellation.document.revision);
  holdNextA = true;
  await ui.locator('#views .view-item[data-view-id="view-a"]').click();
  const signal = await bounded(held.promise, "Opening A did not reach the held refresh.");
  assert.equal(
    new URL(ui.url()).searchParams.get("view"),
    "view-b",
    "The existing view stays active while its replacement loads.",
  );
  await open("main");
  await bounded(aborted.promise, "Navigating away did not abort the refresh HTTP request.");
  await bounded(settled.promise, "The cancelled refresh did not settle.");
  assert(signal.aborted);
  await ui.locator('.workspace-node[data-node-id="node:manual-node"]').waitFor();
  await ui.waitForTimeout(250);
  current = await service.getModel(modelId);
  assert.equal(
    current.checksum,
    beforeCancellation.checksum,
    "Abandoning a refresh cannot commit stale membership.",
  );
  assert.deepEqual(membership(current, "view-a"), openedA);
  assert.deepEqual(targets, ["view-a", "view-b", "view-a"]);
  assert.deepEqual(httpTargets, targets);
  assert.deepEqual(completed, ["view-a", "view-b"]);
  assert.equal(failedRequests.length, 1);
  const cancelledRequest = failedRequests[0];
  assert(cancelledRequest);
  assert.match(cancelledRequest, /abort|cancel/i);
  assert.doesNotMatch(
    (await ui.locator("#canvas-status").textContent()) ?? "",
    /error|failed|cancel|loading/i,
  );
  assert.deepEqual(errors, [], "Superseded navigation must not surface a browser error.");
  await ui.screenshot({ path: path.join(artifacts, "cancelled-opening.png"), fullPage: true });
  const result = { success: true, targets, completed, httpTargets, failedRequests, errors };
  await writeFile(path.join(artifacts, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify(
      {
        phase,
        targets,
        completed,
        httpTargets,
        failedRequests,
        errors,
        modelReads,
        modelFrames,
        error: String(error),
        model: await app?.service
          .getModel(modelId)
          .then((value) => ({
            revision: value.document.revision,
            views: Object.values(value.document.views).map((view) => ({
              id: view.id,
              viewTypeId: view.viewTypeId,
            })),
          }))
          .catch(() => undefined),
        ui: await page
          ?.evaluate(() => ({
            revision: document.querySelector("#revision")?.textContent,
            status: document.querySelector("#canvas-status")?.textContent,
            canvas: document.querySelector("#canvas-host")?.firstElementChild?.className,
          }))
          .catch(() => undefined),
      },
      null,
      2,
    )}\n`,
  );
  throw error;
} finally {
  releaseHeld?.();
  restore?.();
  try {
    await browser?.close();
  } finally {
    try {
      await app?.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
