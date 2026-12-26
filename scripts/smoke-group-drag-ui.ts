/** Build the editor first. Exercises nested group drag paint order and guarded geometry saves. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { EdgeGeometry, Operation, Point } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";

const repository = path.resolve(import.meta.dir, "..");
const artifacts =
  process.env.GROUP_DRAG_UI_ARTIFACTS ?? path.join(repository, ".tmp/group-drag-ui");
const publicDirectory = process.env.GROUP_DRAG_UI_EDITOR ?? path.join(repository, "dist/editor");
const modelId = "group-drag-ui";
const movingNodes = ["outer", "inner", "prepare", "review", "dispatch", "overlapping-member"];
const overlappingCards = ["reference", "overlap-middle", "overlap-front"];
const stillNodes = [
  "outside-member",
  "external",
  "stationary-top",
  "stationary-bottom",
  ...overlappingCards,
];
const membership = ["outer-inner", "outer-dispatch", "inner-prepare", "inner-review"];
const movingEdges = ["inside-inner", "inside-outer", "outside"];
const stationaryEdge = "stationary";
const captions = ["Prepare for review", "Send for dispatch", "Publish externally"];

function required<T>(value: T | null | undefined): T {
  assert(value !== null && value !== undefined, "Expected fixture data");
  return value;
}

function near(actual: number, expected: number, message: string, tolerance = 0.02) {
  assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} ≠ ${expected}`);
}

function moved(point: Point, delta: Point): Point {
  return { x: point.x + delta.x, y: point.y + delta.y };
}

function assertPoint(actual: Point, expected: Point, message: string, tolerance?: number) {
  near(actual.x, expected.x, `${message} x`, tolerance);
  near(actual.y, expected.y, `${message} y`, tolerance);
}

function fixture(referenceType: string): Operation[] {
  const viewId = "detail";
  const referenceId = viewReferenceId(modelId, viewId);
  const operations: Operation[] = [
    { kind: "createView", viewId, name: "Reference detail" },
    {
      kind: "createEntity",
      entity: { id: "detail-process", type: "process", label: "Reference content", properties: {} },
    },
    {
      kind: "addNodeOccurrence",
      viewId,
      occurrence: {
        id: "detail-process",
        entityId: "detail-process",
        x: 0,
        y: 0,
        width: 140,
        height: 75,
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: referenceId,
        type: referenceType,
        label: "Reference detail",
        properties: { modelId, viewId },
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: {
        id: "reference",
        entityId: referenceId,
        x: 740,
        y: 174,
        width: 170,
        height: 140,
      },
      includeRelations: false,
    },
  ];
  for (const [id, label, type, x, y, width, height] of [
    ["outer", "Publishing", "grouping", 40, 40, 580, 470],
    ["inner", "Editorial", "grouping", 80, 95, 360, 245],
    ["prepare", "Prepare", "process", 110, 145, 110, 60],
    ["review", "Review", "process", 300, 235, 110, 60],
    ["dispatch", "Dispatch", "process", 480, 360, 110, 60],
    ["overlapping-member", "Overlapping member", "process", 590, 440, 110, 60],
    ["outside-member", "Outside member", "process", 660, 350, 110, 60],
    ["external", "Public channel", "process", 920, 390, 120, 60],
    ["stationary-top", "Reporter", "process", 650, -30, 100, 60],
    ["stationary-bottom", "Archive", "process", 650, 600, 100, 60],
    ["overlap-middle", "Middle overlap", "process", 875, 210, 120, 75],
    ["overlap-front", "Front overlap", "process", 960, 240, 100, 75],
  ] as const) {
    operations.push(
      { kind: "createEntity", entity: { id, label, type, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width, height },
        includeRelations: false,
      },
    );
  }
  function edge(
    id: string,
    sourceId: string,
    targetId: string,
    type: string,
    label?: string,
    geometry?: EdgeGeometry,
  ) {
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type, sourceId, targetId, ...(label ? { label } : {}), properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          ...geometry,
        },
      },
    );
  }
  edge("outer-inner", "outer", "inner", "composition");
  edge("outer-dispatch", "outer", "dispatch", "aggregation");
  edge("outer-overlapping-member", "outer", "overlapping-member", "composition");
  edge("outer-outside-member", "outer", "outside-member", "composition");
  edge("inner-prepare", "inner", "prepare", "composition");
  edge("inner-review", "inner", "review", "aggregation");
  edge("inside-inner", "prepare", "review", "flow", captions[0], {
    routing: "smooth",
    routeMode: "manual",
    routingPoints: [
      { x: 245, y: 170 },
      { x: 260, y: 245 },
    ],
    labelPlacement: { segment: 1, ratio: 0.43, offset: -18 },
  });
  edge("inside-outer", "review", "dispatch", "flow", captions[1], {
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [
      { x: 447, y: 274 },
      { x: 462, y: 361 },
    ],
    labelPlacement: { segment: 1, ratio: 0.57, offset: 13 },
  });
  edge("outside", "dispatch", "external", "flow", captions[2], {
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [
      { x: 798, y: 468 },
      { x: 867, y: 420 },
    ],
    labelPlacement: { segment: 1, ratio: 0.4, offset: 17 },
  });
  edge(stationaryEdge, "stationary-top", "stationary-bottom", "flow", "Archive reports", {
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [],
  });
  operations.push({
    kind: "updateViewLayout",
    viewId: "main",
    settings: { caption: "label" },
    nodeHints: { reference: { viewReferenceDisplay: "embed" } },
  });
  return operations;
}

async function screenBounds(locator: Locator) {
  return locator.evaluate((element) => {
    const shell = element.querySelector(".node-shell");
    if (!shell) throw new Error("Missing card or frame shell");
    const { x, y, width, height } = shell.getBoundingClientRect();
    return { x, y, width, height };
  });
}

async function routeVisual(locator: Locator) {
  return locator.evaluate((element) => {
    const route = element.matches("path")
      ? (element as SVGPathElement)
      : element.querySelector<SVGPathElement>("path.link-route");
    if (!route) throw new Error("Missing visible edge path");
    const d = route.getAttribute("d") ?? "";
    const coordinates = [...d.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)].map(([value]) =>
      Number(value),
    );
    const points = coordinates.flatMap((x, index) =>
      index % 2 === 0 ? [{ x, y: coordinates[index + 1] ?? Number.NaN }] : [],
    );
    const routeMatrix = route.getScreenCTM();
    if (!routeMatrix) throw new Error("Missing edge transform");
    const midpoint = route
      .getPointAtLength(route.getTotalLength() / 2)
      .matrixTransform(routeMatrix);
    const caption = element.querySelector<SVGTextElement>('[data-route-label="caption"]');
    const marker = element.querySelector<SVGGraphicsElement>('[data-marker-side="target"]');
    const markerTransform = marker?.transform.baseVal.getItem(0).matrix;
    const visible = (el: Element | null) =>
      !!el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const style = getComputedStyle(route);
    return {
      points,
      midpoint: { x: midpoint.x, y: midpoint.y },
      commands: d.replace(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi, ""),
      pathVisible: visible(route) && style.stroke !== "none",
      stroke: style.stroke,
      dash: style.strokeDasharray,
      caption: caption
        ? {
            x: Number(caption.getAttribute("x")),
            y: Number(caption.getAttribute("y")),
            text: caption.textContent,
            visible: visible(caption),
          }
        : null,
      marker:
        marker && markerTransform
          ? {
              x: markerTransform.e,
              y: markerTransform.f,
              kind: marker.getAttribute("data-marker"),
              visible: visible(marker),
            }
          : null,
    };
  });
}

function paintedInOrder(page: Page, back: string, front: string) {
  return page.evaluate(
    ({ back, front }) => {
      const below = document.querySelector(back);
      const above = document.querySelector(front);
      return (
        !!below &&
        !!above &&
        !!(below.compareDocumentPosition(above) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    },
    { back, front },
  );
}

async function assertPaintedInOrder(page: Page, back: string, front: string, message: string) {
  assert(await paintedInOrder(page, back, front), message);
}

function hitTestEmbeddedImage(card: Locator) {
  return card.locator("image").evaluate((image) => {
    const clipped = image.closest("g[clip-path]");
    if (!(image instanceof SVGImageElement) || !clipped || !image.href.baseVal) {
      throw new Error("Missing clipped embedded reference image");
    }
    const { x, y, width, height } = image.getBoundingClientRect();
    const style = image.getAttribute("style");
    // The preview intentionally ignores input. Enable this one image briefly
    // to check the browser's real clip-aware paint geometry via hit testing.
    image.style.setProperty("pointer-events", "visiblePainted", "important");
    try {
      return document.elementFromPoint(x + width / 2, y + height / 2) === image;
    } finally {
      if (style === null) image.removeAttribute("style");
      else image.setAttribute("style", style);
    }
  });
}

await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "group-drag-ui-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];

try {
  const server = await startServer({ dataDirectory: directory, port: 0, publicDirectory });
  app = server;
  const created = await server.service.createModel({
    id: modelId,
    name: "Group drag preview",
    profileId: "archimate4",
  });
  const before = await server.service.apply(modelId, {
    expectedRevision: created.document.revision,
    expectedChecksum: created.checksum,
    operations: fixture(
      required(
        server.service
          .getModelProfile(created.document)
          .nodeTypes.find((type) => type.special === "view"),
      ).id,
    ),
  });
  const read = () => server.service.getModel(modelId);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/tmp/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  const editor = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  page = editor;
  editor.setDefaultTimeout(10_000);
  editor.on("pageerror", (error) => errors.push(error.message));
  const graphNode = (id: string) => `[data-node-id="node:${id}"]`;
  const graphEdge = (id: string) => `[data-edge-id="edge:${id}"]`;
  const ghostNode = (id: string) => `.gesture-layer ${graphNode(id)}`;
  const ghostEdge = (id: string) => `.gesture-layer [data-gesture-edge-id="edge:${id}"]`;
  const node = (id: string) => editor.locator(graphNode(id)).first();
  const edge = (id: string) => editor.locator(`svg:not(.gesture-layer) ${graphEdge(id)}`).first();
  const idle = () =>
    editor.waitForFunction(
      () =>
        !document.querySelector(".diagram-mount[data-gesture]") &&
        !document.querySelector(".gesture-layer :is([data-gesture-edge-id], [data-node-id])") &&
        document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
    );
  const fit = async () => {
    await editor.locator("#zoom-fit").click();
    // Fit animates the viewport. Compare screen coordinates after its transform settles.
    await node("outer").evaluate(async (element) => {
      let previous = "";
      let unchanged = 0;
      for (let frame = 0; frame < 60 && unchanged < 6; frame++) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const current = (element as SVGGraphicsElement).getScreenCTM()?.toString();
        unchanged = current === previous ? unchanged + 1 : 0;
        previous = current ?? "";
      }
      if (unchanged < 6) throw new Error("Fit viewport did not settle");
    });
  };
  const screenshot = (name: string) =>
    editor.screenshot({ path: path.join(artifacts, `${name}.png`) });
  const assertMembershipImplicit = async () => {
    for (const id of membership) {
      assert.equal(
        await edge(id).isVisible(),
        false,
        `${id} should remain implicit in the diagram`,
      );
      assert.equal(
        await editor.locator(ghostEdge(id)).count(),
        0,
        `${id} should stay implicit in the preview`,
      );
    }
  };

  phase = "saved starting scene";
  await editor.goto(`${server.url}/?model=${modelId}&view=main`);
  await node("outer").waitFor();
  await idle();
  await fit();
  const dragPoint = () =>
    node("outer").evaluate((element) => {
      const matrix = (element as SVGGraphicsElement).getScreenCTM();
      if (!matrix) throw new Error("Missing frame transform");
      const point = new DOMPoint(23, 180).matrixTransform(matrix);
      return { x: point.x, y: point.y, scale: matrix.a };
    });
  const pick = await dragPoint();
  await editor.mouse.click(pick.x, pick.y);
  await editor.locator(`${graphNode("outer")}.selected`).waitFor();
  const frames = ["outer", "inner"];
  for (const id of frames) assert.equal(await node(id).getAttribute("data-group-frame"), "true");
  for (const id of movingNodes.slice(2))
    assert.equal(await node(id).getAttribute("data-group-frame"), null);
  const initialBounds = new Map(
    await Promise.all(
      [...movingNodes, ...stillNodes].map(
        async (id) => [id, await screenBounds(node(id))] as const,
      ),
    ),
  );
  const initialEdges = new Map(
    await Promise.all(
      [...movingEdges, stationaryEdge].map(
        async (id) => [id, await routeVisual(edge(id))] as const,
      ),
    ),
  );
  await assertMembershipImplicit();
  movingEdges.forEach((id, index) => {
    const visual = required(initialEdges.get(id));
    assert(
      visual.pathVisible && visual.caption?.visible && visual.marker?.visible,
      `${id} baseline visuals`,
    );
    assert.equal(visual.caption.text, captions[index]);
  });
  assert(
    await hitTestEmbeddedImage(node("reference")),
    "The saved reference displays clipped content",
  );
  await assertPaintedInOrder(
    editor,
    graphNode("reference"),
    graphNode("overlap-middle"),
    "Reference starts behind the middle card",
  );
  await assertPaintedInOrder(
    editor,
    graphNode("overlap-middle"),
    graphNode("overlap-front"),
    "Middle card starts behind the front card",
  );
  assert.deepEqual(
    required(initialEdges.get("inside-inner")).commands.match(/[A-Z]/g),
    ["M", "Q", "Q"],
    "The nested route uses one quadratic segment per bend",
  );
  const outer = required(initialBounds.get("outer"));
  const stationary = required(initialEdges.get(stationaryEdge));
  assert(stationary.midpoint.x > outer.x + outer.width, "Stationary route starts outside group");
  await screenshot("before");

  phase = "active pointer drag";
  const start = await dragPoint();
  assert.equal(
    await editor.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest("[data-node-id]")?.getAttribute("data-node-id"),
      start,
    ),
    "node:outer",
  );
  const drag = async () => {
    await editor.mouse.move(start.x, start.y);
    await editor.mouse.down();
    await editor.mouse.move(start.x + 180 * start.scale, start.y + 75 * start.scale, { steps: 10 });
    await editor.locator(ghostEdge("inside-inner")).waitFor();
    await editor.waitForFunction((initialX) => {
      const frame = document.querySelector(
        '.gesture-layer [data-node-id="node:outer"] .node-shell',
      );
      return !!frame && frame.getBoundingClientRect().x > initialX;
    }, outer.x);
  };
  await drag();
  await screenshot("during");
  assert.equal((await read()).checksum, before.checksum, "Held gesture is read-only");
  const movedOuter = await screenBounds(editor.locator(ghostNode("outer")));
  const screenDelta = { x: movedOuter.x - outer.x, y: movedOuter.y - outer.y };
  const delta = { x: screenDelta.x / start.scale, y: screenDelta.y / start.scale };
  assertPoint(delta, { x: 180, y: 75 }, "Group pointer delta", 2);
  for (const id of movingNodes) {
    const original = required(initialBounds.get(id));
    const preview = await screenBounds(editor.locator(ghostNode(id)));
    assertPoint(preview, moved(original, screenDelta), `${id} preview shell`);
    near(preview.width, original.width, `${id} width`);
    near(preview.height, original.height, `${id} height`);
  }
  for (const id of stillNodes) {
    const expected = required(initialBounds.get(id));
    assert.deepEqual(await screenBounds(node(id)), expected);
    const preview = editor.locator(ghostNode(id));
    if (await preview.count()) {
      const actual = await screenBounds(preview);
      assertPoint(actual, expected, `${id} fixed preview shell`);
      near(actual.width, expected.width, `${id} fixed width`);
      near(actual.height, expected.height, `${id} fixed height`);
    }
  }
  for (const frame of frames) {
    for (const id of movingEdges) {
      await assertPaintedInOrder(
        editor,
        ghostNode(frame),
        ghostEdge(id),
        `${id} must paint above the moving ${frame} background`,
      );
    }
  }
  for (const id of movingEdges) {
    for (const card of movingNodes.slice(2)) {
      await assertPaintedInOrder(
        editor,
        ghostEdge(id),
        ghostNode(card),
        `${card} must paint above ${id}`,
      );
    }
  }
  await assertPaintedInOrder(
    editor,
    ghostEdge("outside"),
    ghostNode("external"),
    "Fixed endpoint card paints above its route",
  );
  await assertMembershipImplicit();
  const previewEdges = new Map(
    await Promise.all(
      movingEdges.map(
        async (id) => [id, await routeVisual(editor.locator(ghostEdge(id)))] as const,
      ),
    ),
  );
  for (const id of movingEdges) {
    const previous = required(initialEdges.get(id));
    const preview = required(previewEdges.get(id));
    assert(
      preview.pathVisible && preview.caption?.visible && preview.marker?.visible,
      `${id} preview visuals`,
    );
    assert.equal(preview.caption.text, previous.caption?.text);
    assert.equal(preview.marker.kind, previous.marker?.kind);
    assert.equal(preview.stroke, previous.stroke);
    assert.equal(preview.dash, previous.dash);
    assert.equal(preview.commands, previous.commands);
    assert.equal(preview.points.length, previous.points.length);
    if (id === "outside") {
      assert.notDeepEqual(
        preview.points[0],
        previous.points[0],
        "Moving source anchor follows the group",
      );
      assert.deepEqual(
        preview.points.slice(1),
        previous.points.slice(1),
        "Cross-boundary bends and external anchor stay put",
      );
      assertPoint(preview.marker, required(previous.marker), "External marker");
    } else {
      for (const [index, point] of preview.points.entries()) {
        assertPoint(
          point,
          moved(required(previous.points[index]), delta),
          `${id} route coordinate ${index}`,
        );
      }
      assertPoint(preview.caption, moved(required(previous.caption), delta), `${id} caption`);
      assertPoint(preview.marker, moved(required(previous.marker), delta), `${id} marker`);
    }
  }
  assert(
    stationary.midpoint.x > movedOuter.x &&
      stationary.midpoint.x < movedOuter.x + movedOuter.width &&
      stationary.midpoint.y > movedOuter.y &&
      stationary.midpoint.y < movedOuter.y + movedOuter.height,
    "The drag crosses the middle of an unrelated visible route",
  );
  const stationaryAbove = (await editor.locator(ghostEdge(stationaryEdge)).count())
    ? ghostEdge(stationaryEdge)
    : graphEdge(stationaryEdge);
  await assertPaintedInOrder(
    editor,
    ghostNode("outer"),
    stationaryAbove,
    "Unrelated edge must paint above the moving group background",
  );
  const stationaryPreview = await routeVisual(editor.locator(stationaryAbove).first());
  assert(stationaryPreview.pathVisible);
  assert.deepEqual(stationaryPreview.points, stationary.points);
  assertPoint(stationaryPreview.midpoint, stationary.midpoint, "Unrelated edge stays stationary");
  const reference = required(initialBounds.get("reference"));
  const middleCard = required(initialBounds.get("overlap-middle"));
  const frontCard = required(initialBounds.get("overlap-front"));
  const movedRight = movedOuter.x + movedOuter.width;
  assert(
    reference.x < movedRight && movedRight < middleCard.x,
    "Only the reference intersects the moved frame",
  );
  assert(
    reference.x + reference.width > middleCard.x &&
      middleCard.x + middleCard.width > frontCard.x &&
      reference.x + reference.width < frontCard.x,
    "Stationary cards form a two-step overlap chain",
  );
  assert.deepEqual(
    {
      clippedReferencePainted: await hitTestEmbeddedImage(editor.locator(ghostNode("reference"))),
      middleCardAboveReference: await paintedInOrder(
        editor,
        ghostNode("reference"),
        ghostNode("overlap-middle"),
      ),
      frontCardAboveMiddle: await paintedInOrder(
        editor,
        ghostNode("overlap-middle"),
        ghostNode("overlap-front"),
      ),
    },
    {
      clippedReferencePainted: true,
      middleCardAboveReference: true,
      frontCardAboveMiddle: true,
    },
    "Repainted stationary cards preserve clipped content and their original overlap order",
  );
  console.log(
    "PASS moving frames, edges, captions, markers and member cards paint in the expected order",
  );

  phase = "Escape and return to origin";
  await editor.keyboard.press("Escape");
  await editor.mouse.up();
  await idle();
  assert.equal((await read()).checksum, before.checksum, "Escape is read-only");
  await drag();
  await editor.mouse.move(start.x, start.y, { steps: 10 });
  await editor.mouse.up();
  await idle();
  assert.equal((await read()).checksum, before.checksum, "Returning to the origin is read-only");
  await assertMembershipImplicit();
  assert(
    await hitTestEmbeddedImage(node("reference")),
    "Escape and return-to-origin restore the live reference",
  );
  console.log("PASS Escape and returning to the origin preserve the source checksum");

  phase = "persisted drag";
  await drag();
  await editor.mouse.up();
  await idle();
  const deadline = Date.now() + 10_000;
  let after = await read();
  while (after.document.revision === before.document.revision && Date.now() < deadline) {
    await Bun.sleep(30);
    after = await read();
  }
  assert.equal(
    after.document.revision,
    before.document.revision + 1,
    "One guarded revision persists the drag",
  );
  const oldView = required(before.document.views.main);
  const newView = required(after.document.views.main);
  const previousOuter = required(oldView.nodes.outer);
  const savedOuter = required(newView.nodes.outer);
  const savedDelta = { x: savedOuter.x - previousOuter.x, y: savedOuter.y - previousOuter.y };
  assertPoint(savedDelta, delta, "Persisted pointer delta");
  for (const id of movingNodes) {
    const previous = required(oldView.nodes[id]);
    assert.deepEqual(newView.nodes[id], { ...previous, ...moved(previous, savedDelta) });
  }
  for (const id of stillNodes) assert.deepEqual(newView.nodes[id], oldView.nodes[id]);
  for (const id of movingEdges.slice(0, 2)) {
    const previous = required(oldView.edges[id]);
    assert.deepEqual(newView.edges[id], {
      ...previous,
      routingPoints: required(previous.routingPoints).map((point) => moved(point, savedDelta)),
    });
  }
  for (const id of [...membership, stationaryEdge, "outside"])
    assert.deepEqual(newView.edges[id], oldView.edges[id]);
  assert.deepEqual(after.document.entities, before.document.entities);
  assert.deepEqual(after.document.relationships, before.document.relationships);
  const savedOutside = await routeVisual(edge("outside"));
  assert.deepEqual(
    savedOutside.points.slice(1),
    required(initialEdges.get("outside")).points.slice(1),
  );
  for (const id of movingEdges) {
    const saved = await routeVisual(edge(id));
    const preview = required(previewEdges.get(id));
    assert(
      saved.pathVisible && saved.caption?.visible && saved.marker?.visible,
      `${id} saved visuals`,
    );
    assert.equal(saved.points.length, preview.points.length);
    assertPoint(saved.caption, required(preview.caption), `${id} saved caption`);
    assertPoint(saved.marker, required(preview.marker), `${id} saved marker`);
    for (const [index, point] of saved.points.entries()) {
      assertPoint(point, required(preview.points[index]), `${id} saved route coordinate ${index}`);
    }
  }
  await assertMembershipImplicit();
  await screenshot("after");
  assert.deepEqual(errors, [], "Editor reported no uncaught browser errors");
  console.log(
    "PASS one save translates nested geometry and authored internal bends, preserving relationships and fixed attachments",
  );
} catch (error) {
  console.error(`FAIL ${phase}`);
  await page?.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { force: true, recursive: true });
}
