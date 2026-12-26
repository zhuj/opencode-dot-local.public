/**
 * Exercise both partial-write outcomes through HTTP, SSE, GLSP and the UI.
 * Uses only a disposable synthetic project. Build the editor before running.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot } from "#diagram/contracts.js";
import type { ProjectionReconciliation } from "#diagram/dot-local/projection-reconciliation.js";
import type { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceFiles } from "#diagram/dot-local/source-files.js";
import type { StructuredIndex } from "#diagram/dot-local/structured-index.js";
import { startServer } from "#diagram/server/api.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import type { WatchSource } from "../src/lib/vault/watcher.ts";
import { withDeadline } from "../test/helpers/timing.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";

function itemOccurrence(snapshot: ModelSnapshot) {
  const occurrence = snapshot.document.views.main?.nodes.item;
  assert(occurrence, "Expected item placement in the main view.");
  return occurrence;
}

const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const root = path.resolve(import.meta.dir, "..");
const artifacts =
  process.env.PROJECTION_UI_ARTIFACTS ?? path.join(root, ".tmp/projection-ui-smoke");
await mkdir(artifacts, { recursive: true });
const fixture = await workflowFixture();
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
});
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let releaseSource: (() => void) | undefined;
let writing: Promise<{ snapshot?: ModelSnapshot; error?: unknown }> | undefined;
let restoreHooks: (() => void) | undefined;
let stopReceiptObservation: (() => void) | undefined;
let phase = "startup";
const observations: Record<string, unknown> = {};
const wire: unknown[] = [];
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors: string[] = [];
const warnings: string[] = [];
let sawProjectionWarning!: () => void;
const projectionWarning = new Promise<void>((resolve) => {
  sawProjectionWarning = resolve;
});
page.on("websocket", (socket) =>
  socket.on("framesent", (event) => {
    try {
      const message = JSON.parse(String(event.payload));
      if (message.params?.action?.isOperation) wire.push(message.params.action);
    } catch {
      /* Non-JSON protocol frames do not contain operations. */
    }
  }),
);
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
  if (message.type() === "warning") {
    warnings.push(message.text());
    if (message.text().includes("Source saved; database reconciliation is pending."))
      sawProjectionWarning();
  }
});
try {
  const host = await prepareDiagramHost({
    projectRoot: fixture.directory,
    config: fixture.framework.config,
    facade: fixture.framework,
  });
  app = await startServer({
    ...host,
    port: 0,
    publicDirectory: process.env.PROJECTION_UI_DIST ?? path.join(root, "dist/editor"),
    geometryFlushDelayMs: 30,
  });
  const model = await app.service.createModel({
    id: "projection-smoke",
    name: "Projection recovery",
  });
  const before = await app.service.apply(model.document.id, {
    expectedRevision: model.document.revision,
    expectedChecksum: model.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: { id: "item", type: "concept", label: "Saved source", properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "item", entityId: "item", x: 80, y: 80, width: 160, height: 70 },
      },
    ],
  });
  const repository = app.service.repository as DotLocalRepository;
  const mount = (
    repository as unknown as {
      mounts: Map<
        string,
        {
          files: SourceFiles;
          index: StructuredIndex;
          lifecycle: ProjectionReconciliation;
          watcher?: WatchSource;
        }
      >;
    }
  ).mounts.get(model.document.id);
  assert(mount, "Expected the smoke model to be mounted.");
  await mount.watcher?.close();
  await repository.reconcile(model.document.id);
  const sourcePaths = ["model.yaml", "objects/graph/shared/nodes/item.yaml", "views/main.yaml"];
  const sourceBytes = () =>
    Promise.all(
      sourcePaths.map((filename) => readFile(path.join(mount.files.root, filename), "utf8")),
    );
  const originalBytes = await sourceBytes();
  const commit = mount.files.commit.bind(mount.files),
    sync = mount.index.sync.bind(mount.index);
  const held = new Promise<void>((resolve) => {
    releaseSource = resolve;
  });
  let published!: () => void;
  const leading = new Promise<void>((resolve) => {
    published = resolve;
  });
  const failure = new Error("Synthetic file-write failure for projection recovery smoke");
  let attemptedWrites = 0;
  mount.files.commit = async () => {
    attemptedWrites++;
    await held;
    throw failure;
  };
  mount.index.sync = (value, options) => {
    const result = sync(value, options);
    if (value.pendingSourceWrite) published();
    return result;
  };
  restoreHooks = () => {
    mount.files.commit = commit;
    mount.index.sync = sync;
  };
  writing = repository
    .transact(model.document.id, before.document.revision, before.checksum, (document) => {
      const item = document.entities.item;
      const main = document.views.main;
      const occurrence = main?.nodes.item;
      assert(item && main && occurrence, "Expected the smoke fixture's item and placement.");
      return {
        ...document,
        revision: document.revision + 1,
        entities: { ...document.entities, item: { ...item, label: "Unsaved" } },
        views: {
          ...document.views,
          main: { ...main, nodes: { ...main.nodes, item: { ...occurrence, x: 240 } } },
        },
      };
    })
    .then(
      (snapshot) => ({ snapshot }),
      (error) => ({ error }),
    );
  await withDeadline(
    leading,
    5000,
    "The database did not publish while the source write was held.",
  );
  const optimistic = await repository.get(model.document.id);
  assert.equal(optimistic.document.revision, before.document.revision + 1);
  assert.equal(mount.index.readModel()?.pendingSourceWrite, true);
  assert.deepEqual(await sourceBytes(), originalBytes);
  phase = "load database-leading state";
  await page.goto(`${app.url}/?model=${model.document.id}&view=main`);
  await page.waitForFunction(
    () =>
      document.querySelector('[data-node-id="node:item"] .node-caption')?.textContent === "Unsaved",
    undefined,
    { timeout: 20_000 },
  );
  await page.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    optimistic.document.revision,
    { timeout: 10_000 },
  );

  phase = "restore after failed source write";
  assert(releaseSource, "Expected the held source write to have a release callback.");
  releaseSource();
  const outcome = await writing;
  assert.equal(outcome.error, failure);
  restoreHooks();
  const restored = await repository.reconcile(model.document.id);
  assert.equal(restored.document.revision, before.document.revision);
  assert.equal(restored.checksum, before.checksum);
  assert.equal(restored.projectionEpoch, optimistic.projectionEpoch);
  assert(
    restored.projectionGeneration !== undefined &&
      optimistic.projectionGeneration !== undefined &&
      restored.projectionGeneration > optimistic.projectionGeneration,
    "Expected a new projection generation after restoring the source.",
  );
  assert.deepEqual(await sourceBytes(), originalBytes);
  await page.waitForFunction(
    () =>
      document.querySelector('[data-node-id="node:item"] .node-caption')?.textContent ===
      "Saved source",
    undefined,
    { timeout: 15_000 },
  );
  await page.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    restored.document.revision,
    { timeout: 10_000 },
  );
  assert.equal(attemptedWrites, 1, "Recovery must not retry the failed source command.");

  // Genuine input after rollback proves the client sends the restored domain
  // version/checksum and its optimistic geometry queue remains usable.
  const dragNode = async () => {
    const shape = await page.locator('[data-node-id="node:item"] .node-shell').boundingBox();
    assert(shape);
    // The exact center is a connection candidate. Drag an interior body point.
    const start = { x: shape.x + shape.width * 0.28, y: shape.y + shape.height * 0.65 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 60, start.y + 25, { steps: 8 });
    await page.mouse.up();
  };
  phase = "save first recovery drag";
  await dragNode();
  await page.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    restored.document.revision + 1,
    { timeout: 15_000 },
  );
  const saved = await repository.get(model.document.id);
  assert.equal(saved.document.revision, restored.document.revision + 1);
  assert.equal(saved.document.entities.item?.label, "Saved source");
  const savedPosition = itemOccurrence(saved);
  assert.notEqual(savedPosition.x, itemOccurrence(restored).x);
  assert.equal(mount.index.readModel()?.pendingSourceWrite, false);

  // The other partial-success direction has no DB publication metadata on its
  // successful source receipt. A subsequent authoritative file rollback still
  // has to reach the GLSP canvas, even if the DB's old generation is unchanged.
  const savedBytes = await sourceBytes();
  // Use the same DOM rectangle API for both observations. Playwright's SVG
  // boundingBox includes the selected stroke while getBoundingClientRect does not.
  const savedShape = await page
    .locator('[data-node-id="node:item"] .node-shell')
    .evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    });
  assert(savedShape.width > 0);
  observations.savedShape = savedShape;
  observations.savedPosition = savedPosition;
  let sourcePublished!: (value: ModelSnapshot) => void;
  const sourceReceipt = new Promise<ModelSnapshot>((resolve) => {
    sourcePublished = resolve;
  });
  stopReceiptObservation = app.service.subscribe((id, value) => {
    if (
      id === model.document.id &&
      value.persistence?.source === "committed" &&
      value.persistence.index === "pending"
    )
      sourcePublished(value);
  });
  mount.index.sync = () => {
    throw new Error("Synthetic DB publication failure for projection recovery smoke");
  };
  phase = "commit UI drag while DB publication fails";
  await dragNode();
  const sourceOnly = await withDeadline(
    sourceReceipt,
    10_000,
    "The UI geometry command did not produce its committed source receipt.",
  );
  await withDeadline(
    projectionWarning,
    10_000,
    "The UI did not report its pending database publication in the console.",
  );
  stopReceiptObservation();
  assert.equal(sourceOnly.persistence?.source, "committed");
  assert.equal(sourceOnly.persistence?.index, "pending");
  assert.equal(sourceOnly.projectionGeneration, undefined);
  assert.equal((await repository.get(model.document.id)).checksum, saved.checksum);
  assert.notDeepEqual(await sourceBytes(), savedBytes);
  observations.sourceOnlyPosition = itemOccurrence(sourceOnly);
  phase = "show committed unversioned geometry";
  await page.waitForFunction(
    (x) =>
      Math.abs(
        (document.querySelector('[data-node-id="node:item"] .node-shell')?.getBoundingClientRect()
          .x ?? x) - x,
      ) > 2,
    savedShape.x,
    { timeout: 15_000 },
  );
  phase = "restore source-only state from files";
  await mount.files.withLock(() =>
    Promise.all(
      sourcePaths.map((filename, index) => {
        const bytes = savedBytes[index];
        assert(bytes !== undefined, `Expected saved bytes for ${filename}.`);
        return writeFile(path.join(mount.files.root, filename), bytes);
      }),
    ),
  );
  restoreHooks();
  const sourceRestored = await repository.reconcile(model.document.id);
  assert.equal(sourceRestored.checksum, saved.checksum);
  assert.equal(sourceRestored.document.revision, saved.document.revision);
  observations.restoredPosition = itemOccurrence(sourceRestored);
  await page.waitForFunction(
    (x) =>
      Math.abs(
        (document.querySelector('[data-node-id="node:item"] .node-shell')?.getBoundingClientRect()
          .x ?? Number.NaN) - x,
      ) < 0.5,
    savedShape.x,
    { timeout: 15_000 },
  );
  phase = "save drag after source-only repair";
  await dragNode();
  await page.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    sourceRestored.document.revision + 1,
    { timeout: 15_000 },
  );
  const final = await repository.get(model.document.id);
  assert.equal(final.document.entities.item?.label, "Saved source");
  assert.notEqual(itemOccurrence(final).x, savedPosition.x);
  assert.equal(mount.index.readModel()?.pendingSourceWrite, false);
  assert(
    warnings.some((message) =>
      message.includes("Source saved; database reconciliation is pending."),
    ),
  );
  assert.deepEqual(errors, []);
  const result = {
    passed: true,
    browserVersion: browser.version(),
    checks: [
      "independent DB publication during held file write",
      "original source bytes retained",
      "optimistic UI version loaded",
      "lower-revision repair delivered through SSE and GLSP",
      "restored version accepted by the UI",
      "genuine drag saved after rollback",
      "failed source command not retried",
      "successful source receipt survives DB publication failure",
      "unversioned source receipt is visible on the GLSP canvas",
      "authoritative repair replaces an unversioned newer domain revision",
      "genuine drag saves after both partial-write recovery paths",
      "pending database publication is reported in the browser console",
    ],
    optimisticRevision: optimistic.document.revision,
    restoredRevision: restored.document.revision,
    optimisticGeneration: optimistic.projectionGeneration,
    restoredGeneration: restored.projectionGeneration,
    errors,
  };
  await page.screenshot({ path: path.join(artifacts, "restored-and-edited.png") });
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} catch (error) {
  await page.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: String(error),
        errors,
        warnings,
        wire,
        observations,
        view: await page.evaluate(() => ({
          revision: document.querySelector("#revision")?.textContent,
          rectangle: document
            .querySelector('[data-node-id="node:item"] .node-shell')
            ?.getBoundingClientRect()
            .toJSON(),
          status: document.querySelector("#canvas-status")?.textContent,
        })),
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  releaseSource?.();
  await writing;
  restoreHooks?.();
  stopReceiptObservation?.();
  await browser.close();
  await app?.close();
  await fixture.close();
}
