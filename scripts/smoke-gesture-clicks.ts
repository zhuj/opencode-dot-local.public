/** Build first: CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-gesture-clicks.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ChangeSet, ModelSnapshot } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const publicDirectory = process.env.GESTURE_CLICKS_EDITOR ?? path.join(repository, "dist/editor");
const artifacts =
  process.env.GESTURE_CLICKS_ARTIFACTS ?? path.join(repository, ".tmp/gesture-clicks");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "gesture-clicks-"));
const modelId = "gesture-clicks";
const nodeSelector =
  '#canvas-host > .diagram-mount > svg.sprotty-graph [data-node-id="node:moving"]';
const checks: string[] = [];
const errors: string[] = [];
const writes: ChangeSet[] = [];
let phase = "startup";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;

interface ClickSample {
  type: string;
  detail: number;
  trusted: boolean;
  target: string;
  key: string | null;
}

interface ClickSmokeWindow {
  gestureClicks: ClickSample[];
}

function viewNodes(snapshot: ModelSnapshot) {
  const main = snapshot.document.views.main;
  assert(main, "The fixture must retain its main view.");
  return main.nodes;
}

try {
  app = await startServer({ dataDirectory: directory, publicDirectory, port: 0 });
  const service = app.service;
  const editorUrl = `${app.url}/?model=${modelId}&view=main`;
  const created = await service.createModel({
    id: modelId,
    name: "Gesture click regression",
    profileId: "mindmap",
  });
  await service.apply(modelId, {
    expectedRevision: created.document.revision,
    expectedChecksum: created.checksum,
    operations: [
      { kind: "setViewType", viewId: "main", viewTypeId: "general" },
      {
        kind: "createEntity",
        entity: { id: "moving", type: "topic", label: "Move this node", properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "moving", entityId: "moving", x: 0, y: 0, width: 172, height: 62 },
      },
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
    // This isolated diagram server has no agent host; its optional config probe returns 404.
    if (message.location().url === `${app?.url}/api/agent/config` && message.text().includes("404"))
      return;
    if (message.type() === "error") errors.push(message.text());
  });
  ui.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === `/api/models/${modelId}/changes`
    )
      writes.push(request.postDataJSON() as ChangeSet);
  });
  await ui.addInitScript(() => {
    const samples: ClickSample[] = [];
    (window as unknown as ClickSmokeWindow).gestureClicks = samples;
    for (const type of ["pointerdown", "pointerup", "click", "dblclick"])
      window.addEventListener(
        type,
        (event) => {
          const target = event.target;
          if (!(target instanceof Element) || !target.closest("#canvas-host")) return;
          const item = target.closest("[data-node-id], [data-edge-id]");
          samples.push({
            type,
            detail: (event as MouseEvent).detail,
            trusted: event.isTrusted,
            target: target.tagName,
            key: item?.getAttribute("data-node-id") ?? item?.getAttribute("data-edge-id") ?? null,
          });
        },
        true,
      );
  });
  const frames = () =>
    ui.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const events = () => ui.evaluate(() => (window as unknown as ClickSmokeWindow).gestureClicks);
  // Clear in place: the early capture listeners retain the original array.
  const resetEvents = () =>
    ui.evaluate(() => {
      (window as unknown as ClickSmokeWindow).gestureClicks.length = 0;
    });
  const node = () => ui.locator(nodeSelector);
  const point = () =>
    node()
      .locator(".node-shell")
      .evaluate((shell) => {
        const rect = shell.getBoundingClientRect();
        return { x: rect.x + rect.width * 0.28, y: rect.y + rect.height * 0.7 };
      });
  const blank = () =>
    ui.locator("#canvas-host > .diagram-mount > svg.sprotty-graph").evaluate((canvas) => {
      const rect = canvas.getBoundingClientRect();
      for (const y of [150, 300, 450, 600])
        for (const x of [160, 350, 550, 750]) {
          if (x > rect.width - 20 || y > rect.height - 20) continue;
          const hit = document.elementFromPoint(rect.x + x, rect.y + y);
          if (hit && canvas.contains(hit) && !hit.closest("[data-node-id], [data-edge-id]"))
            return { x: rect.x + x, y: rect.y + y };
        }
      throw new Error("No blank canvas point is available.");
    });
  const settle = async () => {
    await frames();
    await ui.waitForFunction(
      () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
    );
    await frames();
  };
  const start = async (name: string) => {
    phase = name;
    await ui.goto(editorUrl);
    await node().waitFor();
    await settle();
    await ui.evaluate(async () => {
      let previous = "",
        stable = 0;
      for (let frame = 0; frame < 90 && stable < 6; frame++) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const current =
          document.querySelector("#canvas-host .sprotty-graph > g")?.getAttribute("transform") ??
          "";
        stable = current === previous ? stable + 1 : 0;
        previous = current;
      }
      if (stable < 6) throw new Error("Initial viewport did not settle.");
    });
    await resetEvents();
  };
  const unchangedCount = async () => {
    await settle();
    const snapshot = await service.getModel(modelId);
    assert.equal(
      Object.keys(snapshot.document.entities).length,
      1,
      `${phase}: no extra semantic object`,
    );
    assert.equal(Object.keys(viewNodes(snapshot)).length, 1, `${phase}: no extra node occurrence`);
    assert.equal(
      await ui.locator("#node-action-dialog[open], .inline-label-editor").count(),
      0,
      `${phase}: no unintended editor`,
    );
    assert.equal(
      writes
        .flatMap((write) => write.operations)
        .filter((operation) => operation.kind === "createEntity").length,
      0,
      `${phase}: no create request`,
    );
  };
  const sawNativeDoubleClick = async (background = false) => {
    const clicks = (await events()).filter((sample) => sample.type === "dblclick");
    assert(
      clicks.some(
        (sample) => sample.trusted && sample.detail === 2 && (!background || !sample.key),
      ),
      `${phase}: expected a real browser double-click${background ? " on the background" : ""}; ${JSON.stringify(await events())}`,
    );
  };
  const drag = async (clickCount: number, dx = 24, returnToStart = false, cancel = false) => {
    const at = await point();
    await ui.mouse.move(at.x, at.y);
    await ui.mouse.down({ clickCount });
    await ui.mouse.move(at.x + dx, at.y, { steps: 2 });
    await frames();
    if (returnToStart) {
      await ui.mouse.move(at.x, at.y);
      await frames();
    }
    const release = { x: at.x + (returnToStart ? 0 : dx), y: at.y };
    assert(
      await ui.evaluate(
        ({ x, y }) => !document.elementFromPoint(x, y)?.closest("[data-node-id], [data-edge-id]"),
        release,
      ),
      `${phase}: the visible preview must expose the background to hit-testing`,
    );
    if (cancel) await ui.keyboard.press("Escape");
    await ui.mouse.up({ clickCount });
    return at;
  };
  const passed = () => {
    checks.push(phase);
    console.log("PASS", phase);
  };

  await start("selection click followed by a second-click drag");
  const at = await point();
  await ui.mouse.click(at.x, at.y, { clickCount: 1 });
  // clickCount is Chromium's native input click counter. No DOM event is synthesized.
  await drag(2);
  await sawNativeDoubleClick(true);
  await unchangedCount();
  const moved = await service.getModel(modelId);
  const moving = viewNodes(moved).moving;
  assert(moving, "The moved node must still exist.");
  assert.notEqual(moving.x, 0, "The drag itself must still save.");
  passed();

  await start("first-click drag followed by a clean second click");
  await drag(1);
  const empty = await blank();
  await ui.mouse.move(empty.x, empty.y);
  await ui.mouse.down({ clickCount: 2 });
  await ui.mouse.up({ clickCount: 2 });
  await sawNativeDoubleClick(true);
  await unchangedCount();
  passed();

  await start("out-and-back second-click drag");
  const beforeReturn = await service.getModel(modelId);
  const returnStart = await point();
  await ui.mouse.click(returnStart.x, returnStart.y, { clickCount: 1 });
  await drag(2, 32, true);
  await sawNativeDoubleClick();
  await unchangedCount();
  assert.equal(
    (await service.getModel(modelId)).checksum,
    beforeReturn.checksum,
    "A drag returning to its starting position must not change the model.",
  );
  passed();

  await start("cancelled second-click drag");
  const beforeCancel = await service.getModel(modelId);
  const cancelStart = await point();
  await ui.mouse.click(cancelStart.x, cancelStart.y, { clickCount: 1 });
  await drag(2, 32, false, true);
  await sawNativeDoubleClick();
  await unchangedCount();
  assert.equal(
    (await service.getModel(modelId)).checksum,
    beforeCancel.checksum,
    "Escape must keep the original geometry.",
  );
  passed();

  // Deliberate actions work immediately after a drag, without a cooldown timeout.
  phase = "new node double-click sequence immediately after dragging";
  await drag(1);
  await settle();
  await resetEvents();
  const actionPoint = await point();
  await ui.mouse.dblclick(actionPoint.x, actionPoint.y);
  await ui.locator("#node-action-dialog[open]").waitFor();
  await sawNativeDoubleClick();
  assert.equal(Object.keys((await service.getModel(modelId)).document.entities).length, 1);
  await ui.getByRole("button", { name: "Close node actions", exact: true }).click();
  passed();

  phase = "new background double-click sequence immediately after dragging";
  await drag(1);
  await settle();
  await resetEvents();
  const createPoint = await blank();
  await ui.mouse.dblclick(createPoint.x, createPoint.y);
  await ui.waitForFunction(
    () =>
      document.querySelectorAll(
        "#canvas-host > .diagram-mount > svg.sprotty-graph [data-entity-id]",
      ).length === 2,
  );
  await settle();
  await sawNativeDoubleClick(true);
  const afterCreate = await service.getModel(modelId);
  assert.equal(
    Object.keys(afterCreate.document.entities).length,
    2,
    "Intentional background double-click creates exactly one object.",
  );
  assert.equal(Object.keys(viewNodes(afterCreate)).length, 2);
  assert.equal(
    writes
      .flatMap((write) => write.operations)
      .filter((operation) => operation.kind === "createEntity").length,
    1,
  );
  passed();
  assert.deepEqual(errors, [], "Browser and console errors");
} finally {
  const events = page
    ? await page
        .evaluate(() => (window as unknown as ClickSmokeWindow).gestureClicks)
        .catch(() => [])
    : [];
  await page
    ?.screenshot({ path: path.join(artifacts, "gesture-clicks.png") })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ phase, checks, errors, events, writes }, null, 2),
  );
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
