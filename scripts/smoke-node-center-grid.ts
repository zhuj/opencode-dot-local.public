/** Build the editor first; run with CHROMIUM_PATH=/path/to/chromium. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import type {
  Bounds,
  ModelDocument,
  NodeOccurrence,
  Operation,
  Point,
  Profile,
} from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const repository = path.resolve(import.meta.dir, "..");
const artifacts = process.env.NODE_GRID_ARTIFACTS ?? path.join(repository, ".tmp/node-center-grid");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "node-center-grid-"));
const profile: Profile = {
  id: "node-center-grid",
  version: "1.0.0",
  label: "Grid fixture",
  description: "Center snapping checks",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Grid box", shape: "rect", color: "#456789" }],
  edgeTypes: [
    { id: "flow", label: "Flow", sources: ["box"], targets: ["box"], allowParallel: true },
  ],
};
const app = await startServer({
  dataDirectory: directory,
  publicDirectory: process.env.NODE_GRID_DIST ?? path.join(repository, "dist/editor"),
  port: 0,
  geometryFlushDelayMs: 50,
});
app.service.registry.register(profile);
const modelId = "node-center-grid",
  viewId = "main";
const initial = await app.service.createModel({
  id: modelId,
  name: "Node centers on grid",
  profileId: profile.id,
});
const operations: Operation[] = [
  { kind: "createEntity", entity: { id: "a", type: "box", label: "Grid A", properties: {} } },
  { kind: "createEntity", entity: { id: "b", type: "box", label: "Grid B", properties: {} } },
  {
    kind: "addNodeOccurrence",
    viewId,
    occurrence: { id: "a", entityId: "a", x: 61, y: 73, width: 172, height: 62 },
  },
  {
    kind: "addNodeOccurrence",
    viewId,
    occurrence: { id: "b", entityId: "b", x: 434, y: 269, width: 172, height: 62 },
  },
  {
    kind: "createRelationship",
    relationship: { id: "ab", type: "flow", sourceId: "a", targetId: "b", properties: {} },
  },
  {
    kind: "addEdgeOccurrence",
    viewId,
    occurrence: {
      id: "ab",
      relationshipId: "ab",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "b",
      routing: "orthogonal-rounded",
      routeMode: "auto",
      routingPoints: [
        { x: 300, y: 104 },
        { x: 300, y: 300 },
      ],
    },
  },
];
await app.service.apply(modelId, {
  expectedRevision: initial.document.revision,
  expectedChecksum: initial.checksum,
  operations,
});
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1700, height: 1100 } });
page.setDefaultTimeout(15_000);
// This fixture has no agent host. Use its explicit disabled bootstrap state.
await page.route(`${app.url}/api/agent/config`, (route) =>
  route.fulfill({ json: { enabled: false } }),
);
const errors: string[] = [],
  checks: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
const source = async (): Promise<ModelDocument> =>
  JSON.parse(await readFile(path.join(directory, `${modelId}.json`), "utf8"));
function required<T>(value: T | undefined, name: string): T {
  assert(value !== undefined, name);
  return value;
}
const view = (document: ModelDocument) => required(document.views[viewId], "Fixture view");
const node = (document: ModelDocument, id: string) =>
  required(view(document).nodes[id], `Fixture node ${id}`);
const center = (bounds: Bounds): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});
const near = (actual: number, expected: number, label: string) =>
  assert(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} differs from ${expected}`);
const centered = (bounds: Bounds) => {
  const point = center(bounds);
  near(point.x / 20, Math.round(point.x / 20), "center x on grid");
  near(point.y / 20, Math.round(point.y / 20), "center y on grid");
};
const check = (name: string) => {
  checks.push(name);
  console.log("PASS", name);
};
async function until(predicate: () => Promise<boolean>, message: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  do {
    if (await predicate()) return;
    await delay(25);
  } while (Date.now() < deadline);
  throw new Error(message);
}
async function frames(): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
async function matrix() {
  return page.locator("#canvas-host .sprotty-graph > g").evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).getScreenCTM();
    if (!matrix) throw new Error("Canvas transform missing");
    return { a: matrix.a, d: matrix.d, e: matrix.e, f: matrix.f };
  });
}
async function screen(point: Point): Promise<Point> {
  const m = await matrix();
  return { x: point.x * m.a + m.e, y: point.y * m.d + m.f };
}
async function body(id: string): Promise<Point> {
  const bounds = node(await source(), id);
  return screen({ x: bounds.x + bounds.width * 0.22, y: bounds.y + bounds.height * 0.65 });
}
async function select(id: string, additive = false): Promise<void> {
  const point = await body(id);
  if (additive) await page.keyboard.down("Shift");
  await page.mouse.click(point.x, point.y);
  if (additive) await page.keyboard.up("Shift");
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`#canvas-host [data-node-id="node:${id}"]`)
        ?.classList.contains("selected"),
    id,
  );
  await frames();
}
async function changed(before: ModelDocument): Promise<ModelDocument> {
  await until(async () => (await source()).revision > before.revision, "The edit did not persist");
  await frames();
  return source();
}
function translatedPair(
  before: ModelDocument,
  after: ModelDocument,
  additions: NodeOccurrence[],
): void {
  assert.equal(additions.length, 2);
  const byLabel = (label: string) =>
    required(
      additions.find((value) => after.entities[value.entityId]?.label === label),
      `Pasted ${label}`,
    );
  const a = byLabel("Grid A"),
    b = byLabel("Grid B"),
    originalA = node(before, "a"),
    originalB = node(before, "b");
  centered(a);
  centered(b);
  near(b.x - a.x, originalB.x - originalA.x, "relative x preserved");
  near(b.y - a.y, originalB.y - originalA.y, "relative y preserved");
  assert.equal(a.width, originalA.width);
  assert.equal(a.height, originalA.height);
  const offset = { x: a.x - originalA.x, y: a.y - originalA.y };
  const copied = required(
    Object.values(view(after).edges).find(
      (edge) => edge.sourceOccurrenceId === a.id && edge.targetOccurrenceId === b.id,
    ),
    "Copied internal edge",
  );
  assert.deepEqual(
    copied.routingPoints,
    view(before).edges.ab?.routingPoints?.map((point) => ({
      x: point.x + offset.x,
      y: point.y + offset.y,
    })),
    "internal route keeps the same rigid translation",
  );
}

try {
  await page.goto(`${app.url}/?model=${modelId}&view=${viewId}`);
  await page.waitForFunction(
    () =>
      document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === 2 &&
      document.querySelector<HTMLSelectElement>("#presentation-mode")?.disabled === false &&
      document.getElementById("canvas-wrap")?.getAttribute("aria-busy") !== "true",
  );
  await frames();
  await page.locator("#view-menu > summary").click();
  await page.locator("#view-display-settings > summary").click();
  await page.locator("#snap-to-grid").click();
  await page.locator("#show-grid").click();
  await page.locator("#view-menu > summary").click();
  assert.equal(await page.locator("#snap-to-grid").getAttribute("aria-pressed"), "true");

  await select("a");
  const beforeDrag = await source(),
    start = await body("a"),
    m = await matrix();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 37 * m.a, start.y + 29 * m.d, { steps: 5 });
  await frames();
  const offset = await page
    .locator('.gesture-layer [data-node-id="node:a"]')
    .evaluate((element) => {
      const values = element.parentElement
        ?.getAttribute("transform")
        ?.match(/[-\d.]+/g)
        ?.map(Number);
      if (values?.length !== 2 || values[0] === undefined || values[1] === undefined)
        throw new Error("Missing drag preview translation");
      return { x: values[0], y: values[1] };
    });
  const preview = {
    ...node(beforeDrag, "a"),
    x: node(beforeDrag, "a").x + offset.x,
    y: node(beforeDrag, "a").y + offset.y,
  };
  centered(preview);
  assert.deepEqual(
    view(await source()),
    view(beforeDrag),
    "drag preview does not mutate saved data",
  );
  await page.mouse.up();
  const afterDrag = await changed(beforeDrag);
  assert.deepEqual(
    node(afterDrag, "a"),
    preview,
    "persisted node equals its center-snapped preview",
  );
  const edge = required(view(afterDrag).edges.ab, "Fixture route"),
    controls = [
      center(node(afterDrag, "a")),
      ...(edge.routingPoints ?? []),
      center(node(afterDrag, "b")),
    ];
  assert(
    controls.every(
      (point, index) =>
        !index || point.x === controls[index - 1]?.x || point.y === controls[index - 1]?.y,
    ),
    "orthogonal controls remain connected to current node centers",
  );
  await page.locator("#undo-edit").click();
  await until(
    async () => JSON.stringify(view(await source())) === JSON.stringify(view(beforeDrag)),
    "Undo did not restore exact pre-drag geometry",
  );
  await page.locator("#redo-edit").click();
  await until(
    async () => JSON.stringify(view(await source())) === JSON.stringify(view(afterDrag)),
    "Redo did not restore center-snapped geometry",
  );
  await frames();
  check(
    "drag preview, save, undo and redo preserve exact center-snapped geometry and connected orthogonal controls",
  );

  await select("a");
  const beforeNudge = await source();
  await page.keyboard.press("ArrowRight");
  const nudged = await changed(beforeNudge);
  near(node(nudged, "a").x, node(beforeNudge, "a").x + 20, "arrow step");
  assert.equal(
    node(nudged, "a").y,
    node(beforeNudge, "a").y,
    "horizontal arrow preserves vertical position",
  );
  centered(node(nudged, "a"));
  check("arrow nudges advance the node center by a grid step without moving the untouched axis");

  await select("a");
  const beforeResize = await source(),
    resize = await page
      .locator('#canvas-host [data-node-id="node:a"] [data-kind="right"]')
      .boundingBox(),
    resizeMatrix = await matrix();
  assert(resize);
  await page.mouse.move(resize.x + resize.width / 2, resize.y + resize.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    resize.x + resize.width / 2 + 45 * resizeMatrix.a,
    resize.y + resize.height / 2,
    { steps: 5 },
  );
  await frames();
  const resizedPreview = await page.locator(".gesture-resize-preview").evaluate((element) => ({
    x: Number(element.getAttribute("x")),
    y: Number(element.getAttribute("y")),
    width: Number(element.getAttribute("width")),
    height: Number(element.getAttribute("height")),
  }));
  centered(resizedPreview);
  assert.equal(resizedPreview.x, node(beforeResize, "a").x, "opposite edge stays fixed");
  await page.mouse.up();
  const resized = node(await changed(beforeResize), "a");
  assert.deepEqual(
    { x: resized.x, y: resized.y, width: resized.width, height: resized.height },
    resizedPreview,
  );
  check("side resize keeps the opposite edge fixed and persists the previewed snapped center");

  const beforeCreate = await source();
  await page.locator('.palette-tool[data-kind="node"][data-type-id="box"]').click();
  const blank = await screen({ x: 82, y: 410 });
  await page.mouse.click(blank.x, blank.y);
  const created = await changed(beforeCreate),
    added = Object.values(view(created).nodes).filter((item) => !view(beforeCreate).nodes[item.id]);
  assert.equal(added.length, 1);
  centered(required(added[0], "Palette placement"));
  assert.equal(added[0]?.width, 172);
  assert.equal(added[0]?.height, 62);
  await page.keyboard.press("Escape");
  check("palette creation snaps the center of the actual 172 by 62 card");

  await select("a");
  await select("b", true);
  const beforePaste = await source();
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  const pasted = await changed(beforePaste);
  translatedPair(
    beforePaste,
    pasted,
    Object.values(view(pasted).nodes).filter((item) => !view(beforePaste).nodes[item.id]),
  );
  assert.deepEqual(
    pasted.entities,
    beforePaste.entities,
    "shared paste preserves model identities",
  );
  await page.locator("#undo-edit").click();
  await until(
    async () =>
      Object.keys(view(await source()).nodes).length ===
      Object.keys(view(beforePaste).nodes).length,
    "Paste undo did not remove the added occurrences",
  );
  await frames();
  check(
    "shared paste snaps node centers while preserving group spacing, identities and internal routes",
  );

  await select("a");
  await select("b", true);
  const beforeDuplicate = await source();
  await page.keyboard.press("Control+d");
  const duplicated = await changed(beforeDuplicate);
  translatedPair(
    beforeDuplicate,
    duplicated,
    Object.values(view(duplicated).nodes).filter((item) => !view(beforeDuplicate).nodes[item.id]),
  );
  assert.equal(
    Object.keys(duplicated.entities).length,
    Object.keys(beforeDuplicate.entities).length + 2,
  );
  check(
    "duplicate snaps node centers while preserving group spacing and internal routes with new identities",
  );

  await page.reload();
  await page.waitForFunction(
    (count) =>
      document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === count,
    Object.keys(view(duplicated).nodes).length,
  );
  await frames();
  assert.deepEqual(view(await source()), view(duplicated), "reloading keeps exact saved geometry");
  assert.deepEqual(errors, [], "browser errors");
  await page.screenshot({ path: path.join(artifacts, "node-center-grid.png"), fullPage: true });
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log("PASS node center grid", JSON.stringify({ checks: checks.length, artifacts }));
} catch (error) {
  await page
    .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ checks, errors, error: String(error) }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
