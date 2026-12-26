/** Build first; CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-edge-label-connections.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { ModelSnapshot, Operation, Point } from "#diagram/contracts.js";
import { resolveEdgeLabelGeometry } from "#diagram/edge-label-geometry.js";
import { projectView } from "#diagram/projections.js";
import { relationObjectId } from "#diagram/relation-objects.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.EDGE_LABEL_ARTIFACTS ?? path.join(repository, ".tmp/edge-label-connections");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "edge-label-connections-"));
const modelId = "edge-label-connections",
  viewId = "main";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [];
const check = (label: string) => {
  checks.push(label);
  console.log("PASS", label);
};
async function until(predicate: () => Promise<boolean>, message: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  do {
    if (await predicate()) return;
    await Bun.sleep(40);
  } while (Date.now() < deadline);
  throw new Error(`${phase}: ${message}`);
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: process.env.EDGE_LABEL_DIST ?? path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({
    id: modelId,
    name: "Annotating relationships",
    profileId: "archimate4",
  });
  const profile = service.getModelProfile(seeded.document);
  const annotation = profile.nodeTypes.find((type) => type.special === "annotation");
  const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates");
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates");
  assert(annotation && annotates && relates);
  const operations: Operation[] = [];
  for (const [id, x, y] of [
    ["a", 40, 100],
    ["b", 600, 100],
    ["c", 40, 540],
    ["d", 600, 540],
  ] as const)
    operations.push(
      {
        kind: "createEntity",
        entity: { id, type: "businessActor", label: `Actor ${id.toUpperCase()}`, properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: { id, entityId: id, x, y, width: 160, height: 80 },
      },
    );
  operations.push(
    {
      kind: "createEntity",
      entity: {
        id: "note",
        type: annotation.id,
        label: "Why this link exists",
        properties: { text: "The note describes **the relationship**." },
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId,
      includeRelations: false,
      occurrence: { id: "note", entityId: "note", x: 880, y: 250, width: 280, height: 170 },
    },
    {
      kind: "updateViewLayout",
      viewId,
      settings: { caption: "label", connectionRouting: "direct" },
    },
  );
  for (const [id, sourceId, targetId, label] of [
    ["first", "a", "b", "Delivers request"],
    ["second", "c", "d", ""],
  ] as const)
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type: "association", sourceId, targetId, label, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
          routing: "polyline",
          routeMode: "auto",
        },
      },
    );
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations: [
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: {
          id: "card",
          entityId: relationObjectId("first"),
          x: 900,
          y: 560,
          width: 180,
          height: 80,
        },
      },
    ],
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1700, height: 1100 } });
  const ui = page;
  ui.setDefaultTimeout(20_000);
  ui.on("pageerror", (error) => errors.push(`[${phase}] ${error.message}`));
  ui.on("console", (event) => {
    if (event.type() === "error") errors.push(`[${phase}] ${event.text()}`);
  });
  await ui.route("**/api/agent/config", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ enabled: false }),
    }),
  );
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = () => service.getModel(modelId);
  const view = (snapshot: ModelSnapshot) => {
    const result = snapshot.document.views[viewId];
    assert(result);
    return result;
  };
  const node = (id: string) => ui.locator(`#canvas-host [data-node-id="node:${id}"]`);
  const edge = (id: string) => ui.locator(`#canvas-host [data-edge-id="edge:${id}"]`);
  const caption = (id: string) => edge(id).locator("[data-edge-label]");
  const handle = (id: string) => edge(id).locator("[data-edge-label-connect]");
  const frames = () =>
    ui.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const saved = async () => {
    await ui.locator('#save-state[data-saving="false"]').waitFor({ state: "attached" });
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    const revision = (await model()).document.revision;
    await ui.waitForFunction(
      (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
      revision,
    );
    await frames();
  };
  const applyWait = async (before: ModelSnapshot) => {
    await until(
      async () => (await model()).document.revision > before.document.revision,
      "The gesture did not persist.",
    );
    await saved();
    return model();
  };
  const newLink = (before: ModelSnapshot, after: ModelSnapshot) => {
    const values = Object.values(after.document.relationships).filter(
      (item) => !before.document.relationships[item.id],
    );
    assert.equal(values.length, 1, "One gesture creates exactly one semantic relationship.");
    const result = values[0];
    assert(result);
    return result;
  };
  const occurrence = (snapshot: ModelSnapshot, id: string) => {
    const result = Object.values(view(snapshot).edges).find((edge) => edge.relationshipId === id);
    assert(result);
    return result;
  };
  const auto = async (source: Locator, target: Locator) => {
    const before = await model();
    await ui.locator(".auto-edge-tool").click();
    const gesture = ui.locator('#canvas-host [data-gesture="auto-source"]');
    await gesture.waitFor({ state: "attached" });
    // The panel can finish its first idle render while the user is picking a source.
    await ui.locator("#projection-toolbar:not([hidden])").waitFor({ state: "attached" });
    assert.equal(await gesture.count(), 1, "Rendering the view controls must not cancel Auto edge");
    await source.click({ force: true });
    await ui.locator('[data-gesture="edge-draft"]').waitFor({ state: "attached" });
    await target.click({ force: true });
    const chooser = ui.getByRole("dialog", { name: "Choose relationship", exact: true });
    await chooser.locator(`button[data-type-id="${relates.id}"][data-direction="forward"]`).click();
    await chooser.waitFor({ state: "detached" });
    const after = await applyWait(before);
    await ui.keyboard.press("Escape");
    return { before, after, relationship: newLink(before, after) };
  };
  const assertAttachment = async (relationshipId: string, side: "source" | "target") => {
    const current = await model(),
      link = occurrence(current, relationshipId);
    const resolved = resolveEdgeLabelGeometry(
      current.document,
      service.getModelProfile(current.document),
      projectView(current.document, profile, viewId),
    );
    const route = resolved.routes.get(link.id);
    assert(route?.length);
    const expected = side === "source" ? route[0] : route.at(-1);
    assert(expected);
    const actual = await edge(link.id)
      .locator("path.link-route")
      .evaluate((element, side) => {
        const path = element as SVGPathElement,
          point = path.getPointAtLength(side === "source" ? 0 : path.getTotalLength());
        return { x: point.x, y: point.y };
      }, side);
    assert(
      Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1,
      `${side} path endpoint follows the current edge label: ${JSON.stringify({ relationshipId, actual, expected, route, link })}`,
    );
  };
  const pathEndpoint = async (
    relationshipId: string,
    side: "source" | "target",
    preview = false,
  ): Promise<Point> => {
    const link = occurrence(await model(), relationshipId);
    return (preview ? ui.locator(`[data-gesture-edge-id="edge:${link.id}"]`) : edge(link.id))
      .locator("path.link-route")
      .evaluate((element, side) => {
        const path = element as SVGPathElement,
          point = path.getPointAtLength(side === "source" ? 0 : path.getTotalLength());
        return { x: point.x, y: point.y };
      }, side);
  };
  const reconnectTarget = async (relationshipId: string, target: Locator) => {
    const before = await model(),
      link = occurrence(before, relationshipId);
    await edge(link.id).locator("path.link-hit").click({ force: true });
    const origin = await edge(link.id).locator('[data-endpoint="target"]').boundingBox(),
      destination = await target.boundingBox();
    assert(origin && destination);
    await ui.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2);
    await ui.mouse.down();
    await ui.mouse.move(
      destination.x + destination.width / 2,
      destination.y + destination.height / 2,
      { steps: 10 },
    );
    await frames();
    await ui.mouse.up();
    const after = await applyWait(before);
    assert.equal(
      Object.keys(after.document.relationships).length,
      Object.keys(before.document.relationships).length,
      "Reconnection edits the existing relationship.",
    );
    await ui.keyboard.press("Escape");
    return after;
  };

  await ui.goto(`${app.url}/?model=${modelId}&view=${viewId}`);
  await node("note").waitFor();
  await saved();
  await ui.locator("#zoom-fit").click();
  await frames();
  assert.equal(await caption("first").textContent(), "Delivers request");
  assert.equal(await caption("second").count(), 0, "An empty caption stays empty.");
  await handle("second").waitFor({ state: "attached" });
  const initialRevision = (await model()).document.revision;
  await ui.reload();
  await node("note").waitFor();
  await saved();
  assert.equal(
    (await model()).document.revision,
    initialRevision,
    "Rendering join handles creates no saved objects.",
  );
  check("Labeled and unlabeled edges expose joins without writes or invented captions");

  phase = "palette annotation to label";
  const beforeAnnotation = await model();
  await ui.locator(".palette-filter-toggle").click();
  await ui.getByLabel("Palette system", { exact: true }).selectOption("");
  await ui.getByLabel("Search palette", { exact: true }).fill("Annotates");
  await ui.locator(`.palette-tool[data-kind="edge"][data-type-id="${annotates.id}"]`).click();
  await node("note").click();
  await caption("first").click();
  const afterAnnotation = await applyWait(beforeAnnotation),
    annotationLink = newLink(beforeAnnotation, afterAnnotation);
  assert.equal(annotationLink.sourceId, "note");
  assert.equal(annotationLink.targetId, relationObjectId("first"));
  const annotationOccurrence = occurrence(afterAnnotation, annotationLink.id);
  assert.equal(
    view(afterAnnotation).nodeHints?.[annotationOccurrence.targetOccurrenceId]?.edgeOccurrenceId,
    "first",
  );
  assert.equal(view(afterAnnotation).nodeHints?.card?.edgeOccurrenceId, undefined);
  assert.equal(
    await node("card").locator('[data-node-caption="title"]').count(),
    1,
    "Existing relation cards retain their presentation.",
  );
  await assertAttachment(annotationLink.id, "target");
  await ui.keyboard.press("Escape");
  await ui.getByLabel("Search palette", { exact: true }).fill("");
  check(
    "The typed Annotates tool creates a persisted annotation-to-edge connection at the caption",
  );

  phase = "edge to node and edge to edge";
  const edgeNode = await auto(caption("first"), node("c"));
  assert.equal(edgeNode.relationship.sourceId, relationObjectId("first"));
  assert.equal(edgeNode.relationship.targetId, "c");
  await assertAttachment(edgeNode.relationship.id, "source");
  const edgeEdge = await auto(handle("first"), handle("second"));
  assert.equal(edgeEdge.relationship.sourceId, relationObjectId("first"));
  assert.equal(edgeEdge.relationship.targetId, relationObjectId("second"));
  const edgeEdgeOccurrence = occurrence(edgeEdge.after, edgeEdge.relationship.id);
  assert.equal(
    view(edgeEdge.after).nodeHints?.[edgeEdgeOccurrence.sourceOccurrenceId]?.edgeOccurrenceId,
    "first",
  );
  assert.equal(
    view(edgeEdge.after).nodeHints?.[edgeEdgeOccurrence.targetOccurrenceId]?.edgeOccurrenceId,
    "second",
  );
  await assertAttachment(edgeEdge.relationship.id, "source");
  await assertAttachment(edgeEdge.relationship.id, "target");
  check("Auto connection supports edge-to-node and edge-to-edge, including an unlabeled target");

  phase = "endpoint reconnection and history";
  const beforeCoveredStart = await model(),
    coveredJoin = await handle("second").boundingBox();
  assert(coveredJoin);
  await ui.mouse.move(
    coveredJoin.x + coveredJoin.width / 2,
    coveredJoin.y + coveredJoin.height / 2,
  );
  await ui.mouse.down();
  await ui.mouse.move(coveredJoin.x + 55, coveredJoin.y - 45, { steps: 5 });
  await ui.locator('[data-gesture="edge-draft"]').waitFor({ state: "attached" });
  await ui.keyboard.press("Escape");
  await ui.mouse.up();
  await frames();
  assert.equal(
    (await model()).document.revision,
    beforeCoveredStart.document.revision,
    "A join covered by an incident path can start a draft; canceling leaves the graph unchanged.",
  );
  const reconnected = await reconnectTarget(annotationLink.id, handle("second"));
  assert.equal(
    reconnected.document.relationships[annotationLink.id]?.targetId,
    relationObjectId("second"),
  );
  const reconnectedOccurrence = occurrence(reconnected, annotationLink.id);
  assert.equal(
    view(reconnected).nodeHints?.[reconnectedOccurrence.targetOccurrenceId]?.edgeOccurrenceId,
    "second",
  );
  await assertAttachment(annotationLink.id, "target");
  await ui.locator("#undo-edit").click();
  const undone = await applyWait(reconnected);
  assert.equal(
    undone.document.relationships[annotationLink.id]?.targetId,
    relationObjectId("first"),
  );
  await assertAttachment(annotationLink.id, "target");
  await ui.locator("#redo-edit").click();
  const redone = await applyWait(undone);
  assert.equal(
    redone.document.relationships[annotationLink.id]?.targetId,
    relationObjectId("second"),
  );
  await assertAttachment(annotationLink.id, "target");
  const restored = await reconnectTarget(annotationLink.id, caption("first"));
  assert.equal(
    restored.document.relationships[annotationLink.id]?.targetId,
    relationObjectId("first"),
  );
  await assertAttachment(annotationLink.id, "target");
  check(
    "Dragging an endpoint reconnects to labeled and unlabeled edges; undo and redo retain the binding",
  );

  phase = "caption movement";
  const beforeLabel = await model(),
    labelBox = await caption("first").boundingBox();
  const beforePreview = await pathEndpoint(annotationLink.id, "target");
  assert(labelBox);
  await ui.mouse.move(labelBox.x + labelBox.width * 0.3, labelBox.y + labelBox.height * 0.5);
  await ui.mouse.down();
  await ui.mouse.move(
    labelBox.x + labelBox.width * 0.3 + 90,
    labelBox.y + labelBox.height * 0.5 - 50,
    { steps: 8 },
  );
  await frames();
  const duringPreview = await pathEndpoint(annotationLink.id, "target", true);
  assert(
    Math.hypot(duringPreview.x - beforePreview.x, duringPreview.y - beforePreview.y) > 20,
    "Attached connectors follow a label during the live drag, before saving.",
  );
  await ui.mouse.up();
  const movedLabel = await applyWait(beforeLabel);
  assert(view(movedLabel).edges.first?.labelPlacement);
  await assertAttachment(annotationLink.id, "target");
  await assertAttachment(edgeEdge.relationship.id, "source");
  check("Plain label drag moves the caption and every attached connection");

  phase = "backing node movement";
  const beforeMove = await model(),
    bodyBox = await node("a").boundingBox();
  assert(bodyBox);
  const body = { x: bodyBox.x + bodyBox.width * 0.25, y: bodyBox.y + bodyBox.height * 0.7 };
  await ui.mouse.move(body.x, body.y);
  await ui.mouse.down();
  await ui.mouse.move(body.x + 70, body.y + 90, { steps: 8 });
  await frames();
  await ui.mouse.up();
  const afterMove = await applyWait(beforeMove);
  assert.notDeepEqual(view(afterMove).nodes.a, view(beforeMove).nodes.a);
  await assertAttachment(annotationLink.id, "target");
  await assertAttachment(edgeEdge.relationship.id, "source");
  check("Moving a backing endpoint moves its route, caption, and attached connections together");

  phase = "reload and rendered SVG";
  const beforeReload = await model();
  await ui.reload();
  await node("note").waitFor();
  await saved();
  assert.equal((await model()).checksum, beforeReload.checksum);
  await assertAttachment(annotationLink.id, "target");
  await assertAttachment(edgeEdge.relationship.id, "target");
  const downloadTask = ui.waitForEvent("download");
  await ui.locator("#workspace-menu > summary").click();
  await ui.locator("#export-svg").click();
  const download = await downloadTask,
    exportPath = path.join(artifacts, "edge-label-connections.svg");
  await download.saveAs(exportPath);
  const svg = await readFile(exportPath, "utf8");
  assert(svg.includes('data-export-renderer="editor-rendered"'));
  assert(svg.includes(annotationLink.id) && svg.includes(edgeEdge.relationship.id));
  assert(!svg.includes("data-edge-label-connect"), "SVG does not contain editing join controls.");
  assert(!/NaN|Infinity/.test(svg));
  check(
    "Reload preserves attachments; the rendered SVG includes the complete graph without editing handles",
  );
  await ui.locator("#workspace-menu > summary").click();
  const canvasBox = await ui.locator("#canvas-host").boundingBox();
  assert(canvasBox);
  await ui.mouse.click(canvasBox.x + 30, canvasBox.y + 30);
  await ui.mouse.move(20, 60);
  await frames();
  await ui
    .locator("#canvas-host")
    .screenshot({ path: path.join(artifacts, "edge-label-connections-canvas.png") });
  await ui.screenshot({ path: path.join(artifacts, "edge-label-connections.png"), fullPage: true });
  assert.deepEqual(errors, [], "Browser errors");
  assert.deepEqual(cspViolations, [], "CSP violations");
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ checks, errors, cspViolations }, null, 2),
  );
  console.log("PASS edge-label connections", JSON.stringify({ checks: checks.length, artifacts }));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, checks, errors, cspViolations, error: String(error) }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
