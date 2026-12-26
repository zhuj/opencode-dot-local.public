/** Build the editor, then run with CHROMIUM_PATH=/path/to/chromium. Uses a disposable model. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import type {
  Bounds,
  DiagramView,
  EdgeOccurrence,
  ModelDocument,
  NodeOccurrence,
  NodeShape,
  Operation,
  Point,
  Profile,
} from "#diagram/contracts.js";
import { projectView } from "#diagram/projections.js";
import { startServer } from "#diagram/server/api.js";
import { renderViewSvg } from "#diagram/svg-preview.js";

const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const repository = path.resolve(import.meta.dir, "..");
const artifacts =
  process.env.EDGE_CENTER_ARTIFACTS ?? path.join(repository, ".tmp/edge-center-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "edge-center-smoke-"));
const profile: Profile = {
  id: "edge-centers",
  version: "1.0.0",
  label: "Edge center fixture",
  description: "Synthetic center-anchor checks",
  constraints: [],
  nodeTypes: ["rect", "ellipse", "diamond"].map((shape) => ({
    id: shape,
    label: shape,
    shape: shape as NodeShape,
    color: "#456789",
  })),
  edgeTypes: [
    {
      id: "flow",
      label: "Flow",
      sources: ["rect", "ellipse", "diamond"],
      targets: ["rect", "ellipse", "diamond"],
      allowParallel: true,
    },
  ],
};
const app = await startServer({
  dataDirectory: directory,
  publicDirectory: process.env.EDGE_CENTER_DIST ?? path.join(repository, "dist/editor"),
  port: 0,
  geometryFlushDelayMs: 50,
});
app.service.registry.register(profile);
const modelId = "edge-center-anchors",
  viewId = "main";
const initial = await app.service.createModel({
  id: modelId,
  name: "Center anchors",
  profileId: profile.id,
});
const operations: Operation[] = [];
for (const [kind, y, width, height] of [
  ["rect", 80, 160, 90],
  ["ellipse", 350, 200, 80],
  ["diamond", 600, 160, 100],
] as const) {
  for (const [suffix, x] of [
    ["a", 80],
    ["b", 620],
  ] as const) {
    const id = `${kind}-${suffix}`;
    operations.push(
      { kind: "createEntity", entity: { id, type: kind, label: id, properties: {} } },
      { kind: "addNodeOccurrence", viewId, occurrence: { id, entityId: id, x, y, width, height } },
    );
  }
  operations.push(
    {
      kind: "createRelationship",
      relationship: {
        id: kind,
        type: "flow",
        sourceId: `${kind}-a`,
        targetId: `${kind}-b`,
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId,
      occurrence: {
        id: kind,
        relationshipId: kind,
        sourceOccurrenceId: `${kind}-a`,
        targetOccurrenceId: `${kind}-b`,
        routing: "polyline",
        routeMode: "manual",
        routingPoints: [{ x: 390, y: y + height + 70 }],
      },
    },
  );
}
operations.push(
  { kind: "createView", viewId: "orthogonal", name: "Orthogonal anchors" },
  {
    kind: "addNodeOccurrence",
    viewId: "orthogonal",
    occurrence: { id: "auto-a", entityId: "rect-a", x: 80, y: 80, width: 160, height: 90 },
  },
  {
    kind: "addNodeOccurrence",
    viewId: "orthogonal",
    occurrence: { id: "auto-b", entityId: "rect-b", x: 620, y: 320, width: 160, height: 90 },
  },
  {
    kind: "addEdgeOccurrence",
    viewId: "orthogonal",
    occurrence: {
      id: "auto",
      relationshipId: "rect",
      sourceOccurrenceId: "auto-a",
      targetOccurrenceId: "auto-b",
      routing: "orthogonal-rounded",
      routeMode: "auto",
      routingPoints: [
        { x: 390, y: 100 },
        { x: 390, y: 340 },
      ],
    },
  },
);
await app.service.apply(modelId, {
  expectedRevision: initial.document.revision,
  expectedChecksum: initial.checksum,
  operations,
});
const errors: string[] = [],
  checks: string[] = [];
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1700, height: 1200 } });
page.setDefaultTimeout(15_000);
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
const check = (name: string) => {
  checks.push(name);
  console.log("PASS", name);
};
const source = async (): Promise<ModelDocument> =>
  JSON.parse(await readFile(path.join(directory, `${modelId}.json`), "utf8"));
function required<T>(value: T | undefined, description: string): T {
  assert(value !== undefined, description);
  return value;
}
function fixtureView(document: ModelDocument, id = viewId): DiagramView {
  return required(document.views[id], `Missing fixture view ${id}`);
}
function fixtureNode(document: ModelDocument, id: string, targetView = viewId): NodeOccurrence {
  return required(fixtureView(document, targetView).nodes[id], `Missing fixture node ${id}`);
}
function fixtureEdge(document: ModelDocument, id: string, targetView = viewId): EdgeOccurrence {
  return required(fixtureView(document, targetView).edges[id], `Missing fixture edge ${id}`);
}
const near = (actual: number, expected: number, label: string, tolerance = 0.015) =>
  assert(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} differs from ${expected}`);
async function until(predicate: () => Promise<boolean>, description: string): Promise<void> {
  const deadline = performance.now() + 10_000;
  do {
    if (await predicate()) return;
    await delay(25);
  } while (performance.now() < deadline);
  throw new Error(description);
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
    const value = (element as SVGGraphicsElement).getScreenCTM();
    if (!value) throw new Error("No canvas transform");
    return { a: value.a, b: value.b, c: value.c, d: value.d, e: value.e, f: value.f };
  });
}
async function screen(point: Point): Promise<Point> {
  const m = await matrix();
  return { x: point.x * m.a + point.y * m.c + m.e, y: point.x * m.b + point.y * m.d + m.f };
}
function points(raw: string | null): Point[] {
  assert(raw, "A rendered route must exist");
  assert(!/[CQAZ]/i.test(raw), "This fixture uses only polyline segments");
  return [...raw.matchAll(/[ML]\s*([-\d.e+]+),\s*([-\d.e+]+)/gi)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
  }));
}
const edge = (id: string) => page.locator(`#canvas-host [data-edge-id="edge:${id}"]`);
const route = async (id: string) =>
  points(await edge(id).locator("path.link-route").getAttribute("d"));
const ghostRoute = async () =>
  points(await page.locator(".gesture-layer .gesture-connector").getAttribute("d"));
function sameRoute(actual: Point[], expected: Point[], description: string): void {
  assert.equal(actual.length, expected.length, `${description}: point count`);
  actual.forEach((point, index) => {
    const target = required(expected[index], `${description}: missing point ${index}`);
    near(point.x, target.x, `${description} x[${index}]`);
    near(point.y, target.y, `${description} y[${index}]`);
  });
}
function centerRay(bounds: Bounds, anchor: Point, toward: Point, shape: NodeShape): void {
  const cx = bounds.x + bounds.width / 2,
    cy = bounds.y + bounds.height / 2;
  const ax = anchor.x - cx,
    ay = anchor.y - cy,
    tx = toward.x - cx,
    ty = toward.y - cy;
  near(
    (ax * ty - ay * tx) / Math.max(1, Math.hypot(tx, ty)),
    0,
    "endpoint aims at current center",
    0.6,
  );
  const x = ax / (bounds.width / 2),
    y = ay / (bounds.height / 2);
  near(
    shape === "ellipse"
      ? x * x + y * y
      : shape === "diamond"
        ? Math.abs(x) + Math.abs(y)
        : Math.max(Math.abs(x), Math.abs(y)),
    1,
    "visible endpoint lies on body outline",
    0.035,
  );
}
function assertRoute(document: ModelDocument, kind: string, actual: Point[]): void {
  const shape = kind as NodeShape;
  const first = actual[0],
    next = actual[1],
    last = actual.at(-1),
    previous = actual.at(-2);
  assert(first && next && last && previous, "The route has both endpoints");
  centerRay(fixtureNode(document, `${kind}-a`), first, next, shape);
  centerRay(fixtureNode(document, `${kind}-b`), last, previous, shape);
}
async function body(id: string): Promise<Point> {
  const node = fixtureNode(await source(), id);
  return screen({ x: node.x + node.width * 0.28, y: node.y + node.height * 0.65 });
}
async function clickNode(id: string): Promise<void> {
  const at = await body(id);
  await page.mouse.click(at.x, at.y);
  await frames();
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`#canvas-host [data-node-id="node:${id}"]`)
        ?.classList.contains("selected"),
    id,
  );
}
async function load(activeView = viewId, count = 6): Promise<void> {
  const expected = await source();
  const edgeCount = Object.keys(fixtureView(expected, activeView).edges).length;
  await page.goto(`${app.url}/?model=${modelId}&view=${activeView}`);
  await page.waitForFunction(
    ({ count, edgeCount, revision }) =>
      document.querySelectorAll("#canvas-host .workspace-node[data-node-id]").length === count &&
      document.querySelectorAll("#canvas-host [data-edge-id] path.link-route").length ===
        edgeCount &&
      document.getElementById("revision")?.textContent === `Revision ${revision}` &&
      document.querySelector<HTMLSelectElement>("#presentation-mode")?.disabled === false &&
      document.getElementById("canvas-wrap")?.getAttribute("aria-busy") !== "true",
    { count, edgeCount, revision: expected.revision },
  );
  await frames();
  assert.equal(await page.locator("#snap-to-grid").getAttribute("aria-pressed"), "false");
}

try {
  await load();
  for (const kind of ["rect", "ellipse", "diamond"])
    assertRoute(await source(), kind, await route(kind));
  check("rectangles, wide ellipses and diamonds clip center-directed manual paths");

  for (const kind of ["rect", "ellipse", "diamond"]) {
    const id = `${kind}-a`,
      before = await source(),
      start = await body(id),
      m = await matrix();
    const bends = structuredClone(fixtureEdge(before, kind).routingPoints);
    await clickNode(id);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 43 * m.a, start.y + 29 * m.d, { steps: 4 });
    await frames();
    const ghost = await ghostRoute();
    const offset = await page.locator(".gesture-layer > g > g").evaluate((element) => {
      const values = element
        .getAttribute("transform")
        ?.match(/[-\d.]+/g)
        ?.map(Number);
      if (values?.length !== 2) throw new Error("No node-drag offset");
      const [x, y] = values;
      if (x === undefined || y === undefined) throw new Error("Missing node-drag coordinates");
      return { x, y };
    });
    const preview = structuredClone(before);
    fixtureNode(preview, id).x += offset.x;
    fixtureNode(preview, id).y += offset.y;
    assertRoute(preview, kind, ghost);
    assert.deepEqual(
      fixtureView(await source()),
      fixtureView(before),
      "a transient drag must not save node or route geometry",
    );
    await page.mouse.up();
    await until(
      async () => fixtureNode(await source(), id).x === fixtureNode(preview, id).x,
      "Node move did not persist",
    );
    await frames();
    sameRoute(await route(kind), ghost, "drag preview and settled route agree");
    assert.deepEqual(
      fixtureEdge(await source(), kind).routingPoints,
      bends,
      "moving one endpoint retains authored bends",
    );
  }
  check(
    "node drags recompute center anchors without saving transient geometry or jumping on release",
  );

  await clickNode("ellipse-a");
  const beforeNudge = await source();
  await page.keyboard.press("ArrowDown");
  await until(
    async () =>
      fixtureNode(await source(), "ellipse-a").y === fixtureNode(beforeNudge, "ellipse-a").y + 1,
    "Keyboard nudge did not persist",
  );
  await frames();
  assertRoute(await source(), "ellipse", await route("ellipse"));
  assert.deepEqual(
    fixtureEdge(await source(), "ellipse").routingPoints,
    fixtureEdge(beforeNudge, "ellipse").routingPoints,
  );
  check("keyboard geometry updates recompute current ellipse anchors without moving bends");

  await clickNode("diamond-a");
  await page.locator(".node-geometry > summary").click();
  const beforeInspector = await source(),
    expectedX = fixtureNode(beforeInspector, "diamond-a").x - 35;
  await page.locator("#node-x").fill(String(expectedX));
  await page.locator('#inspector-autosave-status[data-state="saved"]').waitFor();
  await until(
    async () => fixtureNode(await source(), "diamond-a").x === expectedX,
    "Inspector geometry did not persist",
  );
  await frames();
  assertRoute(await source(), "diamond", await route("diamond"));
  check("inspector position changes use current center geometry");

  const hit = await edge("ellipse")
    .locator("path.link-hit")
    .evaluate((element) => {
      const path = element as SVGPathElement,
        p = path.getPointAtLength(path.getTotalLength() * 0.3),
        m = path.getScreenCTM();
      if (!m) throw new Error("No edge matrix");
      const result = new DOMPoint(p.x, p.y).matrixTransform(m);
      return { x: result.x, y: result.y };
    });
  await page.mouse.click(hit.x, hit.y);
  await frames();
  const bend = await edge("ellipse").locator('[data-bend-index="0"]').boundingBox();
  assert(bend);
  const beforeBend = await source(),
    bendMatrix = await matrix();
  await page.mouse.move(bend.x + bend.width / 2, bend.y + bend.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    bend.x + bend.width / 2 + 45 * bendMatrix.a,
    bend.y + bend.height / 2 - 50 * bendMatrix.d,
    { steps: 4 },
  );
  await frames();
  const bendGhost = await ghostRoute();
  assertRoute(beforeBend, "ellipse", bendGhost);
  assert.deepEqual(
    fixtureEdge(await source(), "ellipse").routingPoints,
    fixtureEdge(beforeBend, "ellipse").routingPoints,
    "bend preview is not persisted early",
  );
  await page.mouse.up();
  await until(
    async () =>
      JSON.stringify(fixtureEdge(await source(), "ellipse").routingPoints) !==
      JSON.stringify(fixtureEdge(beforeBend, "ellipse").routingPoints),
    "Bend move did not persist",
  );
  await frames();
  sameRoute(await route("ellipse"), bendGhost, "bend preview and saved geometry agree");
  assert.equal(
    fixtureEdge(await source(), "ellipse").routingPoints?.length,
    1,
    "only the authored bend is persisted",
  );
  check("manual bend movement re-aims both endpoints and persists only authored bends");

  const beforeReload = Object.fromEntries(
    await Promise.all(
      ["rect", "ellipse", "diamond"].map(async (kind) => [kind, await route(kind)] as const),
    ),
  );
  const exported = renderViewSvg(
    await app.service.getModel(modelId),
    profile,
    projectView(await source(), profile, viewId),
  );
  for (const kind of ["rect", "ellipse", "diamond"]) {
    const path = await edge(kind).locator("path.link-route").getAttribute("d");
    assert(
      path && exported.svg.includes(`d="${path}"`),
      `${kind} export geometry agrees with the live path`,
    );
  }
  await load();
  for (const kind of ["rect", "ellipse", "diamond"])
    sameRoute(
      await route(kind),
      required(beforeReload[kind], `Missing saved route ${kind}`),
      `${kind} survives reload without drift`,
    );
  check("saved, reloaded and exported paths share the same clipped endpoints");
  await page.screenshot({ path: path.join(artifacts, "center-anchors.png"), fullPage: true });

  await load("orthogonal", 2);
  const beforeAutomatic = await source(),
    automaticNode = fixtureNode(beforeAutomatic, "auto-a", "orthogonal");
  const automaticStart = await screen({ x: automaticNode.x + 35, y: automaticNode.y + 60 }),
    automaticMatrix = await matrix();
  await page.mouse.move(automaticStart.x, automaticStart.y);
  await page.mouse.down();
  await page.mouse.move(
    automaticStart.x + 40 * automaticMatrix.a,
    automaticStart.y + 30 * automaticMatrix.d,
    { steps: 4 },
  );
  await frames();
  const automaticGhost = await page.locator(".gesture-layer .gesture-connector").getAttribute("d");
  assert(automaticGhost);
  assert.deepEqual(
    fixtureView(await source(), "orthogonal"),
    fixtureView(beforeAutomatic, "orthogonal"),
    "automatic drag remains transient",
  );
  await page.mouse.up();
  await until(
    async () => fixtureNode(await source(), "auto-a", "orthogonal").x !== automaticNode.x,
    "Automatic route node move did not persist",
  );
  await frames();
  assert.equal(
    await edge("auto").locator("path.link-route").getAttribute("d"),
    automaticGhost,
    "automatic node drag has no jump when center repairs persist",
  );
  assert.equal(
    fixtureEdge(await source(), "auto", "orthogonal").routeMode,
    "auto",
    "node motion keeps automatic ownership",
  );
  check("automatic route center repairs match the pointer preview and keep automatic ownership");

  const automaticHit = await edge("auto")
    .locator("path.link-hit")
    .evaluate((element) => {
      const path = element as SVGPathElement,
        p = path.getPointAtLength(path.getTotalLength() * 0.4),
        m = path.getScreenCTM();
      if (!m) throw new Error("No edge matrix");
      const result = new DOMPoint(p.x, p.y).matrixTransform(m);
      return { x: result.x, y: result.y };
    });
  await page.mouse.click(automaticHit.x, automaticHit.y);
  await frames();
  const automaticBend = await edge("auto").locator('[data-bend-index="0"]').boundingBox();
  assert(automaticBend);
  const beforeAutomaticBend = await source(),
    automaticBendMatrix = await matrix();
  await page.mouse.move(
    automaticBend.x + automaticBend.width / 2,
    automaticBend.y + automaticBend.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    automaticBend.x + automaticBend.width / 2 + 45 * automaticBendMatrix.a,
    automaticBend.y + automaticBend.height / 2 - 35 * automaticBendMatrix.d,
    { steps: 4 },
  );
  await frames();
  const manualGhost = await page.locator(".gesture-layer .gesture-connector").getAttribute("d");
  assert(manualGhost);
  assert.deepEqual(
    fixtureEdge(await source(), "auto", "orthogonal"),
    fixtureEdge(beforeAutomaticBend, "auto", "orthogonal"),
    "manual bend preview does not commit automatic state early",
  );
  await page.mouse.up();
  await until(
    async () => fixtureEdge(await source(), "auto", "orthogonal").routeMode === "manual",
    "Manual bend edit did not persist",
  );
  await frames();
  assert.equal(
    await edge("auto").locator("path.link-route").getAttribute("d"),
    manualGhost,
    "automatic-to-manual bend commit keeps the exact preview path",
  );
  const manual = await source(),
    manualSource = fixtureNode(manual, "auto-a", "orthogonal"),
    manualTarget = fixtureNode(manual, "auto-b", "orthogonal"),
    controlRoute: Point[] = [
      { x: manualSource.x + 80, y: manualSource.y + 45 },
      ...(fixtureEdge(manual, "auto", "orthogonal").routingPoints ?? []),
      { x: manualTarget.x + 80, y: manualTarget.y + 45 },
    ];
  assert(
    controlRoute.every((point, index) => {
      if (!index) return true;
      const previous = required(
        controlRoute[index - 1],
        "The orthogonal control route is continuous",
      );
      return Math.abs(point.x - previous.x) < 0.01 || Math.abs(point.y - previous.y) < 0.01;
    }),
    "manual orthogonal controls remain axis aligned from node center to node center",
  );
  check("editing an automatic bend keeps orthogonal controls and has no automatic-to-manual jump");
  await page.screenshot({
    path: path.join(artifacts, "orthogonal-center-anchors.png"),
    fullPage: true,
  });
  assert.deepEqual(errors, [], "browser errors");
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log("PASS edge-center anchors", JSON.stringify({ checks: checks.length, artifacts }));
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
