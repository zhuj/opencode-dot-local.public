/**
 * Real-browser regression for stable edge hit areas and hover ownership.
 * Build first: CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-hover-ui.ts
 * Optional HOVER_UI_DIST and HOVER_UI_ARTIFACTS select compiled assets/output.
 * Uses a disposable synthetic model; it never opens user data.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import type { Operation, Profile } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const publicDirectory = process.env.HOVER_UI_DIST ?? path.join(repository, "dist/editor");
const artifacts = process.env.HOVER_UI_ARTIFACTS ?? path.join(repository, ".tmp/hover-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "hover-ui-smoke-"));
const app = await startServer({ dataDirectory: directory, publicDirectory, port: 0 });
const profile: Profile = {
  id: "hover-smoke",
  version: "1.0.0",
  label: "Hover smoke",
  description: "Synthetic hover regression fixture.",
  nodeTypes: [{ id: "box", label: "Box", shape: "rounded", color: "#305f7a", properties: {} }],
  edgeTypes: [
    {
      id: "flow",
      label: "Flow",
      sources: ["box"],
      targets: ["box"],
      allowParallel: true,
      color: "#305f7a",
      targetMarker: "open-arrow",
      properties: {},
    },
  ],
  constraints: [],
};
app.service.registry.register(profile);
const modelId = "hover-ui",
  viewId = "main",
  edgeId = "edge:ab";
const base = await app.service.createModel({
  id: modelId,
  name: "Hover UI smoke",
  profileId: profile.id,
});
const operations: Operation[] = [];
for (const [id, x, y] of [
  ["a", 80, 100],
  ["b", 800, 100],
  ["c", 800, 460],
] as const) {
  operations.push(
    { kind: "createEntity", entity: { id, type: "box", label: id.toUpperCase(), properties: {} } },
    {
      kind: "addNodeOccurrence",
      viewId,
      occurrence: { id, entityId: id, x, y, width: 150, height: 80 },
    },
  );
}
for (const [id, targetId] of [
  ["ab", "b"],
  ["ac", "c"],
] as const) {
  operations.push(
    {
      kind: "createRelationship",
      relationship: {
        id,
        type: "flow",
        sourceId: "a",
        targetId,
        label: id === "ab" ? "Stable edge caption" : "Other edge",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId,
      occurrence: {
        id,
        relationshipId: id,
        sourceOccurrenceId: "a",
        targetOccurrenceId: targetId,
        routing: "polyline",
        routeMode: "manual",
        routingPoints: [],
      },
    },
  );
}
operations.push({ kind: "updateViewLayout", viewId, settings: { caption: "label" } });
await app.service.apply(modelId, {
  expectedRevision: base.document.revision,
  expectedChecksum: base.checksum,
  operations,
});
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
page.setDefaultTimeout(15_000);
const errors: string[] = [],
  checks: { name: string; details?: unknown }[] = [];
let writes = 0;
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("request", (request) => {
  if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/changes")) writes++;
});
page.on("websocket", (socket) =>
  socket.on("framesent", (event) => {
    try {
      if (JSON.parse(String(event.payload)).params?.action?.isOperation) writes++;
    } catch {
      /* Ignore transport frames that are not JSON actions. */
    }
  }),
);
interface HoverSample {
  over: number;
  out: number;
  moves: number;
  classChanges: number;
  missingHoverFrames: number;
  frames: number;
}
interface HoverSmokeWindow {
  hoverSmoke: { begin(id: string): void; finish(): HoverSample };
}
await page.addInitScript(() => {
  let active: HoverSample | undefined, edge: Element | undefined;
  const owned = (target: EventTarget | null) =>
    target instanceof Element && target.closest("#canvas-host");
  document.addEventListener(
    "mouseover",
    (event) => {
      if (active && (owned(event.target) || owned(event.relatedTarget))) active.over++;
    },
    true,
  );
  document.addEventListener(
    "mouseout",
    (event) => {
      if (active && (owned(event.target) || owned(event.relatedTarget))) active.out++;
    },
    true,
  );
  document.addEventListener(
    "pointermove",
    (event) => {
      if (active && owned(event.target)) active.moves++;
    },
    true,
  );
  document.addEventListener("DOMContentLoaded", () =>
    new MutationObserver((records) => {
      if (active)
        active.classChanges += records.filter(
          (record) => record.target === edge && record.attributeName === "class",
        ).length;
    }).observe(document, { subtree: true, attributes: true }),
  );
  (window as unknown as HoverSmokeWindow).hoverSmoke = {
    begin(id) {
      edge =
        document.querySelector(`[data-edge-id="${CSS.escape(id)}"]`)?.closest(".sprotty-edge") ??
        undefined;
      if (!edge) throw new Error("The fixture edge is unavailable.");
      active = { over: 0, out: 0, moves: 0, classChanges: 0, missingHoverFrames: 0, frames: 0 };
      const sample = active;
      const frame = () => {
        if (active === sample) {
          sample.frames++;
          if (!edge?.classList.contains("mouseover")) sample.missingHoverFrames++;
          requestAnimationFrame(frame);
        }
      };
      requestAnimationFrame(frame);
    },
    finish() {
      if (!active) throw new Error("No hover sample is active.");
      const sample = active;
      active = undefined;
      return sample;
    },
  };
});
const edge = () => page.locator(`[data-edge-id="${edgeId}"]`);
const width = () =>
  edge()
    .locator(".link-hit")
    .evaluate((element) => getComputedStyle(element).strokeWidth);
const hovered = () =>
  edge().evaluate((element) => element.closest(".sprotty-edge")?.classList.contains("mouseover"));
const checked = (name: string, details?: unknown) => {
  checks.push({ name, details });
  console.log("PASS", name, details === undefined ? "" : JSON.stringify(details));
};
async function settleHover() {
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`[data-edge-id="${id}"]`)
        ?.closest(".sprotty-edge")
        ?.classList.contains("mouseover"),
    edgeId,
  );
  await delay(150);
}
async function steady(name: string) {
  await settleHover();
  assert.equal(await width(), "14px");
  await page.evaluate((id) => (window as unknown as HoverSmokeWindow).hoverSmoke.begin(id), edgeId);
  await delay(700);
  const sample = await page.evaluate(() =>
    (window as unknown as HoverSmokeWindow).hoverSmoke.finish(),
  );
  assert.equal(sample.over, 0, `${name}: a stationary pointer must not re-enter.`);
  assert.equal(sample.out, 0, `${name}: a stationary pointer must not leave.`);
  assert.equal(sample.moves, 0);
  assert.equal(sample.classChanges, 0);
  assert.equal(sample.missingHoverFrames, 0);
  assert(sample.frames > 0);
  checked(name, sample);
}
async function pathPoint(offset = 4, ratio = 0.23) {
  return edge()
    .locator(".link-hit")
    .evaluate(
      (element, { offset, ratio }) => {
        const path = element as SVGPathElement,
          at = path.getTotalLength() * ratio;
        const p = path.getPointAtLength(at),
          q = path.getPointAtLength(at + 0.5),
          m = path.getScreenCTM();
        if (!m) throw new Error("The route has no screen transform.");
        const a = new DOMPoint(p.x, p.y).matrixTransform(m),
          b = new DOMPoint(q.x, q.y).matrixTransform(m),
          length = Math.hypot(b.x - a.x, b.y - a.y);
        const point = {
          x: a.x - ((b.y - a.y) / length) * offset,
          y: a.y + ((b.x - a.x) / length) * offset,
        };
        if (
          document.elementFromPoint(point.x, point.y)?.closest("[data-edge-id]") !==
          path.closest("[data-edge-id]")
        )
          throw new Error("The probe misses the edge.");
        return point;
      },
      { offset, ratio },
    );
}
async function zoomTo(zoom: number) {
  await page.mouse.move(5, 5);
  await delay(80);
  const host = await page.locator("#canvas-host").boundingBox();
  assert(host);
  const current = await page
    .locator("#canvas-host .sprotty-graph > g")
    .evaluate((element) => (element as SVGGraphicsElement).getScreenCTM()?.a);
  assert(current);
  await page.mouse.move(host.x + host.width / 2, host.y + host.height / 2);
  await page.mouse.wheel(0, -Math.log(zoom / current) / 0.005);
  await delay(200);
  await page.mouse.move(5, 5);
  await delay(100);
}

try {
  await page.goto(`${app.url}/?model=${modelId}&view=${viewId}`);
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLSelectElement>("#presentation-mode")?.disabled === false &&
      document.getElementById("canvas-wrap")?.getAttribute("aria-busy") !== "true" &&
      document.querySelectorAll("#canvas-host [data-edge-id]").length === 2,
  );
  const before = await app.service.getModel(modelId);
  for (const zoom of [1, 0.5]) {
    await zoomTo(zoom);
    assert.equal(await width(), "14px");
    const point = await pathPoint();
    await page.mouse.move(point.x, point.y);
    await steady(`stationary unselected edge at ${zoom * 100}%`);
  }
  await zoomTo(1);
  let point = await pathPoint();
  await page.mouse.move(point.x, point.y);
  await settleHover();
  // Labels and marker shapes share their edge's logical owner; their native hit
  // policy is preserved. Traverse actual hit targets with trusted mouse input.
  const childPoints = await edge().evaluate((group) => {
    const points: { kind: string; x: number; y: number }[] = [];
    for (const [kind, selector] of [
      ["caption", "[data-edge-label]"],
      ["marker", "[data-marker-side=target]"],
    ] as const) {
      const element = group.querySelector(selector),
        bounds = element?.getBoundingClientRect();
      if (!bounds) throw new Error(`Missing ${kind}.`);
      let found: { kind: string; x: number; y: number } | undefined;
      for (let y = bounds.top; y <= bounds.bottom && !found; y += 1)
        for (let x = bounds.left; x <= bounds.right; x += 1) {
          const hit = document.elementFromPoint(x, y);
          if (
            hit?.closest("[data-edge-id]") === group &&
            (kind !== "caption" || hit.closest("[data-edge-label]"))
          ) {
            found = { kind, x, y };
            break;
          }
        }
      if (!found) throw new Error(`No real ${kind} hit location.`);
      points.push(found);
    }
    return points;
  });
  for (const child of childPoints) {
    // The information popover may overlap a later probe point after its hover
    // delay. Dismiss it with the normal UI shortcut before testing edge parts.
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#usage-popover").isVisible(), false);
    await page.evaluate(
      (id) => (window as unknown as HoverSmokeWindow).hoverSmoke.begin(id),
      edgeId,
    );
    await page.mouse.move(child.x, child.y);
    await delay(120);
    const transition = await page.evaluate(() =>
      (window as unknown as HoverSmokeWindow).hoverSmoke.finish(),
    );
    assert.equal(
      transition.missingHoverFrames,
      0,
      `${child.kind}: changing an edge child must not flicker.`,
    );
    assert(
      transition.over <= 2 && transition.out <= 2,
      `${child.kind}: child transitions must settle.`,
    );
    checked(`same-edge ${child.kind} transition preserves hover frames`, transition);
    await steady(`stable hover over ${child.kind}`);
  }
  point = await pathPoint();
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction(() =>
    document.querySelector('[data-edge-id="edge:ab"]')?.classList.contains("link-selected"),
  );
  assert.equal(await width(), "14px");
  assert.equal(await edge().locator("[data-endpoint]").count(), 2);
  await steady("selected hover survives full selection render with endpoint handles");
  await page.mouse.move(5, 5);
  await delay(250);
  assert.equal(await hovered(), false);
  assert.equal(await width(), "14px");
  checked("real leave clears hover while selected hit area stays stable");
  const host = await page.locator("#canvas-host").boundingBox();
  assert(host);
  // Selected controls remain attached while the viewport is away, and return
  // with exactly the same route after panning back.
  const originalPath = await edge().locator(".link-hit").getAttribute("d");
  const pan = async (dx: number) => {
    const x = host.x + host.width / 2,
      y = host.y + host.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(x + dx, y, { steps: 10 });
    await page.mouse.up({ button: "right" });
    await delay(150);
  };
  await pan(-1400);
  assert.equal(await edge().locator("[data-endpoint]").count(), 2);
  assert.equal(await page.locator('[data-edge-id="edge:ac"]').count(), 0);
  await pan(1400);
  await page.mouse.move(5, 5);
  await delay(150);
  assert.equal(await edge().locator(".link-hit").getAttribute("d"), originalPath);
  assert.equal(await page.locator('[data-edge-id="edge:ac"]').count(), 1);
  assert.equal(await width(), "14px");
  point = await pathPoint();
  await page.mouse.move(point.x, point.y);
  await steady("hover remains stable after viewport culling/re-entry");
  const after = await app.service.getModel(modelId);
  assert.equal(after.checksum, before.checksum);
  assert.equal(writes, 0);
  assert.deepEqual(errors, []);
  checked("navigation and hover leave source unchanged and produce no errors or writes");
} finally {
  await page.screenshot({ path: path.join(artifacts, "hover-ui.png") }).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ checks, writes, errors }, null, 2),
  );
  await browser.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
