/** Real-browser live-layout convergence and durable close regression. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.LIVE_LAYOUT_ARTIFACTS ?? path.join(repository, ".tmp/live-layout-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "live-layout-browser-"));
const modelId = "live-layout-ui",
  ids = ["portfolio", "product", "service", "support", "delivery", "quality"] as const;
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  expectedErrors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
type Positions = Record<string, { x: number; y: number }>;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const heldWrites: ReturnType<typeof deferred<"save" | "reject">>[] = [];
function required<T>(value: T | undefined, label: string): T {
  assert(value !== undefined, label);
  return value;
}
const coordinates = (snapshot: ModelSnapshot): Positions =>
  Object.fromEntries(
    Object.entries(required(snapshot.document.views.main, "The view must exist.").nodes).map(
      ([id, node]) => [id, { x: node.x, y: node.y }],
    ),
  );
function samePositions(actual: Positions, expected: Positions, label: string, tolerance = 0.011) {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), label);
  for (const [id, point] of Object.entries(expected)) {
    const current = required(actual[id], `Missing ${id}`);
    for (const axis of ["x", "y"] as const)
      assert(
        Math.abs(current[axis] - point[axis]) < tolerance,
        `${label}: ${id}.${axis} is ${current[axis]}, expected ${point[axis]}`,
      );
  }
}
const changed = (before: Positions, after: Positions) =>
  Object.entries(before).some(([id, point]) => {
    const next = required(after[id], `Missing ${id}`);
    return Math.hypot(point.x - next.x, point.y - next.y) > 1;
  });

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({
    id: modelId,
    name: "Live layout review",
    profileId: "archimate4",
  });
  const operations: Operation[] = [];
  for (const [index, id] of ids.entries()) {
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: "businessActor",
          label: id.charAt(0).toUpperCase() + id.slice(1),
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          entityId: id,
          x: 100 + index * 55,
          y: 100 + (index % 2) * 20,
          width: 160,
          height: 76,
        },
      },
    );
    if (index) {
      const relationship = {
        id: `owns-${id}`,
        type: "composition",
        sourceId: ids[0],
        targetId: id,
        properties: {},
      };
      operations.push(
        { kind: "createRelationship", relationship },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: {
            id: relationship.id,
            relationshipId: relationship.id,
            sourceOccurrenceId: ids[0],
            targetOccurrenceId: id,
          },
        },
      );
    }
  }
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1380, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  const record = (message: string) => {
    if (
      phase.startsWith("rejected close") &&
      /422|Deliberate live layout save rejection|could not be saved|not been confirmed|not confirmed|Retry save|layout is still visible/i.test(
        message,
      )
    )
      expectedErrors.push(message);
    else {
      errors.push(message);
      process.stderr.write(`[${phase}] ${message}\n`);
    }
  };
  ui.on("pageerror", (error) => record(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") record(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = () => service.getModel(modelId);
  const waitSaved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: "Saved locally" })
      .waitFor({ state: "attached" });
  };
  const rendered = (): Promise<Positions> =>
    ui.locator("#canvas-host .workspace-node[data-node-id]").evaluateAll((elements) => {
      const camera = (
        document.querySelector("#canvas-host .sprotty-graph > g") as SVGGraphicsElement
      ).getScreenCTM();
      if (!camera) throw new Error("The canvas has no viewport transform.");
      return Object.fromEntries(
        elements.map((element) => {
          const node = element as SVGGraphicsElement;
          const screen = node.getScreenCTM();
          if (!screen) throw new Error("The node has no position transform.");
          const point = camera.inverse().multiply(screen);
          return [
            node.getAttribute("data-occurrence-id") ||
              (node.getAttribute("data-node-id") ?? "").slice(5),
            { x: point.e, y: point.f },
          ];
        }),
      );
    });
  const fit = async () => {
    await ui.locator("#zoom-fit").click();
    await ui.waitForFunction(
      (count) =>
        document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === count,
      ids.length,
    );
  };
  const waitRendered = async (expected: Positions) => {
    const deadline = Date.now() + 5_000;
    let matching = 0;
    for (;;) {
      try {
        const actual = await rendered();
        samePositions(actual, expected, "Rendered positions match saved positions");
        if (++matching >= 3) return actual;
      } catch (error) {
        matching = 0;
        if (Date.now() >= deadline) throw error;
      }
      await Bun.sleep(50);
    }
  };
  const start = async () => {
    await waitSaved();
    await ui.locator("#layout-view").click();
    await ui.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
    await ui
      .locator(".layout-dialog[open]")
      .getByRole("button", { name: "Start live layout", exact: true })
      .click();
    const panel = ui.getByRole("region", { name: "Live layout", exact: true });
    await panel.waitFor();
    return panel;
  };
  const moved = async () =>
    ui.waitForFunction(
      () => Number(document.getElementById("dynamic-layout-panel")?.dataset.ticks) >= 20,
    );
  const pause = async (panel: Locator) => {
    await panel.getByRole("button", { name: "Pause layout", exact: true }).click();
    await panel.getByRole("button", { name: "Resume layout", exact: true }).waitFor();
    await ui.waitForFunction(
      () => document.getElementById("dynamic-layout-panel")?.dataset.flushing !== "true",
    );
  };
  const force = async (panel: Locator, key: string, value: number) =>
    panel.locator(`#force-${key}`).evaluate((element, next) => {
      (element as HTMLInputElement).value = String(next);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.locator('[data-node-id="node:portfolio"]').waitFor();
  await waitSaved();

  phase = "close keeps saved geometry";
  let panel = await start();
  await moved();
  await pause(panel);
  await fit();
  const visibleBeforeClose = await rendered();
  assert(
    changed(coordinates(seeded), visibleBeforeClose),
    "The live simulation must move the initial layout.",
  );
  await screenshot("paused-before-close");
  await panel
    .getByRole("button", { name: /^(Stop live layout|Close live layout and keep positions)$/ })
    .click();
  await panel.waitFor({ state: "hidden" });
  await waitSaved();
  const savedAfterClose = await model();
  samePositions(
    coordinates(savedAfterClose),
    visibleBeforeClose,
    "Close commits the visible layout",
  );
  await waitRendered(coordinates(savedAfterClose));
  await screenshot("saved-after-close");
  await ui.reload();
  await ui.locator('[data-node-id="node:portfolio"]').waitFor();
  await waitSaved();
  await fit();
  await waitRendered(coordinates(savedAfterClose));
  observations.close = { visibleLayoutPreserved: true, survivesReload: true };

  if (!process.env.LIVE_LAYOUT_BASELINE) {
    phase = "continuous settling controls";
    panel = await start();
    const keep = panel.getByRole("checkbox", { name: "Keep settling", exact: true });
    assert.equal(
      await keep.isChecked(),
      false,
      "Continuous settling is opt-in for each live session.",
    );
    await force(panel, "centerForce", 0.0002);
    await force(panel, "linkForce", 0.04);
    await force(panel, "linkDistance", 800);
    await keep.check();
    await ui.waitForFunction(
      () => Number(document.getElementById("dynamic-layout-panel")?.dataset.reheatCount) > 0,
    );
    await fit();
    await screenshot("keep-settling");
    await pause(panel);
    const pausedTicks = await panel.getAttribute("data-ticks");
    await keep.uncheck();
    await Bun.sleep(150);
    assert.equal(
      await panel.getAttribute("data-ticks"),
      pausedTicks,
      "Toggling the mode must not resume a paused simulation.",
    );
    await panel.getByRole("button", { name: "Resume layout", exact: true }).click();
    await keep.check();
    await force(panel, "centerForce", 0);
    await force(panel, "repelForce", 0);
    await force(panel, "linkForce", 0);
    await ui.waitForFunction(
      () => document.getElementById("dynamic-layout-panel")?.dataset.phase === "settled",
    );
    assert.match((await panel.locator(".dynamic-layout-status").textContent()) ?? "", /Stable/);
    assert.equal(
      await keep.isChecked(),
      true,
      "The mode remains armed after stability without continuing to run.",
    );
    const stableTicks = await panel.getAttribute("data-ticks");
    await Bun.sleep(200);
    assert.equal(
      await panel.getAttribute("data-ticks"),
      stableTicks,
      "Stable layout must stop consuming simulation ticks.",
    );
    await screenshot("stable-layout");
    await ui.setViewportSize({ width: 390, height: 844 });
    await screenshot("controls-mobile");
    const panelOverflow = await panel.evaluate(
      (element) => element.scrollWidth > element.clientWidth + 1,
    );
    assert.equal(panelOverflow, false, "The live controls must fit a narrow screen.");
    await ui.setViewportSize({ width: 1380, height: 1000 });
    await force(panel, "centerForce", 0.004);
    await ui.waitForFunction(
      (old) => Number(document.getElementById("dynamic-layout-panel")?.dataset.ticks) > Number(old),
      stableTicks,
    );
    await panel.getByRole("button", { name: "Stop and keep layout", exact: true }).click();
    await panel.waitFor({ state: "hidden" });
    await waitSaved();
    await waitRendered(coordinates(await model()));
    observations.continuous = {
      reheatedWhileMoving: true,
      pausePreserved: true,
      stableStopsTicks: true,
      remainsArmed: true,
      changesWakeStableLayout: true,
      narrowControlsFit: true,
      stopKeepsGeometry: true,
    };

    let hold = false;
    await ui.route(`**/api/models/${modelId}/changes`, async (route) => {
      if (route.request().method() !== "POST" || !hold) return route.continue();
      const decision = deferred<"save" | "reject">();
      heldWrites.push(decision);
      if ((await decision.promise) === "reject")
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "VALIDATION",
              message: "Deliberate live layout save rejection.",
              details: [],
            },
          }),
        });
      else await route.fulfill({ response: await route.fetch() });
    });
    const waitWrite = async (index: number) => {
      const deadline = Date.now() + 10_000;
      while (!heldWrites[index]) {
        assert(Date.now() < deadline, "A layout write must be submitted.");
        await Bun.sleep(10);
      }
      return heldWrites[index];
    };

    phase = "delayed close confirmation";
    panel = await start();
    hold = true;
    await moved();
    await panel.getByRole("button", { name: "Stop and keep layout", exact: true }).click();
    const delayed = await waitWrite(0);
    assert.equal(
      await panel.isVisible(),
      true,
      "Close stays visible until the source acknowledges the layout.",
    );
    await fit();
    const heldPositions = await rendered();
    await Bun.sleep(120);
    samePositions(await rendered(), heldPositions, "The draft remains visible while saving");
    hold = false;
    delayed.resolve("save");
    await panel.waitFor({ state: "hidden" });
    await waitSaved();
    samePositions(
      coordinates(await model()),
      heldPositions,
      "The acknowledged close keeps its final visible frame",
    );
    await waitRendered(coordinates(await model()));
    observations.delayedClose = { waitsForReceipt: true, visibleDraftPreserved: true };

    phase = "rejected close recovery";
    panel = await start();
    hold = true;
    await moved();
    await panel.getByRole("button", { name: "Stop and keep layout", exact: true }).click();
    const rejected = await waitWrite(1);
    await fit();
    const rejectedPositions = await rendered();
    rejected.resolve("reject");
    const retry = panel.getByRole("button", { name: "Retry save and stop", exact: true });
    await retry.waitFor();
    await ui.waitForFunction(() => {
      const panel = document.getElementById("dynamic-layout-panel");
      const action = panel?.querySelector<HTMLButtonElement>(".dynamic-layout-stop");
      return (
        action &&
        !action.disabled &&
        panel
          ?.querySelector(".dynamic-layout-status")
          ?.textContent?.includes("Paused · layout not saved")
      );
    });
    samePositions(
      await rendered(),
      rejectedPositions,
      "Failed close retains the visible arrangement",
    );
    await screenshot("save-retry");
    assert.equal(
      await panel.getByRole("checkbox", { name: "Keep settling", exact: true }).isDisabled(),
      true,
    );
    hold = false;
    await retry.click();
    await panel.waitFor({ state: "hidden" });
    // The old known-rejected entry may remain in the sync history, so verify the actual source instead of the global badge.
    const retried = await model();
    samePositions(
      coordinates(retried),
      rejectedPositions,
      "An explicit retry commits the retained arrangement",
    );
    await waitRendered(coordinates(retried));
    await ui.reload();
    await ui.locator('[data-node-id="node:portfolio"]').waitFor();
    await waitSaved();
    await fit();
    await waitRendered(coordinates(retried));
    observations.failedClose = {
      visibleDraftPreserved: true,
      explicitRetrySaved: true,
      survivesReload: true,
    };
  }
  const final = await model();
  assert.deepEqual(final.document.entities, seeded.document.entities);
  assert.deepEqual(final.document.relationships, seeded.document.relationships);
  assert.deepEqual(
    Object.keys(required(final.document.views.main, "The view must remain.").nodes).sort(),
    ids.slice().sort(),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, observations, errors, expectedErrors, cspViolations }, null, 2),
  );
  process.stdout.write(
    `${JSON.stringify({ ok: true, artifacts, observations, expectedErrors }, null, 2)}\n`,
  );
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: error instanceof Error ? error.stack : String(error),
        errors,
        expectedErrors,
        cspViolations,
        observations,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  heldWrites.forEach((write) => {
    write.resolve("reject");
  });
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
