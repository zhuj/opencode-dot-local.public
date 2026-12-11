/** Real-browser directional live layout, pinning, topology changes and durable routing. */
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
  process.env.HIERARCHICAL_LAYOUT_ARTIFACTS ??
  path.join(repository, ".tmp/hierarchical-live-layout-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "hierarchical-live-layout-"));
const modelId = "hierarchical-live-layout",
  viewId = "main";
const ids = ["root", "a", "b", "c", "d", "sink"] as const;
const arcs = [
  ["root", "a"],
  ["root", "b"],
  ["a", "d"],
  ["b", "c"],
  ["c", "sink"],
  ["d", "sink"],
] as const;
type Point = { x: number; y: number };
type Positions = Record<string, Point>;
type Direction = "right" | "left" | "down" | "up";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  cspViolations: unknown[] = [],
  checks: string[] = [];
const observations: Record<string, unknown> = {};
function required<T>(value: T | undefined, label: string): T {
  assert(value !== undefined, label);
  return value;
}
const view = (snapshot: ModelSnapshot) =>
  required(snapshot.document.views[viewId], "The fixture view must exist.");
const coordinates = (snapshot: ModelSnapshot): Positions =>
  Object.fromEntries(
    Object.entries(view(snapshot).nodes).map(([id, node]) => [id, { x: node.x, y: node.y }]),
  );
function samePositions(actual: Positions, expected: Positions, label: string, tolerance = 0.025) {
  for (const [id, point] of Object.entries(expected)) {
    const found = required(actual[id], `Missing ${id}`);
    assert(
      Math.abs(found.x - point.x) < tolerance && Math.abs(found.y - point.y) < tolerance,
      `${label}: ${id} was (${found.x}, ${found.y}), expected (${point.x}, ${point.y}).`,
    );
  }
}
const progress = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
async function until(check: () => Promise<boolean>, message: string, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  do {
    if (await check()) return;
    await Bun.sleep(60);
  } while (Date.now() < deadline);
  throw new Error(message);
}
function follows(points: Positions, direction: Direction): boolean {
  return arcs.every(([source, target]) => {
    const a = required(points[source], source),
      b = required(points[target], target);
    return (
      (direction === "right"
        ? a.x - b.x
        : direction === "left"
          ? b.x - a.x
          : direction === "down"
            ? a.y - b.y
            : b.y - a.y) > 40
    );
  });
}
function crossings(points: Positions): number {
  const orient = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let count = 0;
  for (const [i, one] of arcs.entries())
    for (const two of arcs.slice(i + 1)) {
      if (new Set([...one, ...two]).size < 4) continue;
      const a = required(points[one[0]], one[0]),
        b = required(points[one[1]], one[1]);
      const c = required(points[two[0]], two[0]),
        d = required(points[two[1]], two[1]);
      if (orient(a, b, c) * orient(a, b, d) < -1e-8 && orient(c, d, a) * orient(c, d, b) < -1e-8)
        count++;
    }
  return count;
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
    name: "Hierarchical live layout",
    profileId: "archimate4",
  });
  const initial: Positions = {
    root: { x: 0, y: 220 },
    a: { x: 320, y: 40 },
    b: { x: 320, y: 400 },
    c: { x: 660, y: 40 },
    d: { x: 660, y: 400 },
    sink: { x: 980, y: 220 },
  };
  const operations: Operation[] = [];
  for (const id of ids)
    operations.push(
      {
        kind: "createEntity",
        entity: { id, type: "process", label: id.toUpperCase(), properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId,
        occurrence: { id, entityId: id, ...required(initial[id], id), width: 140, height: 76 },
      },
    );
  for (const [sourceId, targetId] of arcs) {
    const id = `${sourceId}-${targetId}`;
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type: "flow", sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          routeMode: "auto",
          routing: "orthogonal-rounded",
        },
      },
    );
  }
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  assert(crossings(initial) > 0, "The initial two-layer arrangement must contain a real crossing.");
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
  const model = () => service.getModel(modelId);
  const saved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: /Saved locally|Live layout · memory buffer/ })
      .waitFor({ state: "attached" });
  };
  const rendered = (): Promise<Positions> =>
    ui.locator("#canvas-host .workspace-node[data-node-id]").evaluateAll((elements) => {
      const camera = (
        document.querySelector("#canvas-host .sprotty-graph > g") as SVGGraphicsElement | null
      )?.getScreenCTM();
      if (!camera) throw new Error("The canvas has no viewport transform.");
      return Object.fromEntries(
        elements.map((element) => {
          const node = element as SVGGraphicsElement,
            matrix = node.getScreenCTM();
          if (!matrix) throw new Error("The node has no position transform.");
          const transform = camera.inverse().multiply(matrix);
          return [
            node.getAttribute("data-occurrence-id") ||
              (node.getAttribute("data-node-id") ?? "").slice(5),
            { x: transform.e, y: transform.f },
          ];
        }),
      );
    });
  const paths = async () =>
    ui
      .locator("#canvas-host [data-edge-id]")
      .evaluateAll((elements) =>
        Object.fromEntries(
          elements.map((element) => [
            element.getAttribute("data-edge-id") ?? "",
            element.querySelector("path.link-route")?.getAttribute("d") ?? "",
          ]),
        ),
      );
  const bodyIntersections = async (positions: Positions) =>
    ui.locator("#canvas-host [data-edge-id]").evaluateAll((elements, positions) => {
      const camera = (
        document.querySelector("#canvas-host .sprotty-graph > g") as SVGGraphicsElement | null
      )?.getScreenCTM();
      if (!camera) throw new Error("The canvas has no viewport transform.");
      const hits = new Set<string>();
      for (const edge of elements) {
        if (edge.getAttribute("data-occurrence-id") === "manual-reference") continue;
        const path = edge.querySelector<SVGPathElement>("path.link-route");
        const screen = path?.getScreenCTM();
        if (!path || !screen) throw new Error("An automatic connection has no visible path.");
        const transform = camera.inverse().multiply(screen);
        const endpoints = new Set([
          (edge.getAttribute("data-source-id") ?? "").replace(/^node:/, ""),
          (edge.getAttribute("data-target-id") ?? "").replace(/^node:/, ""),
        ]);
        for (let distance = 0; distance < path.getTotalLength(); distance += 4) {
          const sample = path.getPointAtLength(distance);
          const point = new DOMPoint(sample.x, sample.y).matrixTransform(transform);
          for (const [id, body] of Object.entries(positions)) {
            if (
              !endpoints.has(id) &&
              point.x > body.x + 0.5 &&
              point.x < body.x + 139.5 &&
              point.y > body.y + 0.5 &&
              point.y < body.y + 75.5
            )
              hits.add(`${edge.getAttribute("data-edge-id")} crosses ${id}`);
          }
        }
      }
      return [...hits];
    }, positions);
  const fit = async () => {
    await ui.locator("#zoom-fit").click();
    await Bun.sleep(120);
  };
  const pause = async (panel: Locator) => {
    if (await panel.getByRole("button", { name: "Pause layout", exact: true }).count())
      await panel.getByRole("button", { name: "Pause layout", exact: true }).click();
    await panel.getByRole("button", { name: "Resume layout", exact: true }).waitFor();
    await ui.waitForFunction(
      () => document.getElementById("dynamic-layout-panel")?.dataset.flushing !== "true",
    );
    await saved();
  };
  const ready = async (panel: Locator, direction: Direction) => {
    await until(
      async () => follows(await rendered(), direction),
      `The live graph did not flow ${direction}.`,
    );
    await ui.waitForFunction(() => {
      const panel = document.getElementById("dynamic-layout-panel");
      return (
        panel?.dataset.state === "settled" &&
        ["complete", "partial"].includes(panel.dataset.routingState ?? "")
      );
    });
    await saved();
    assert.equal(
      await panel.getAttribute("data-routing-state"),
      "complete",
      "This small fixture should complete its bounded routing pass.",
    );
    const points = await rendered();
    assert(follows(points, direction));
    assert.equal(crossings(points), 0, "Feasible layer crossing should be removed.");
    assert.deepEqual(
      await bodyIntersections(points),
      [],
      "Automatic visible paths avoid unrelated node bodies.",
    );
    observations[direction] = {
      positions: points,
      routing: await panel.getAttribute("data-routing-state"),
    };
  };
  const start = async (hierarchical: boolean, direction: Direction = "right") => {
    await saved();
    await ui.locator("#layout-view").click();
    await ui.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
    const dialog = ui.locator(".layout-dialog[open]");
    if (hierarchical) await dialog.getByLabel("Direction", { exact: true }).selectOption(direction);
    await dialog
      .getByRole("button", {
        name: hierarchical ? "Start hierarchical live layout" : "Start live layout",
        exact: true,
      })
      .click();
    const panel = ui.getByRole("region", { name: "Live layout", exact: true });
    await panel.waitFor();
    return panel;
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  await ui.goto(`${app.url}/?model=${modelId}&view=${viewId}`);
  await ui.locator('[data-node-id="node:root"]').waitFor();
  await saved();

  phase = "four directions";
  let panel = await start(true, "down");
  assert.equal(await panel.getByLabel("Layout mode", { exact: true }).inputValue(), "hierarchical");
  assert.equal(await panel.getByLabel("Direction", { exact: true }).inputValue(), "down");
  await ready(panel, "down");
  await fit();
  await screenshot("hierarchy-down");
  progress(
    "The hierarchical action uses the selected direction and removes the crossed layer order",
  );
  for (const direction of ["right", "left", "up"] as const) {
    await panel.getByLabel("Direction", { exact: true }).selectOption(direction);
    await ready(panel, direction);
    await fit();
    await screenshot(`hierarchy-${direction}`);
  }
  progress("All four flow directions work through the actual worker and routing save boundary");

  phase = "paused direction change";
  await pause(panel);
  const pausedPositions = await rendered(),
    pausedTicks = await panel.getAttribute("data-ticks");
  await panel.getByLabel("Direction", { exact: true }).selectOption("down");
  await Bun.sleep(180);
  assert.equal(await panel.getAttribute("data-ticks"), pausedTicks);
  samePositions(
    await rendered(),
    pausedPositions,
    "Direction selection must retain paused positions",
  );
  assert.match((await panel.locator(".dynamic-layout-status").textContent()) ?? "", /Paused/);
  await panel.getByRole("button", { name: "Resume layout", exact: true }).click();
  await ready(panel, "down");
  progress("Direction edits remain paused until Resume and then apply the new hierarchy");

  phase = "pin by dragging";
  await pause(panel);
  await fit();
  const rootNode = ui.locator('[data-node-id="node:root"]');
  const box = await rootNode.boundingBox();
  assert(box, "The root is visible for dragging.");
  const startPoint = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.72 };
  await ui.mouse.move(startPoint.x, startPoint.y);
  await ui.mouse.down();
  await ui.mouse.move(startPoint.x + 45, startPoint.y + 25, { steps: 5 });
  await ui.mouse.up();
  await until(
    async () =>
      /1 pinned/.test((await panel.locator(".dynamic-layout-pin-count").textContent()) ?? ""),
    "Dragging did not pin the root.",
  );
  await saved();
  const pinned = required((await rendered()).root, "The dragged root remains visible.");
  await panel.getByRole("button", { name: "Resume layout", exact: true }).click();
  await ready(panel, "down");
  samePositions(
    await rendered(),
    { root: pinned },
    "A dragged pin remains fixed during hierarchical settling",
  );
  progress("Dragging pins the node while the rest of the hierarchy settles");

  phase = "topology replacement while paused";
  await pause(panel);
  await panel
    .locator("details")
    .filter({ hasText: "Spacing and protection" })
    .locator("summary")
    .click();
  assert.equal(await panel.locator("#force-respectPins").isChecked(), false);
  assert.equal(await panel.locator("#force-preserveManualRoutes").isChecked(), false);
  await panel.locator("#force-preserveManualRoutes").check();
  const beforeAddition = await model(),
    sink = required(view(beforeAddition).nodes.sink, "Sink occurrence");
  const manualBends = [
    { x: -600, y: -500 },
    { x: -600, y: 1000 },
  ];
  const added = await service.apply(modelId, {
    expectedRevision: beforeAddition.document.revision,
    expectedChecksum: beforeAddition.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: { id: "extra", type: "process", label: "EXTRA", properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId,
        occurrence: {
          id: "extra",
          entityId: "extra",
          x: sink.x,
          // Manual-route preservation fixes this endpoint. Place the new target
          // before its source so the protected reverse hierarchy is feasible.
          y: sink.y - 300,
          width: 140,
          height: 76,
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "sink-extra",
          type: "flow",
          sourceId: "sink",
          targetId: "extra",
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id: "sink-extra",
          relationshipId: "sink-extra",
          sourceOccurrenceId: "sink",
          targetOccurrenceId: "extra",
          routeMode: "auto",
          routing: "orthogonal-rounded",
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "manual-reference",
          type: "association",
          sourceId: "root",
          targetId: "extra",
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id: "manual-reference",
          relationshipId: "manual-reference",
          sourceOccurrenceId: "root",
          targetOccurrenceId: "extra",
          routeMode: "manual",
          routing: "polyline",
          routingPoints: manualBends,
        },
      },
    ],
  });
  await ui.locator('[data-node-id="node:extra"]').waitFor();
  await until(
    async () => (await panel.getAttribute("data-nodes")) === "7",
    "The live worker did not receive the changed graph.",
  );
  const replacementTicks = await panel.getAttribute("data-ticks");
  await Bun.sleep(150);
  assert.equal(
    await panel.getAttribute("data-ticks"),
    replacementTicks,
    "Graph replacement must preserve the explicit pause.",
  );
  await panel.getByRole("button", { name: "Resume layout", exact: true }).click();
  await ready(panel, "down");
  const expanded = await rendered();
  assert(
    required(expanded.sink, "Sink node").y > required(expanded.extra, "Extra node").y + 40,
    "The new target precedes its source in the default target-to-source hierarchy.",
  );
  samePositions(expanded, { root: pinned }, "A graph restart retains the existing pin");
  samePositions(
    expanded,
    { extra: required(view(added).nodes.extra, "Protected manual endpoint") },
    "Explicit manual protection fixes the new endpoint as well as its bends",
  );
  const afterAddition = await model();
  assert.deepEqual(
    required(view(afterAddition).edges["manual-reference"], "Manual edge").routingPoints,
    manualBends,
  );
  progress(
    "Topology changes restart the hierarchy without losing pins, pause state or manual bends",
  );

  phase = "stop save and reload";
  await pause(panel);
  await fit();
  const visible = await rendered();
  await screenshot("paused-before-save");
  await panel.getByRole("button", { name: "Stop and keep layout", exact: true }).click();
  await panel.waitFor({ state: "hidden" });
  await saved();
  const final = await model();
  samePositions(coordinates(final), visible, "Stop saves the visible positions");
  assert.deepEqual(final.document.entities, added.document.entities);
  assert.deepEqual(final.document.relationships, added.document.relationships);
  assert.deepEqual(
    required(view(final).edges["manual-reference"], "Manual edge").routingPoints,
    manualBends,
  );
  for (const edge of Object.values(view(final).edges))
    if (edge.id !== "manual-reference")
      assert.equal(edge.routeMode, "auto", "Routing must retain automatic ownership.");
  const savedPaths = await paths();
  assert(Object.keys(savedPaths).length >= arcs.length, "Rendered routes must be observable.");
  await ui.reload();
  await ui.locator('[data-node-id="node:extra"]').waitFor();
  await saved();
  await fit();
  samePositions(await rendered(), coordinates(final), "Reload preserves the stopped hierarchy");
  assert.deepEqual(
    await paths(),
    savedPaths,
    "Saved routing must survive reload without a route jump.",
  );
  await screenshot("saved-hierarchy");
  progress("Stop saves exactly the visible layout and automatic routes survive reload");

  phase = "default free mode and narrow controls";
  panel = await start(false);
  assert.equal(await panel.getByLabel("Layout mode", { exact: true }).inputValue(), "free");
  assert.equal(await panel.locator("#force-direction").isVisible(), false);
  await pause(panel);
  await panel.getByLabel("Layout mode", { exact: true }).selectOption("hierarchical");
  assert.equal(await panel.locator("#force-direction").isVisible(), true);
  assert.equal(
    await panel.getByRole("button", { name: "Resume layout", exact: true }).isVisible(),
    true,
  );
  await ui.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await panel.evaluate((element) => element.scrollWidth > element.clientWidth + 1),
    false,
  );
  const narrowStop = panel.getByRole("button", { name: "Stop and keep layout", exact: true });
  const [stopBox, panelBox, canvasBox] = await Promise.all([
    narrowStop.boundingBox(),
    panel.boundingBox(),
    ui.locator("#canvas-wrap").boundingBox(),
  ]);
  assert(stopBox && panelBox && canvasBox, "The narrow panel and Stop button must be rendered.");
  for (const [label, bounds] of [
    ["panel", panelBox],
    ["canvas", canvasBox],
  ] as const) {
    assert(
      stopBox.x >= bounds.x - 1 &&
        stopBox.y >= bounds.y - 1 &&
        stopBox.x + stopBox.width <= bounds.x + bounds.width + 1 &&
        stopBox.y + stopBox.height <= bounds.y + bounds.height + 1,
      `Stop must remain fully inside the visible ${label} without scrolling.`,
    );
  }
  assert(stopBox.y >= 0 && stopBox.y + stopBox.height <= 844, "Stop must fit inside the viewport.");
  assert(
    await narrowStop.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const target = document.elementFromPoint(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
      );
      return target !== null && element.contains(target);
    }),
    "The visible Stop button must receive pointer input.",
  );
  observations.narrowStop = {
    stopBox,
    panelBox,
    canvasBox,
    scrollTop: await panel.evaluate((element) => element.scrollTop),
  };
  await screenshot("narrow-hierarchy-controls");
  await ui.setViewportSize({ width: 1440, height: 1000 });
  await panel.getByLabel("Layout mode", { exact: true }).selectOption("free");
  await panel.getByRole("button", { name: "Stop and keep layout", exact: true }).click();
  await panel.waitFor({ state: "hidden" });
  await saved();
  progress(
    "Free remains the default and hierarchy controls work without resuming a paused session",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await Promise.all(
    ["failure.json", "failure.png"].map((name) => rm(path.join(artifacts, name), { force: true })),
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
  await rm(directory, { recursive: true, force: true });
}
