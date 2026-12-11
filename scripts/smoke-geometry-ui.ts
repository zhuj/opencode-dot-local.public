/**
 * Real-browser correctness checks for geometry shortcuts, culling and gestures.
 * Build first, then run:
 *   CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-geometry-ui.ts
 * Optional: GEOMETRY_UI_DIST=/path/to/editor GEOMETRY_UI_ARTIFACTS=/path/to/results
 * The fixture is synthetic; the source project and user models are never opened.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import type { ModelDocument, Operation, Point, Profile } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const publicDirectory = process.env.GEOMETRY_UI_DIST ?? path.join(repository, "dist/editor");
const artifacts =
  process.env.GEOMETRY_UI_ARTIFACTS ?? path.join(repository, ".tmp/geometry-ui-smoke");
const expectCulling = process.env.GEOMETRY_UI_EXPECT_CULLING !== "0";
const modelId = "geometry-ui";
const mainView = "main";
const browserArgs = ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"];
await mkdir(artifacts, { recursive: true });

const profile: Profile = {
  id: "geometry-smoke",
  version: "1.0.0",
  label: "Geometry smoke",
  description: "Synthetic renderer regression fixture.",
  nodeTypes: [
    {
      id: "box",
      label: "Box",
      shape: "rounded",
      color: "#305f7a",
      properties: { status: { type: "string", label: "Status" } },
      ports: [
        { id: "flow", label: "flow", direction: "both", side: "right" },
        { id: "spare", label: "spare", direction: "both", side: "right" },
      ],
    },
  ],
  edgeTypes: [
    {
      id: "association",
      label: "Association",
      sources: ["box"],
      targets: ["box"],
      allowParallel: true,
      color: "#7450a0",
      lineStyle: "dashed",
      properties: { directed: { type: "boolean", label: "Directed", default: false } },
    },
  ],
  constraints: [],
};

const directory = await mkdtemp(path.join(tmpdir(), "geometry-ui-smoke-"));
const app = await startServer({
  dataDirectory: directory,
  publicDirectory,
  port: 0,
  geometryFlushDelayMs: 50,
});
app.service.registry.register(profile);
const base = await app.service.createModel({
  id: modelId,
  name: "Geometry UI smoke",
  profileId: profile.id,
});
assert(base.document.views[mainView]);
const operations: Operation[] = [];
for (const [id, x, y, width, height] of [
  ["a", 80, 80, 120, 64],
  ["b", 600, 80, 120, 64],
  ["c", 80, 420, 120, 64],
  ["d", 400, 420, 120, 64],
  ["left", -220, 160, 100, 50],
  ["right", 780, 160, 100, 50],
] as const) {
  operations.push(
    {
      kind: "createEntity",
      entity: { id, type: "box", label: id === "a" ? "Alpha" : id.toUpperCase(), properties: {} },
    },
    {
      kind: "addNodeOccurrence",
      viewId: mainView,
      occurrence: { id, entityId: id, x, y, width, height },
    },
  );
}
for (const [id, sourceId, targetId, bends] of [
  ["inside", "a", "b", [{ x: 380, y: 260 }]],
  [
    "crossing",
    "left",
    "right",
    [
      { x: -50, y: 140 },
      { x: 770, y: 140 },
    ],
  ],
  [
    "bottom",
    "c",
    "d",
    [
      { x: 300, y: 434 },
      { x: 300, y: 520 },
      { x: 400, y: 520 },
    ],
  ],
] as const) {
  operations.push(
    {
      kind: "createRelationship",
      relationship: {
        id,
        type: "association",
        sourceId,
        targetId,
        ...(id === "inside" ? { sourcePortId: "flow", targetPortId: "flow" } : {}),
        label: `${id} curve`,
        properties: { directed: false },
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: mainView,
      occurrence: {
        id,
        relationshipId: id,
        sourceOccurrenceId: sourceId,
        targetOccurrenceId: targetId,
        routingPoints: [...bends],
        routing: id === "bottom" ? "orthogonal-rounded" : "smooth",
        routeMode: "manual",
      },
    },
  );
}
operations.push(
  { kind: "updateViewLayout", viewId: mainView, settings: { caption: "label" } },
  { kind: "createView", viewId: "wide", name: "43k-wide fit fixture" },
  {
    kind: "addNodeOccurrence",
    viewId: "wide",
    occurrence: { id: "wide-a", entityId: "a", x: 0, y: 100, width: 120, height: 64 },
  },
  {
    kind: "addNodeOccurrence",
    viewId: "wide",
    occurrence: { id: "wide-b", entityId: "b", x: 43_000, y: 100, width: 120, height: 64 },
  },
);
await app.service.apply(modelId, {
  expectedRevision: base.document.revision,
  expectedChecksum: base.checksum,
  operations,
});

interface WireAction {
  kind: string;
  isOperation?: boolean;
  newBounds?: { elementId: string }[];
  operationList?: WireAction[];
}
interface OverviewHoverTransition {
  over: number;
  out: number;
  trustedMoves: number;
  untrustedMoves: number;
  frames: number;
  missingHoverFrames: number;
  missingCaptionFrames: number;
  classChanges: number;
}
const wire: WireAction[] = [];
const errors: string[] = [];
const checks: { name: string; details?: unknown }[] = [];
const checked = (name: string, details?: unknown) => {
  checks.push({ name, details });
  console.log("PASS", name, details === undefined ? "" : JSON.stringify(details));
};
const browser = await chromium
  .launch({ executablePath, headless: true, args: browserArgs })
  .catch(async (error) => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
    throw error;
  });
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
page.setDefaultTimeout(15_000);
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("websocket", (socket) =>
  socket.on("framesent", (event) => {
    try {
      const message = JSON.parse(String(event.payload));
      if (message.params?.action?.isOperation) wire.push(message.params.action);
    } catch {
      /* Ignore non-JSON transport frames. */
    }
  }),
);
await page.addInitScript(() => {
  const request = window.requestAnimationFrame.bind(window),
    cancel = window.cancelAnimationFrame.bind(window);
  let held = false,
    next = 1_000_000_000,
    cancelled = 0;
  const pending = new Map<number, { callback: FrameRequestCallback; native?: number }>();
  window.requestAnimationFrame = (callback) => {
    if (!held) return request(callback);
    const id = ++next;
    pending.set(id, { callback });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const entry = pending.get(id);
    if (entry) {
      if (entry.native !== undefined) cancel(entry.native);
      pending.delete(id);
      cancelled++;
    } else cancel(id);
  };
  const smoke = {
    hold() {
      held = true;
    },
    release() {
      held = false;
      for (const [id, entry] of pending)
        entry.native = request((time) => {
          if (!pending.delete(id)) return;
          entry.callback(time);
        });
    },
    queued: () => pending.size,
    cancelled: () => cancelled,
    pathBoundsReads: 0,
  };
  (window as unknown as { geometrySmoke: typeof smoke }).geometrySmoke = smoke;
  const bounds = SVGGraphicsElement.prototype.getBBox;
  SVGGraphicsElement.prototype.getBBox = function (...args) {
    if (this.matches("path.link-hit")) smoke.pathBoundsReads++;
    return bounds.apply(this, args);
  };
});

const snapshot = () => app.service.getModel(modelId);
const source = async (): Promise<ModelDocument> =>
  JSON.parse(await readFile(path.join(directory, `${modelId}.json`), "utf8"));
function fixtureNode(document: ModelDocument, id: string) {
  const node = document.views[mainView]?.nodes[id];
  assert(node, `Missing fixture node ${id}.`);
  return node;
}
const near = (
  actual: number,
  expected: number,
  tolerance = 0.02,
  message = "coordinates agree",
) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected}`);
};
async function until(predicate: () => Promise<boolean>, message: string): Promise<void> {
  const deadline = performance.now() + 10_000;
  do {
    if (await predicate()) return;
    await delay(25);
  } while (performance.now() < deadline);
  throw new Error(message);
}
async function frames(count = 3): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const next = () => {
          if (--count <= 0) resolve();
          else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      }),
    count,
  );
}
const mainSelector = "#canvas-host .sprotty-graph";
async function open(view = mainView, count = 6): Promise<void> {
  await page.goto(`${app.url}/?model=${modelId}&view=${view}`);
  await page.waitForFunction(
    ({ count }) =>
      document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === count &&
      document.querySelector<HTMLSelectElement>("#presentation-mode")?.disabled === false &&
      document.getElementById("canvas-wrap")?.getAttribute("aria-busy") !== "true",
    { count },
  );
  await frames();
}
async function matrix() {
  return page.locator(`${mainSelector} > g`).evaluate((element) => {
    const m = (element as SVGGraphicsElement).getScreenCTM();
    if (!m) throw new Error("No viewport matrix");
    return { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f };
  });
}
async function setZoom(zoom: number): Promise<void> {
  const canvas = await page.locator("#canvas-host").boundingBox();
  assert(canvas);
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  const current = (await matrix()).a;
  await page.mouse.wheel(0, -Math.log(zoom / current) / 0.005);
  await until(
    async () => Math.abs((await matrix()).a - zoom) < 0.0001,
    "Wheel zoom did not settle",
  );
  await page.mouse.move(10, 10);
  await frames();
}
async function screen(point: Point): Promise<Point> {
  const m = await matrix();
  return { x: point.x * m.a + point.y * m.c + m.e, y: point.x * m.b + point.y * m.d + m.f };
}
async function bodyPoint(id: string): Promise<Point> {
  const node = fixtureNode(await source(), id);
  // The exact center is a connection candidate. Use an interior body point
  // away from the center, perimeter handles, named ports and edge endpoints.
  return screen({ x: node.x + node.width * 0.28, y: node.y + node.height * 0.65 });
}
async function selected(ids: string[]): Promise<void> {
  await page.waitForFunction((expected) => {
    const actual = [
      ...document.querySelectorAll(
        "#canvas-host .workspace-node.selected[data-node-id], #canvas-host .link-line.link-selected[data-edge-id]",
      ),
    ]
      .map((el) => el.getAttribute("data-node-id") ?? el.getAttribute("data-edge-id"))
      .sort();
    return JSON.stringify(actual) === JSON.stringify(expected);
  }, [...ids].sort());
}
async function clickNode(id: string, additive = false): Promise<void> {
  const point = await bodyPoint(id);
  if (additive) await page.keyboard.down("Shift");
  await page.mouse.click(point.x, point.y);
  if (additive) await page.keyboard.up("Shift");
  await frames();
}
const boundsCommands = () => {
  const count = (action: WireAction): number =>
    action.kind === "changeBounds"
      ? 1
      : (action.operationList ?? []).reduce((sum, child) => sum + count(child), 0);
  return wire.reduce((sum, action) => sum + count(action), 0);
};
async function hold(): Promise<void> {
  await page.evaluate(() => Reflect.get(window, "geometrySmoke").hold());
}
async function release(): Promise<void> {
  await page.evaluate(() => Reflect.get(window, "geometrySmoke").release());
  await frames();
}
async function pan(dx: number, dy: number): Promise<void> {
  const box = await page.locator("#canvas-host").boundingBox();
  assert(box);
  const start = { x: box.x + box.width * (dx < 0 ? 0.85 : 0.15), y: box.y + box.height * 0.8 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 4 });
  await page.mouse.up({ button: "right" });
  await frames();
}
async function clearSelection(): Promise<void> {
  const box = await page.locator("#canvas-host").boundingBox();
  assert(box);
  await page.mouse.click(box.x + 12, box.y + 12);
  await selected([]);
}
async function canonicalGeometry() {
  return page.evaluate(() => {
    const attrs = (element: Element, names: string[]) =>
      Object.fromEntries(names.map((name) => [name, element.getAttribute(name)]));
    const sorted = <T extends { id: string | null }>(items: T[]) =>
      items.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    return {
      nodes: sorted(
        [...document.querySelectorAll("#canvas-host [data-node-id]")].map((node) => ({
          id: node.getAttribute("data-node-id"),
          ...attrs(node, ["transform", "data-label"]),
          labels: [...node.querySelectorAll(".node-caption tspan")].map((line) => ({
            text: line.textContent,
            ...attrs(line, ["x", "y"]),
          })),
          ports: [...node.querySelectorAll(".workspace-port")].map((port) =>
            attrs(port, ["data-port-key", "transform"]),
          ),
        })),
      ),
      edges: sorted(
        [...document.querySelectorAll("#canvas-host [data-edge-id]")].map((edge) => ({
          id: edge.getAttribute("data-edge-id"),
          ...attrs(edge, ["data-label", "data-routing", "data-line-style"]),
          paths: [...edge.querySelectorAll("path.link-route,path.link-hit")].map((p) =>
            attrs(p, ["d", "stroke", "stroke-dasharray"]),
          ),
          markers: [...edge.querySelectorAll("[data-marker-side]")].map((marker) =>
            attrs(marker, ["data-marker-side", "transform", "d"]),
          ),
          labels: [...edge.querySelectorAll(".route-label")].map((label) => ({
            ...attrs(label, ["x", "y", "data-route-label"]),
            lines: [...label.querySelectorAll("tspan")].map((line) => ({
              text: line.textContent,
              ...attrs(line, ["x", "y"]),
            })),
          })),
        })),
      ),
    };
  });
}
async function edgeProbe() {
  return page.locator('[data-edge-id="edge:inside"] path.link-hit').evaluate((path) => {
    const p = path as SVGPathElement,
      length = p.getTotalLength(),
      offset = length * 0.27;
    const at = p.getPointAtLength(offset),
      before = p.getPointAtLength(Math.max(0, offset - 0.5));
    const m = p.getScreenCTM();
    if (!m) throw new Error("No route matrix");
    const center = new DOMPoint(at.x, at.y).matrixTransform(m),
      previous = new DOMPoint(before.x, before.y).matrixTransform(m);
    const dx = center.x - previous.x,
      dy = center.y - previous.y,
      size = Math.hypot(dx, dy);
    const hit = (distance: number) =>
      document
        .elementFromPoint(center.x - (dy / size) * distance, center.y + (dx / size) * distance)
        ?.closest("[data-edge-id]")
        ?.getAttribute("data-edge-id");
    return {
      center: { x: center.x, y: center.y },
      inside: [hit(-5), hit(5)],
      outside: [hit(-9), hit(9)],
    };
  });
}
async function controlWidths(): Promise<number[]> {
  return page
    .locator('[data-edge-id="edge:inside"] [data-endpoint]')
    .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().width));
}

try {
  await open();
  assert.equal(await page.locator("#snap-to-grid").getAttribute("aria-pressed"), "false");
  checked("synthetic fixture loads with named ports and three route kinds");

  await clickNode("a");
  await selected(["node:a"]);
  const initial = await source(),
    original = fixtureNode(initial, "a"),
    m = await matrix();
  const start = await bodyPoint("a"),
    commandCount = boundsCommands();
  const dx = 43,
    dy = 29;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await hold();
  await page.mouse.move(start.x + 10, start.y + 5);
  await page.mouse.move(start.x + dx, start.y + dy);
  assert.ok((await page.evaluate(() => Reflect.get(window, "geometrySmoke").queued())) > 0);
  await page.mouse.up();
  await release();
  const expected = { x: Math.round(original.x + dx / m.a), y: Math.round(original.y + dy / m.a) };
  await until(async () => {
    const node = fixtureNode(await source(), "a");
    return node.x === expected.x && node.y === expected.y;
  }, "Final pointerup position was not persisted");
  await delay(650);
  const moved = await source();
  assert.equal(moved.revision, initial.revision + 1);
  assert.equal(boundsCommands() - commandCount, 1);
  assert.equal(
    await page.locator(".gesture-layer [data-node-id], [data-gesture-muted]").count(),
    0,
  );
  checked("queued move releases at final coordinates and persists exactly once", {
    expected,
    revision: moved.revision,
  });

  const cancelBefore = await source(),
    cancelCount = boundsCommands(),
    cancelStart = await bodyPoint("a");
  await page.mouse.move(cancelStart.x, cancelStart.y);
  await page.mouse.down();
  await hold();
  await page.mouse.move(cancelStart.x + 70, cancelStart.y + 45);
  const cancellations = await page.evaluate(() => Reflect.get(window, "geometrySmoke").cancelled());
  await page.keyboard.press("Escape");
  await release();
  await page.mouse.up();
  await frames();
  await delay(650);
  assert.deepEqual(await source(), cancelBefore);
  assert.equal(boundsCommands(), cancelCount);
  assert.ok(
    (await page.evaluate(() => Reflect.get(window, "geometrySmoke").cancelled())) > cancellations,
  );
  assert.equal(await page.locator(".gesture-layer > g > *, [data-gesture-muted]").count(), 0);
  checked("Escape cancels queued work without late source or preview changes");

  await clickNode("a");
  await clickNode("b", true);
  await selected(["node:a", "node:b"]);
  const returnStart = await bodyPoint("a");
  await page.mouse.move(returnStart.x, returnStart.y);
  await page.mouse.down();
  await hold();
  await page.mouse.move(returnStart.x + 35, returnStart.y + 20);
  await page.mouse.move(returnStart.x, returnStart.y);
  await page.mouse.up();
  await release();
  await selected(["node:a", "node:b"]);
  assert.equal(boundsCommands(), cancelCount);
  checked("out-and-back movement inside one frame remains a drag and retains multiselection");

  await clearSelection();
  const geometryBeforeReload = await canonicalGeometry();
  await open();
  assert.deepEqual(await canonicalGeometry(), geometryBeforeReload);
  checked("incremental moved-node and edge geometry equals a complete reload");

  const probe = await edgeProbe();
  await page.mouse.click(probe.center.x, probe.center.y);
  await selected(["edge:inside"]);
  const widths = await controlWidths();
  assert.equal(widths.length, 2);
  for (const width of widths) near(width, 9.5, 0.1);
  for (const id of (await edgeProbe()).inside) assert.equal(id, "edge:inside");
  for (const id of (await edgeProbe()).outside) assert.notEqual(id, "edge:inside");
  const viewportBefore = await matrix();
  await pan(64, -24);
  const viewportAfter = await matrix();
  near(viewportAfter.a, viewportBefore.a);
  near(viewportAfter.e - viewportBefore.e, 64);
  near(viewportAfter.f - viewportBefore.f, -24);
  await pan(-64, 24);
  const viewportReturned = await matrix();
  for (const key of ["a", "d", "e", "f"] as const) near(viewportReturned[key], viewportBefore[key]);
  await page.locator("#zoom-in").click();
  await frames();
  near((await matrix()).a, viewportBefore.a * 1.2, 0.0001);
  for (const width of await controlWidths()) near(width, 9.5, 0.1);
  const zoomProbe = await edgeProbe();
  for (const id of zoomProbe.inside) assert.equal(id, "edge:inside");
  for (const id of zoomProbe.outside) assert.notEqual(id, "edge:inside");
  const portHit = await page
    .locator('[data-node-id="node:a"] .workspace-port')
    .first()
    .evaluate((port) => {
      const hit = port.querySelector(".port-hit") as SVGGraphicsElement,
        box = hit.getBBox(),
        matrix = hit.getScreenCTM();
      if (!matrix) return false;
      const point = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(
        matrix,
      );
      return document.elementFromPoint(point.x, point.y)?.closest(".workspace-port") === port;
    });
  assert.equal(portHit, true);
  await page.locator("#zoom-out").click();
  await frames();
  near((await matrix()).a, viewportBefore.a, 0.0001);
  checked(
    "pan and zoom preserve viewport coordinates, named-port hits, and fixed-size edge controls/strokes",
  );

  await clearSelection();
  const marqueeStart = await screen({ x: 40, y: 50 }),
    marqueeEnd = await screen({ x: 760, y: 310 });
  const routeCases = await page.evaluate(() =>
    ["inside", "crossing"].map((id) => {
      const p = document.querySelector(
        `[data-edge-id="edge:${id}"] path.link-hit`,
      ) as SVGGraphicsElement;
      const { x, y, width, height } = p.getBBox();
      return { id, bounds: { x, y, width, height } };
    }),
  );
  const [insideRoute, crossingRoute] = routeCases;
  assert(insideRoute && crossingRoute, "Both marquee route fixtures must be present.");
  assert.ok(
    insideRoute.bounds.x >= 40 &&
      insideRoute.bounds.y >= 50 &&
      insideRoute.bounds.x + insideRoute.bounds.width <= 760 &&
      insideRoute.bounds.y + insideRoute.bounds.height <= 310,
  );
  assert.ok(
    crossingRoute.bounds.x < 40 && crossingRoute.bounds.x + crossingRoute.bounds.width > 760,
  );
  await page.mouse.move(marqueeStart.x, marqueeStart.y);
  await page.mouse.down();
  await page.mouse.move(marqueeEnd.x, marqueeEnd.y, { steps: 5 });
  await page.evaluate(() => {
    Reflect.get(window, "geometrySmoke").pathBoundsReads = 0;
  });
  await page.mouse.up();
  await selected(["node:a", "node:b", "edge:inside"]);
  await frames();
  assert.equal(await page.evaluate(() => Reflect.get(window, "geometrySmoke").pathBoundsReads), 0);
  checked(
    "marquee selects contained nodes/curve, excludes crossing-only curve, and reads no edge DOM bounds",
  );

  const old = await snapshot();
  const changed = await app.service.apply(modelId, {
    expectedRevision: old.document.revision,
    expectedChecksum: old.checksum,
    operations: [
      {
        kind: "updateEntity",
        entityId: "a",
        label: "Alpha updated",
        properties: { status: "ready" },
      },
      {
        kind: "updateRelationship",
        relationshipId: "inside",
        label: "Updated curve\nSecond line",
        properties: { directed: true },
      },
    ],
  });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-node-id="node:a"]')?.getAttribute("data-label") ===
        "Alpha updated" &&
      document.querySelectorAll('[data-edge-id="edge:inside"] .edge-caption tspan').length === 2 &&
      !!document.querySelector('[data-edge-id="edge:inside"] [data-marker-side="target"]'),
  );
  assert.equal(await page.locator('[data-node-id="node:a"] .node-status').count(), 1);
  assert.equal(
    await page
      .locator('[data-edge-id="edge:inside"] path.link-route')
      .getAttribute("stroke-dasharray"),
    "8 5",
  );
  await clearSelection();
  await frames();
  const styled = await canonicalGeometry();
  await open();
  assert.deepEqual(await canonicalGeometry(), styled);
  assert.equal((await source()).revision, changed.document.revision);
  checked(
    "semantic label, status and marker-style changes render correctly and survive full refresh",
  );

  const inside = await edgeProbe();
  await page.mouse.click(inside.center.x, inside.center.y);
  await selected(["edge:inside"]);
  const canvas = await page.locator("#canvas-host").boundingBox();
  assert(canvas);
  const beforeExit = await matrix();
  for (let i = 0; i < 4; i++) await pan(canvas.width * 0.65, 0);
  const attached = await page.locator("#canvas-host .workspace-node[data-node-id]").count();
  if (expectCulling) assert.ok(attached < 6, "Unselected fully offscreen nodes should be detached");
  assert.equal(
    await page.locator('[data-edge-id="edge:inside"] [data-endpoint]').count(),
    2,
    "Selected controls stay attached",
  );
  for (let i = 0; i < 4; i++) await pan(-canvas.width * 0.65, 0);
  await page.waitForFunction(
    () => document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 6,
  );
  const afterExit = await matrix();
  for (const key of ["a", "d", "e", "f"] as const) near(afterExit[key], beforeExit[key], 0.05);
  const returnedProbe = await edgeProbe();
  for (const id of returnedProbe.inside) assert.equal(id, "edge:inside");
  assert.equal(await page.locator('[data-edge-id="edge:inside"] [data-endpoint]').count(), 2);
  checked(
    "offscreen elements re-enter in the correct geometry and selected controls remain usable",
    { attachedWhileOffscreen: attached },
  );

  await clearSelection();
  await page.mouse.move(10, 10);
  await frames();
  const overviewBefore = await source(),
    overviewOperations = wire.length;
  const detailSelector =
    "#canvas-host text.node-caption, #canvas-host text.node-kind, #canvas-host text.port-label, #canvas-host text.route-label";
  const fullLabelCount = await page.locator(detailSelector).count();
  assert.ok(fullLabelCount > 0);
  await page.evaluate((selector) => {
    const labels = [...document.querySelectorAll(selector)];
    const owners = labels.map((label) => label.closest(".workspace-node, .sprotty-edge"));
    if (owners.some((owner) => !owner)) throw new Error("A fixture label has no diagram owner.");
    Reflect.set(window, "overviewOriginalLabels", labels);
    Reflect.set(window, "overviewOriginalLabelOwners", owners);
  }, detailSelector);
  await setZoom(0.22);
  assert.equal(await page.locator(mainSelector).getAttribute("data-detail-level"), "overview");
  assert.equal(await page.locator(detailSelector).count(), 0);
  assert.equal(await page.locator("#canvas-host path.link-hit").count(), 3);
  assert.equal(await page.locator("#canvas-host .workspace-port").count(), 12);
  assert.equal(
    await page.locator('[data-node-id="node:a"] > title').textContent(),
    "Alpha updated",
  );
  assert.equal(
    await page.locator('[data-node-id="node:a"]').getAttribute("aria-label"),
    "Alpha updated",
  );
  await pan(70, 30);
  await pan(-70, -30);
  await setZoom(0.28);
  assert.equal(
    await page.locator(detailSelector).count(),
    0,
    "Hysteresis avoids label churn near the threshold",
  );
  await setZoom(0.32);
  assert.equal(await page.locator(detailSelector).count(), fullLabelCount);
  assert.equal(
    await page.evaluate(() =>
      (Reflect.get(window, "overviewOriginalLabels") as Element[]).every(
        (label) => label.isConnected,
      ),
    ),
    true,
  );
  checked(
    "overview zoom retains shapes, ports, hit paths and titles, then restores the original labels",
  );

  // Retain text first, then cull its whole parent. Crossing the zoom threshold
  // must restore that same text inside a disconnected parent before re-entry.
  await setZoom(0.22);
  const retainedViewport = await matrix();
  const retainedCanvas = await page.locator("#canvas-host").boundingBox();
  assert(retainedCanvas);
  for (let i = 0; i < 4; i++) await pan(retainedCanvas.width * 0.65, 0);
  await page.mouse.move(10, 10);
  await frames();
  assert.equal(
    await page.evaluate(() =>
      (Reflect.get(window, "overviewOriginalLabelOwners") as Element[]).every(
        (owner) => !owner.isConnected,
      ),
    ),
    true,
    "This scenario must actually cull the parents of retained labels",
  );
  assert.equal(await page.locator(detailSelector).count(), 0);
  await setZoom(0.32);
  assert.equal(await page.locator(mainSelector).getAttribute("data-detail-level"), null);
  assert.equal(
    await page.evaluate(() => {
      const labels = Reflect.get(window, "overviewOriginalLabels") as Element[];
      const owners = Reflect.get(window, "overviewOriginalLabelOwners") as Element[];
      return labels.every(
        (label, index) =>
          !label.isConnected && !owners[index]?.isConnected && owners[index]?.contains(label),
      );
    }),
    true,
    "Zooming in must restore original labels inside the still-culled parents",
  );
  // The offscreen zoom changes the screen-space pan distance. Undo the original
  // model displacement with genuine bounded pointer drags at the new scale.
  const zoomRatio = 0.32 / retainedViewport.a;
  const center = {
    x: retainedCanvas.x + retainedCanvas.width / 2,
    y: retainedCanvas.y + retainedCanvas.height / 2,
  };
  const expectedViewport = {
    e: center.x + (retainedViewport.e - center.x) * zoomRatio,
    f: center.y + (retainedViewport.f - center.y) * zoomRatio,
  };
  const offscreenViewport = await matrix();
  const returnX = expectedViewport.e - offscreenViewport.e;
  const returnY = expectedViewport.f - offscreenViewport.f;
  const returnSteps = Math.max(1, Math.ceil(Math.abs(returnX) / (retainedCanvas.width * 0.6)));
  for (let i = 0; i < returnSteps; i++) await pan(returnX / returnSteps, returnY / returnSteps);
  await page.mouse.move(10, 10);
  await frames();
  const reenteredViewport = await matrix();
  near(reenteredViewport.e, expectedViewport.e, 0.05);
  near(reenteredViewport.f, expectedViewport.f, 0.05);
  assert.equal(await page.locator(detailSelector).count(), fullLabelCount);
  assert.equal(
    await page.evaluate(() => {
      const labels = Reflect.get(window, "overviewOriginalLabels") as Element[];
      const owners = Reflect.get(window, "overviewOriginalLabelOwners") as Element[];
      return labels.every((label, index) => label.isConnected && owners[index]?.contains(label));
    }),
    true,
    "Viewport re-entry must retain the exact original text elements and owners",
  );
  checked(
    "retained overview text restores inside culled parents and preserves identity on re-entry",
  );

  await setZoom(0.22);
  const overviewProbe = await edgeProbe();
  await page.mouse.move(overviewProbe.center.x, overviewProbe.center.y);
  await page.waitForFunction(
    () =>
      !!document.querySelector(
        '.sprotty-edge.mouseover [data-edge-id="edge:inside"] .edge-caption',
      ),
  );
  await frames();
  const idleHoverEvents = await page.evaluate(async () => {
    let count = 0;
    const listener = (event: Event) => {
      if ((event.target as Element)?.closest?.('[data-edge-id="edge:inside"]')) count++;
    };
    document.addEventListener("mouseover", listener);
    document.addEventListener("mouseout", listener);
    await new Promise((resolve) => setTimeout(resolve, 400));
    document.removeEventListener("mouseover", listener);
    document.removeEventListener("mouseout", listener);
    return count;
  });
  assert.equal(idleHoverEvents, 0, "Restoring a hovered label must not restart the hover loop");
  // Allow the normal information popover to finish its delay, then dismiss it
  // through the UI so it cannot cover the caption point being tested.
  await delay(300);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#usage-popover").isVisible(), false);
  const captionProbe = await page.evaluate(() => {
    const group = document.querySelector('[data-edge-id="edge:inside"]');
    const outer = group?.closest(".sprotty-edge");
    const caption = group?.querySelector("[data-edge-label]");
    if (!group || !outer || !caption)
      throw new Error("The hovered overview caption is unavailable.");
    const bounds = caption.getBoundingClientRect();
    let point: { x: number; y: number } | undefined;
    for (let y = Math.ceil(bounds.top); y <= bounds.bottom && !point; y++) {
      for (let x = Math.ceil(bounds.left); x <= bounds.right; x++) {
        if (document.elementFromPoint(x, y)?.closest("[data-edge-label]") === caption) {
          point = { x, y };
          break;
        }
      }
    }
    if (!point) throw new Error("No genuine low-zoom caption hit point was found.");
    const sample: OverviewHoverTransition = {
      over: 0,
      out: 0,
      trustedMoves: 0,
      untrustedMoves: 0,
      frames: 0,
      missingHoverFrames: 0,
      missingCaptionFrames: 0,
      classChanges: 0,
    };
    const owned = (target: EventTarget | null) =>
      target instanceof Node && (group.contains(target) || caption.contains(target));
    const over = (event: MouseEvent) => {
      if (owned(event.target) || owned(event.relatedTarget)) sample.over++;
    };
    const out = (event: MouseEvent) => {
      if (owned(event.target) || owned(event.relatedTarget)) sample.out++;
    };
    const move = (event: PointerEvent) => {
      if (owned(event.target)) {
        if (event.isTrusted) sample.trustedMoves++;
        else sample.untrustedMoves++;
      }
    };
    document.addEventListener("mouseover", over, true);
    document.addEventListener("mouseout", out, true);
    document.addEventListener("pointermove", move, true);
    const observe = new MutationObserver((records) => {
      sample.classChanges += records.filter((record) => record.attributeName === "class").length;
    });
    observe.observe(outer, { attributes: true });
    let active = true;
    const frame = () => {
      if (!active) return;
      sample.frames++;
      if (!outer.classList.contains("mouseover")) sample.missingHoverFrames++;
      if (!caption.isConnected || group.querySelector("[data-edge-label]") !== caption)
        sample.missingCaptionFrames++;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    Reflect.set(window, "finishOverviewHoverTransition", () => {
      active = false;
      observe.disconnect();
      document.removeEventListener("mouseover", over, true);
      document.removeEventListener("mouseout", out, true);
      document.removeEventListener("pointermove", move, true);
      return sample;
    });
    return point;
  });
  await page.mouse.move(captionProbe.x, captionProbe.y);
  await delay(180);
  const captionTransition = await page.evaluate(() =>
    (Reflect.get(window, "finishOverviewHoverTransition") as () => OverviewHoverTransition)(),
  );
  assert.equal(captionTransition.trustedMoves, 1);
  assert.equal(captionTransition.untrustedMoves, 0);
  assert.ok(captionTransition.frames > 0);
  assert.equal(captionTransition.missingHoverFrames, 0);
  assert.equal(captionTransition.missingCaptionFrames, 0);
  assert.ok(
    captionTransition.over <= 2 && captionTransition.out <= 2,
    "A child transition must not restart the hover loop",
  );
  checked(
    "trusted movement onto a restored overview caption preserves hover and text on every frame",
    captionTransition,
  );
  await page.mouse.click(overviewProbe.center.x, overviewProbe.center.y);
  await selected(["edge:inside"]);
  await page.mouse.move(10, 10);
  await frames();
  assert.ok(await page.locator('[data-edge-id="edge:inside"] .route-label').count());
  assert.equal(await page.locator('[data-edge-id="edge:inside"] [data-endpoint]').count(), 2);
  await clearSelection();
  await page.mouse.move(10, 10);
  await frames();
  assert.equal(await page.locator(detailSelector).count(), 0);
  checked(
    "hovered and selected edges reveal labels without idle events and retain editing controls at overview zoom",
  );

  assert.equal(await page.locator('[data-node-id="node:c"] .node-caption').count(), 0);
  const overviewNode = await bodyPoint("c");
  await page.mouse.move(overviewNode.x, overviewNode.y);
  await page.waitForFunction(() => !!document.querySelector('[data-node-id="node:c"].mouseover'));
  assert.equal(await page.locator('[data-node-id="node:c"] .node-caption').count(), 1);
  await page.mouse.move(10, 10);
  await frames();
  assert.equal(await page.locator('[data-node-id="node:c"] .node-caption').count(), 0);
  await clickNode("c");
  await selected(["node:c"]);
  await page.mouse.move(10, 10);
  await frames();
  assert.equal(await page.locator('[data-node-id="node:c"] .node-caption').count(), 1);
  await clearSelection();
  await page.mouse.move(10, 10);
  await frames();
  assert.equal(await page.locator('[data-node-id="node:c"] .node-caption').count(), 0);
  await page.locator("#find-query").fill("Alpha updated");
  await page.waitForFunction(
    () => !!document.querySelector('[data-node-id="node:a"].find-highlight .node-caption'),
  );
  await page.waitForFunction(() =>
    /^\d+ matches?$/.test(document.querySelector("#find-count")?.textContent ?? ""),
  );
  await clearSelection();
  await page.mouse.move(10, 10);
  await frames();
  assert.equal(
    await page
      .locator('[data-node-id="node:a"].selected, [data-node-id="node:a"].mouseover')
      .count(),
    0,
    "Search matches must reveal their labels without hover or selection",
  );
  assert.equal(await page.locator('[data-node-id="node:a"] .node-caption').count(), 1);
  await page.locator("#find-clear").click();
  await page.waitForFunction(
    () =>
      !document.querySelector(
        '[data-node-id="node:a"].find-highlight, [data-node-id="node:a"] .node-caption',
      ),
  );
  assert.equal(await page.locator(detailSelector).count(), 0);
  checked(
    "overview reveals hovered, selected and search-highlighted node labels without source changes",
  );

  await page.locator("#view-menu > summary").click();
  await page.locator("#always-show-labels").check();
  await page.waitForFunction(
    () => !document.querySelector('#canvas-host .sprotty-graph[data-detail-level="overview"]'),
  );
  assert.equal(await page.locator(detailSelector).count(), fullLabelCount);
  await page.locator("#view-menu > summary").click();
  await open();
  await setZoom(0.22);
  assert.equal(await page.locator("#always-show-labels").isChecked(), true);
  assert.equal(await page.locator(detailSelector).count(), fullLabelCount);
  await page.locator("#view-menu > summary").click();
  await page.locator("#always-show-labels").uncheck();
  await page.locator("#view-menu > summary").click();
  await page.waitForFunction(
    () => !!document.querySelector('#canvas-host .sprotty-graph[data-detail-level="overview"]'),
  );
  assert.equal(await page.locator(detailSelector).count(), 0);
  assert.deepEqual(await source(), overviewBefore);
  assert.equal(
    wire.length,
    overviewOperations,
    "Presentation preferences must not persist model operations",
  );
  checked(
    "Always show labels is immediate, survives reload, and changes no model revision or source geometry",
  );

  const overviewSnapshot = await snapshot();
  await app.service.apply(modelId, {
    expectedRevision: overviewSnapshot.document.revision,
    expectedChecksum: overviewSnapshot.checksum,
    operations: [{ kind: "updateEntity", entityId: "c", label: "Fresh text" }],
  });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-node-id="node:c"]')?.getAttribute("data-label") ===
      "Fresh text",
  );
  assert.equal(await page.locator('[data-node-id="node:c"] .node-caption').count(), 0);
  await setZoom(0.5);
  assert.equal(
    await page.locator('[data-node-id="node:c"] .node-caption').textContent(),
    "Fresh text",
  );
  checked(
    "a complete semantic update while labels are retained restores fresh text when zoomed in",
  );

  await open("wide", 2);
  const allInside = async () =>
    page.evaluate(() => {
      const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
      if (!canvas) throw new Error("The diagram canvas is unavailable.");
      return [...document.querySelectorAll("#canvas-host .workspace-node[data-node-id]")].every(
        (node) => {
          const box = node.getBoundingClientRect(),
            x = (box.left + box.right) / 2,
            y = (box.top + box.bottom) / 2;
          return (
            box.width > 0 &&
            x >= canvas.left &&
            x <= canvas.right &&
            y >= canvas.top &&
            y <= canvas.bottom
          );
        },
      );
    });
  assert.ok((await matrix()).a < 0.1, "A 43k-wide diagram needs a zoom below the old 10% floor");
  assert.equal(await allInside(), true);
  await pan(160, 0);
  await page.locator("#zoom-fit").click();
  await until(allInside, "Manual Fit did not bring both wide-view nodes back into the canvas");
  await frames();
  checked("initial and manual Fit keep 43k-wide diagrams inside the canvas", {
    zoom: (await matrix()).a,
  });

  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(artifacts, "wide-fit.png") });
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ checks, errors, browserArgs, publicDirectory }, null, 2),
  );
  console.log("GEOMETRY_UI_SMOKE_OK");
} catch (error) {
  await page.evaluate(() => Reflect.get(window, "geometrySmoke")?.release()).catch(() => undefined);
  await page
    .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        error: error instanceof Error ? error.stack : String(error),
        checks,
        errors,
        wire,
        source: await source().catch(() => undefined),
        viewport: await matrix().catch(() => undefined),
      },
      null,
      2,
    ),
  );
  console.error("GEOMETRY_UI_SMOKE_FAILED", error, errors);
  throw error;
} finally {
  await browser.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
