/** Build first, then bun scripts/smoke-container-views.ts. Exercises actual pointer/keyboard and guarded writes. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot, Operation, Properties } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

function requireFixture<T>(value: T | null | undefined): T {
  assert(value !== undefined && value !== null, "Expected fixture data");
  return value;
}

function mainNode(snapshot: ModelSnapshot, occurrenceId: string) {
  const view = snapshot.document.views.main;
  assert(view, "The main view is present");
  const node = view.nodes[occurrenceId];
  assert(node, `The ${occurrenceId} fixture occurrence is present`);
  return node;
}

const root = path.resolve(import.meta.dir, ".."),
  artifacts = path.join(root, ".tmp/container-views");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "container-views-"));
const app = await startServer({
  dataDirectory: directory,
  port: 0,
  publicDirectory: path.join(root, "dist/editor"),
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
page.setDefaultTimeout(20000);
const errors: string[] = [],
  violations: unknown[] = [],
  checks: string[] = [];
let phase = "fixture";
page.on("pageerror", (error) => errors.push(error.message));
await observeContentSecurityPolicy(page, violations);
const id = "container-smoke",
  ref = viewReferenceId(id, "detail");
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};
const model = () => app.service.getModel(id);
const apply = async (operations: Operation[]) => {
  const base = await model();
  return app.service.apply(id, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
};
async function waitModel(predicate: (snapshot: ModelSnapshot) => boolean) {
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    const result = await model();
    if (predicate(result)) return result;
    await Bun.sleep(30);
  }
  throw new Error(`Model state did not settle: ${phase}`);
}
const node = (occurrence: string) => page.locator(`[data-node-id="node:${occurrence}"]`).first();
const appearance = (occurrence: string) =>
  node(occurrence).evaluate((element) => {
    const shell = element.querySelector<SVGElement>(".node-shell");
    const glyph = element.querySelector<SVGElement>('[data-node-part^="glyph-"]');
    if (!shell || !glyph) throw new Error("Node shell and icon must be visible");
    return {
      shape: element.getAttribute("data-shape"),
      shell: shell.tagName,
      radius: shell.getAttribute("rx"),
      fill: shell.style.fill,
      stroke: shell.style.getPropertyValue("--node-shell-stroke"),
      glyph: glyph.getAttribute("data-node-part"),
      glyphInk: glyph.getAttribute("stroke"),
      glyphContent: glyph.innerHTML,
    };
  });
async function point(occurrence: string, x: number, y: number) {
  return node(occurrence).evaluate(
    (element, { x, y }) => {
      const matrix = (element as SVGGraphicsElement).getScreenCTM();
      if (!matrix) throw new Error("No node transform");
      const point = new DOMPoint(x, y).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    },
    { x, y },
  );
}
async function ready() {
  await page.waitForFunction(
    () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
  );
}
async function openView(viewId: string) {
  await page.locator(`.view-item[data-view-id="${viewId}"]`).click();
  await page.waitForFunction(
    (viewId) =>
      document
        .querySelector(`.view-item[data-view-id="${viewId}"]`)
        ?.getAttribute("aria-current") === "page",
    viewId,
  );
  await ready();
  await page.locator("#zoom-fit").click();
}
async function action(occurrence: string, actionId: string) {
  await ready();
  const p = await point(occurrence, 10, 16);
  await page.mouse.click(p.x, p.y, { button: "right" });
  await page.locator("#canvas-context-menu").waitFor({ state: "visible" });
  await page.locator(`#canvas-context-menu [data-action-id="${actionId}"]`).click();
}
async function drag(
  occurrence: string,
  x: number,
  y: number,
  dx: number,
  dy: number,
  modifier?: "Alt",
) {
  await ready();
  const p = await point(occurrence, x, y);
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx, p.y + dy, { steps: 10 });
  return async () => {
    await page.mouse.up();
    if (modifier) await page.keyboard.up(modifier);
    await ready();
  };
}
try {
  const created = await app.service.createModel({
    id,
    name: "Containers and embedded views",
    profileId: "bpmn",
  });
  const profile = app.service.getModelProfile(created.document);
  const type = (system: string, local: string) =>
    requireFixture(
      profile.nodeTypes.find((type) => type.systemId === system && type.localTypeId === local),
    ).id;
  const entity = (id: string, type: string, properties: Properties = {}): Operation => ({
    kind: "createEntity",
    entity: { id, type, label: id, properties },
  });
  const place = (
    viewId: string,
    id: string,
    entityId: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Operation => ({
    kind: "addNodeOccurrence",
    viewId,
    occurrence: { id, entityId, x, y, width, height },
    includeRelations: false,
  });
  await apply([
    { kind: "createView", viewId: "detail", name: "Process detail", viewTypeId: "process" },
    { kind: "createView", viewId: "group-movement", name: "Nested group movement" },
    entity("process-a", "process"),
    entity("process-b", "process"),
    entity("pool-a", "participant", { processId: "process-a" }),
    entity("pool-b", "participant", { processId: "process-b" }),
    entity("lane-a", "lane", { processId: "process-a", participantId: "pool-a" }),
    entity("task", "task", { laneId: "lane-a" }),
    entity("detail-task", "task"),
    entity("context-group", type("integration", "group")),
    entity("linked", type("universal", "concept")),
    entity("incidental", type("universal", "concept")),
    entity("move-outer", type("integration", "group")),
    entity("move-inner", type("integration", "group")),
    entity("move-a", type("universal", "concept")),
    entity("move-b", type("universal", "concept")),
    entity(ref, type("universal", "view"), { modelId: id, viewId: "detail" }),
    {
      kind: "createRelationship",
      relationship: {
        id: "context-link",
        type: requireFixture(profile.edgeTypes.find((type) => type.universalKind === "relates")).id,
        sourceId: "linked",
        targetId: "context-group",
        properties: {},
      },
    },
    place("main", "task", "task", 140, 130, 140, 80),
    place("main", "linked", "linked", 790, 500, 140, 70),
    place("main", "incidental", "incidental", 480, 180, 90, 60),
    place("main", "pool-a", "pool-a", 40, 60, 560, 240),
    place("main", "pool-b", "pool-b", 40, 380, 560, 240),
    place("main", "context-group", "context-group", 680, 420, 420, 240),
    place("main", "reference", ref, 680, 60, 420, 280),
    place("detail", "detail-task", "detail-task", 60, 60, 180, 80),
    ...[
      ["move-inner", "move-outer"],
      ["move-a", "move-inner"],
      ["move-b", "move-outer"],
    ].map(
      ([sourceId, targetId]): Operation => ({
        kind: "createRelationship",
        relationship: {
          id: `${sourceId}-member`,
          type: "integration:context-member-of",
          sourceId: requireFixture(sourceId),
          targetId: requireFixture(targetId),
          properties: {},
        },
      }),
    ),
    ...[
      ["move-internal", "move-b"],
      ["move-external", "linked"],
    ].map(
      ([id, targetId]): Operation => ({
        kind: "createRelationship",
        relationship: {
          id: requireFixture(id),
          type: requireFixture(profile.edgeTypes.find((type) => type.universalKind === "relates"))
            .id,
          sourceId: "move-a",
          targetId: requireFixture(targetId),
          properties: {},
        },
      }),
    ),
    place("group-movement", "move-outer", "move-outer", 100, 70, 650, 450),
    place("group-movement", "move-inner", "move-inner", 160, 140, 270, 240),
    place("group-movement", "move-a", "move-a", 200, 190, 130, 70),
    place("group-movement", "move-b", "move-b", 480, 200, 130, 70),
    place("group-movement", "move-incidental", "incidental", 510, 380, 100, 60),
    place("group-movement", "move-outside", "linked", 900, 200, 130, 70),
    ...[
      {
        id: "move-internal",
        targetOccurrenceId: "move-b",
        routingPoints: [
          { x: 360, y: 240 },
          { x: 450, y: 270 },
        ],
      },
      {
        id: "move-external",
        targetOccurrenceId: "move-outside",
        routingPoints: [{ x: 650, y: 300 }],
      },
    ].map(
      (edge): Operation => ({
        kind: "addEdgeOccurrence",
        viewId: "group-movement",
        occurrence: {
          ...edge,
          relationshipId: edge.id,
          sourceOccurrenceId: "move-a",
          routeMode: "manual",
          routing: "polyline",
        },
      }),
    ),
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { reference: { viewReferenceDisplay: "embed" } },
    },
  ]);
  await page.goto(`${app.url}/?model=${id}&view=main`);
  await node("reference").waitFor();
  await ready();
  await page.locator("#zoom-fit").click();
  phase = "readonly embed";
  assert.equal(await node("reference").locator("image").count(), 1);
  assert.equal(
    await page.locator('[data-node-id="node:detail-task"]').count(),
    0,
    "The target has no editable outer GLSP occurrence.",
  );
  const beforeClick = await model(),
    inside = await point("reference", 140, 120);
  await page.mouse.click(inside.x, inside.y);
  await page.waitForFunction(() =>
    document.querySelector('[data-node-id="node:reference"]')?.classList.contains("selected"),
  );
  assert.equal((await model()).checksum, beforeClick.checksum);
  check(
    "embedded target is visible but plain click selects only its outer reference and makes no source write",
  );

  phase = "modifier reference navigation";
  await page.keyboard.down("Control");
  await page.mouse.click(inside.x, inside.y);
  await page.keyboard.up("Control");
  await node("detail-task").waitFor();
  await ready();
  assert.equal(new URL(page.url()).searchParams.get("view"), "detail");
  await openView("main");
  const commandPoint = await point("reference", 130, 110);
  await page.keyboard.down("Meta");
  await page.mouse.click(commandPoint.x, commandPoint.y);
  await page.keyboard.up("Meta");
  await node("detail-task").waitFor();
  await ready();
  await openView("main");
  await action("reference", "open-reference");
  await node("detail-task").waitFor();
  check(
    "Ctrl+click, Cmd+click and existing Open referenced view context action navigate to the same target",
  );
  await openView("main");
  phase = "display toggle";
  const pointerBefore = structuredClone((await model()).document.entities[ref]);
  await action("reference", "card-reference");
  await waitModel(
    (snapshot) =>
      requireFixture(snapshot.document.views.main).nodeHints?.reference?.viewReferenceDisplay ===
      "card",
  );
  await page.waitForFunction(
    () => document.querySelector('[data-node-id="node:reference"] image') === null,
  );
  const cardAppearance = await appearance("reference");
  await action("reference", "embed-reference");
  await waitModel(
    (snapshot) =>
      requireFixture(snapshot.document.views.main).nodeHints?.reference?.viewReferenceDisplay ===
      "embed",
  );
  await node("reference").locator("image").waitFor();
  assert.deepEqual(await appearance("reference"), cardAppearance);
  const heading = await node("reference").locator('[data-node-caption="title"]').boundingBox();
  const previewBody = await node("reference").locator("image").boundingBox();
  assert(
    heading && previewBody && heading.y + heading.height <= previewBody.y,
    "The original title stays in the upper header above the embedded diagram",
  );
  assert.deepEqual((await model()).document.entities[ref], pointerBefore);
  check(
    "card/embed toggle preserves shape, color, icon, upper title and the strict target pointer",
  );

  phase = "linked overlap order";
  const order = await page
    .locator("#canvas-host")
    .evaluate((host) =>
      [...host.querySelectorAll("[data-node-id]")].map((element) =>
        element.getAttribute("data-node-id"),
      ),
    );
  assert.ok(order.indexOf("node:context-group") < order.indexOf("node:linked"));
  const beforeGroup = await model(),
    releaseGroup = await drag("context-group", 10, 15, -42, -26);
  const covered = await point("linked", 70, 35);
  const hit = await page.evaluate(
    (p) =>
      document.elementFromPoint(p.x, p.y)?.closest("[data-node-id]")?.getAttribute("data-node-id"),
    covered,
  );
  assert.equal(hit, "node:linked", "Linked node stays on top during the group drag preview.");
  await releaseGroup();
  const afterGroup = await waitModel(
    (snapshot) =>
      mainNode(snapshot, "context-group").x !== mainNode(beforeGroup, "context-group").x,
  );
  assert.deepEqual(
    mainNode(afterGroup, "linked"),
    mainNode(beforeGroup, "linked"),
    "A mere link changes layer order, not membership movement.",
  );
  assert.deepEqual(afterGroup.document.entities, beforeGroup.document.entities);
  assert.deepEqual(afterGroup.document.relationships, beforeGroup.document.relationships);
  check(
    "linked overlapping nodes paint above a moving group and source links/geometry do not create membership",
  );

  phase = "pool move with members";
  const beforePool = await model(),
    releasePool = await drag("pool-a", 10, 45, 46, 24);
  await releasePool();
  const afterPool = await waitModel(
    (snapshot) => mainNode(snapshot, "pool-a").x !== mainNode(beforePool, "pool-a").x,
  );
  const poolDelta = {
    x: mainNode(afterPool, "pool-a").x - mainNode(beforePool, "pool-a").x,
    y: mainNode(afterPool, "pool-a").y - mainNode(beforePool, "pool-a").y,
  };
  assert.equal(mainNode(afterPool, "task").x - mainNode(beforePool, "task").x, poolDelta.x);
  assert.equal(mainNode(afterPool, "task").y - mainNode(beforePool, "task").y, poolDelta.y);
  assert.deepEqual(mainNode(afterPool, "incidental"), mainNode(beforePool, "incidental"));
  assert.deepEqual(afterPool.document.entities, beforePool.document.entities);
  const frameBefore = afterPool,
    releaseFrame = await drag("pool-a", 10, 45, -22, 14, "Alt");
  await releaseFrame();
  const frameAfter = await waitModel(
    (snapshot) => mainNode(snapshot, "pool-a").x !== mainNode(frameBefore, "pool-a").x,
  );
  assert.deepEqual(mainNode(frameAfter, "task"), mainNode(frameBefore, "task"));
  check(
    "pool header drag moves assigned visible native members; incidental overlaps and Alt frame-only drag stay separate",
  );

  phase = "nested group body drag";
  await openView("group-movement");
  const movementView = (snapshot: ModelSnapshot) =>
    requireFixture(snapshot.document.views["group-movement"]);
  const movementNode = (snapshot: ModelSnapshot, id: string) =>
    requireFixture(movementView(snapshot).nodes[id]);
  const assertGroupTranslation = (before: ModelSnapshot, after: ModelSnapshot) => {
    const dx = movementNode(after, "move-outer").x - movementNode(before, "move-outer").x;
    const dy = movementNode(after, "move-outer").y - movementNode(before, "move-outer").y;
    assert.ok(dx || dy, "The selected group moved.");
    for (const id of ["move-outer", "move-inner", "move-a", "move-b"]) {
      assert.deepEqual(
        movementNode(after, id),
        {
          ...movementNode(before, id),
          x: movementNode(before, id).x + dx,
          y: movementNode(before, id).y + dy,
        },
        `${id} follows the group exactly once.`,
      );
    }
    for (const id of ["move-incidental", "move-outside"]) {
      assert.deepEqual(movementNode(after, id), movementNode(before, id));
    }
    assert.deepEqual(
      requireFixture(movementView(after).edges["move-internal"]).routingPoints,
      requireFixture(movementView(before).edges["move-internal"]).routingPoints?.map(
        ({ x, y }) => ({ x: x + dx, y: y + dy }),
      ),
    );
    assert.deepEqual(
      movementView(after).edges["move-external"],
      movementView(before).edges["move-external"],
    );
    assert.deepEqual(after.document.entities, before.document.entities);
    assert.deepEqual(after.document.relationships, before.document.relationships);
  };
  const beforeBody = await model();
  const releaseBody = await drag("move-outer", 600, 400, 48, 32);
  await releaseBody();
  const afterBody = await waitModel(
    (snapshot) =>
      movementNode(snapshot, "move-outer").x !== movementNode(beforeBody, "move-outer").x,
  );
  assertGroupTranslation(beforeBody, afterBody);
  check(
    "ordinary group-body drag moves nested members and internal bends once while preserving unrelated nodes, external bends and source semantics",
  );

  phase = "nested group undo and redo";
  await page.locator("#undo-edit").click();
  const undone = await waitModel(
    (snapshot) =>
      movementNode(snapshot, "move-outer").x === movementNode(beforeBody, "move-outer").x,
  );
  assert.deepEqual(movementView(undone).nodes, movementView(beforeBody).nodes);
  assert.deepEqual(movementView(undone).edges, movementView(beforeBody).edges);
  await ready();
  await page.locator("#redo-edit").click();
  const redone = await waitModel(
    (snapshot) =>
      movementNode(snapshot, "move-outer").x === movementNode(afterBody, "move-outer").x,
  );
  assert.deepEqual(movementView(redone).nodes, movementView(afterBody).nodes);
  assert.deepEqual(movementView(redone).edges, movementView(afterBody).edges);
  check("one undo or redo restores the entire nested group and its routed edges atomically");

  phase = "nested group keyboard movement";
  await ready();
  const groupHeader = await point("move-outer", 10, 15);
  await page.mouse.click(groupHeader.x, groupHeader.y);
  const beforeNudge = await model();
  await page.keyboard.press("ArrowRight");
  const afterNudge = await waitModel(
    (snapshot) =>
      movementNode(snapshot, "move-outer").x !== movementNode(beforeNudge, "move-outer").x,
  );
  assertGroupTranslation(beforeNudge, afterNudge);
  check(
    "arrow-key movement carries nested contents and bends without requiring explicit member selection",
  );

  phase = "selected parent and child movement";
  await ready();
  const memberPoint = await point("move-a", 42, 20);
  await page.keyboard.down("Shift");
  await page.mouse.click(memberPoint.x, memberPoint.y);
  await page.keyboard.up("Shift");
  const beforeSelection = await model();
  const releaseSelection = await drag("move-a", 42, 20, -34, 24);
  await releaseSelection();
  const afterSelection = await waitModel(
    (snapshot) =>
      movementNode(snapshot, "move-outer").x !== movementNode(beforeSelection, "move-outer").x,
  );
  assertGroupTranslation(beforeSelection, afterSelection);
  check(
    "dragging a selected child in a parent-and-child selection moves every selected group and descendant exactly once",
  );

  phase = "group body frame-only override";
  const releaseBodyFrame = await drag("move-outer", 600, 400, 22, -18, "Alt");
  await releaseBodyFrame();
  const afterBodyFrame = await waitModel(
    (snapshot) =>
      movementNode(snapshot, "move-outer").x !== movementNode(afterSelection, "move-outer").x,
  );
  for (const id of ["move-inner", "move-a", "move-b", "move-incidental", "move-outside"]) {
    assert.deepEqual(movementNode(afterBodyFrame, id), movementNode(afterSelection, id));
  }
  assert.deepEqual(movementView(afterBodyFrame).edges, movementView(afterSelection).edges);
  await page.reload();
  await node("move-outer").waitFor();
  await ready();
  for (const id of ["move-outer", "move-inner", "move-a", "move-b"]) {
    const position = await node(id).evaluate((element) => {
      const matrix = (element as SVGGraphicsElement).transform.baseVal.consolidate()?.matrix;
      return { x: matrix?.e, y: matrix?.f };
    });
    assert.deepEqual(position, {
      x: movementNode(afterBodyFrame, id).x,
      y: movementNode(afterBodyFrame, id).y,
    });
  }
  check(
    "Alt-drag of the group body moves only its frame, and all nested placements survive reload",
  );
  await openView("main");

  phase = "owner-backed membership dialog";
  const beforeMembership = await model();
  await action("task", "move-to-container");
  const dialog = page
    .locator("dialog[open]")
    .filter({ has: page.getByRole("heading", { name: "Move to group or pool…", exact: true }) });
  await dialog.getByLabel("Group / Pool", { exact: true }).selectOption("pool-b");
  await dialog.getByRole("button", { name: "Apply membership", exact: true }).click();
  const assigned = await waitModel(
    (snapshot) =>
      requireFixture(snapshot.document.entities.task).properties.participantId === "pool-b",
  );
  assert.equal(requireFixture(assigned.document.entities.task).properties.processId, "process-b");
  assert.equal(requireFixture(assigned.document.entities.task).properties.laneId, undefined);
  assert.deepEqual(mainNode(assigned, "task"), mainNode(beforeMembership, "task"));
  assert.equal(
    Object.values(assigned.document.relationships).some(
      (edge) => edge.sourceId === "task" && edge.targetId === "pool-b",
    ),
    false,
  );
  await action("pool-b", "show-membership");
  await page.getByRole("heading", { name: "Membership · pool-b", exact: true }).waitFor();
  assert.match((await page.locator("dialog[open]").last().textContent()) ?? "", /BPMN direct/);
  await page
    .locator("dialog[open]")
    .last()
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.locator('[data-membership-projection="task"]').first().waitFor();
  check(
    "pool reassignment updates canonical BPMN scope atomically, shows provenance and readonly arrows, and creates no duplicate edge",
  );

  phase = "context membership and removal";
  await action("linked", "move-to-container");
  await page
    .locator("dialog[open]")
    .getByLabel("Group / Pool", { exact: true })
    .selectOption("pool-b");
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Apply membership", exact: true })
    .click();
  const contextual = await waitModel((snapshot) =>
    Object.values(snapshot.document.relationships).some(
      (edge) =>
        edge.type === "integration:context-member-of" &&
        edge.sourceId === "linked" &&
        edge.targetId === "pool-b",
    ),
  );
  assert.equal(
    requireFixture(contextual.document.entities.linked).properties.participantId,
    undefined,
  );
  await action("linked", "remove-members");
  await page
    .locator("dialog[open]")
    .getByLabel("Group / Pool", { exact: true })
    .selectOption("pool-b");
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Apply membership", exact: true })
    .click();
  await waitModel(
    (snapshot) =>
      !Object.values(snapshot.document.relationships).some(
        (edge) =>
          edge.type === "integration:context-member-of" &&
          edge.sourceId === "linked" &&
          edge.targetId === "pool-b",
      ),
  );
  assert.ok((await model()).document.entities.linked);
  check(
    "foreign group members use removable explicit context relations without inheriting BPMN execution fields",
  );

  phase = "reload and static preview";
  await ready();
  await page.reload();
  await node("reference").locator("image").waitFor();
  await ready();
  await page.locator("#zoom-fit").click();
  await page.locator('.view-item[data-view-id="main"]').waitFor();
  const preview = await fetch(`${app.url}/api/models/${id}/view-preview?viewId=detail`);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get("content-type") ?? "", /image\/svg\+xml/);
  assert.match(await preview.text(), /Revision/);
  const missing = await fetch(`${app.url}/api/models/${id}/view-preview?viewId=missing`);
  assert.equal(missing.status, 200);
  assert.match(await missing.text(), /unavailable/);
  await page.screenshot({
    path: path.join(artifacts, "embedded-groups-and-pools.png"),
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, []);
  check(
    "saved presentation reloads, isolated preview endpoint handles missing targets, and browser/CSP remain clean",
  );
  await writeFile(
    path.join(artifacts, "report.json"),
    JSON.stringify({ checks, errors, violations }, null, 2),
  );
} catch (error) {
  await page.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true });
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, violations }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
