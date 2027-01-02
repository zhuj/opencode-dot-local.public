/** Real-browser regression for Inspector autosave, retained drafts and typing continuity. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ChangeSet, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";
import { checkControlSpacing, checkSidebarSpacing } from "./editor-spacing-checks.ts";
import {
  checkCanvasFocus,
  checkPaletteShortcuts,
  checkSectionMemory,
} from "./editor-workspace-checks.ts";
import { checkInspectorLayout } from "./inspector-layout-checks.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts = path.join(repository, ".tmp/inspector-autosave");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "inspector-autosave-"));
const modelId = "inspector-autosave-review";
const rejection = "Deliberate Inspector autosave rejection.";
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [];
const posts: ChangeSet[] = [];
let phase = "fixture";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let expectedRejection = false;
let intercept: "hold" | "reject" | undefined;
let releaseWrite: (() => void) | undefined;
let heldWrite: ChangeSet | undefined;
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
const content = (snapshot: ModelSnapshot) => {
  const { revision: _revision, ...document } = snapshot.document;
  return document;
};
async function until(predicate: () => Promise<boolean>, message: string, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  do {
    if (await predicate()) return;
    await Bun.sleep(60);
  } while (Date.now() < deadline);
  throw new Error(`${phase}: ${message}`);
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
    name: "Inspector autosave",
    profileId: "archimate4",
  });
  const operations: Operation[] = [];
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 420, 130],
    ["c", 820, 10],
  ] as const) {
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: "businessActor",
          label: `Actor ${id.toUpperCase()}`,
          properties: {},
          ...(id === "a"
            ? { ports: [{ id: "out", label: "Output", direction: "out", side: "right" }] }
            : {}),
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y, width: 160, height: 80 },
      },
    );
  }
  operations.push(
    {
      kind: "createRelationship",
      relationship: {
        id: "link",
        type: "association",
        sourceId: "a",
        targetId: "b",
        label: "Original relation",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "link",
        relationshipId: "link",
        sourceOccurrenceId: "a",
        targetOccurrenceId: "b",
        routing: "smooth",
        routeMode: "manual",
        routingPoints: [{ x: 300, y: -100 }],
      },
    },
    // Actor B has a connection that is deliberately absent from Main.
    {
      kind: "createEntity",
      entity: { id: "d", type: "businessActor", label: "Actor D", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "outside",
        type: "association",
        sourceId: "b",
        targetId: "d",
        properties: {},
      },
    },
  );
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  const mainView = seeded.document.views.main;
  assert(mainView, "The seeded model must have a main view.");
  assert(!Object.values(mainView.edges).some((e) => e.relationshipId === "outside"));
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
    if (message.type() !== "error") return;
    const text = message.text();
    if (expectedRejection && (/status of 422/.test(text) || text.includes(rejection))) return;
    errors.push(`[${phase}] ${text}`);
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  await ui.route("**/api/agent/config", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"enabled":false}' }),
  );
  await ui.route(`**/api/models/${modelId}/changes`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as ChangeSet;
    posts.push(body);
    const decision = intercept;
    intercept = undefined;
    if (decision === "hold") {
      heldWrite = body;
      await new Promise<void>((resolve) => {
        releaseWrite = resolve;
      });
      releaseWrite = undefined;
    } else if (decision === "reject") {
      expectedRejection = true;
      return route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "VALIDATION", message: rejection, details: [] } }),
      });
    }
    return route.continue();
  });
  const model = () => service.getModel(modelId);
  const frames = () =>
    ui.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const saved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui.locator('#save-state[data-saving="false"]').waitFor({ state: "attached" });
    const revision = (await model()).document.revision;
    await ui.waitForFunction(
      (value) => document.getElementById("revision")?.textContent === `Revision ${value}`,
      revision,
    );
    await frames();
  };
  const assertNoSave = async () =>
    assert.equal(
      await ui
        .locator("#inspector-content")
        .getByRole("button", { name: /^Save(?:\s|$)/ })
        .count(),
      0,
      "Node and relationship Inspectors must not require a Save button.",
    );
  const chooseNode = async (id: string) => {
    await ui.locator("#zoom-fit").click();
    await frames();
    await ui.locator(`#canvas-host [data-node-id="node:${id}"]`).click();
    if ((await ui.locator("#toggle-inspector").getAttribute("aria-expanded")) !== "true")
      await ui.locator("#toggle-inspector").click();
    await ui.locator("#entity-label").waitFor();
    const expected = (await model()).document.entities[id]?.label;
    assert(expected);
    await ui.waitForFunction(
      (label) => document.querySelector<HTMLTextAreaElement>("#entity-label")?.value === label,
      expected,
    );
    await assertNoSave();
  };
  const chooseEdge = async () => {
    await ui.locator("#zoom-fit").click();
    await frames();
    const point = await ui
      .locator('[data-edge-id="edge:link"] path.link-hit')
      .evaluate((element) => {
        const path = element as SVGPathElement,
          point = path.getPointAtLength(path.getTotalLength() * 0.35),
          matrix = path.getScreenCTM();
        if (!matrix) throw new Error("No edge screen matrix.");
        const result = new DOMPoint(point.x, point.y).matrixTransform(matrix);
        return { x: result.x, y: result.y };
      });
    await ui.mouse.click(point.x, point.y);
    await ui.locator("#relationship-label").waitFor();
    const expected = (await model()).document.relationships.link?.label ?? "";
    await ui.waitForFunction(
      (label) =>
        document.querySelector<HTMLTextAreaElement>("#relationship-label")?.value === label,
      expected,
    );
    await assertNoSave();
  };
  const expectLabel = async (id: string, label: string) => {
    await until(
      async () => (await model()).document.entities[id]?.label === label,
      `Node ${id} did not autosave ${label}.`,
    );
    await saved();
  };
  const undo = async (expected: ModelSnapshot) => {
    const revision = (await model()).document.revision;
    await ui.locator("#undo-edit").click();
    await until(
      async () => (await model()).document.revision > revision,
      "Undo was not persisted.",
    );
    await saved();
    assert.deepEqual(
      content(await model()),
      content(expected),
      "Undo restores the entire prior object and presentation exactly.",
    );
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await saved();
  phase = "sidebar padding and controls";
  await checkSidebarSpacing(ui, screenshot);
  check("Every sidebar section has a top inset and separated controls at all panel widths");
  phase = "palette shortcuts and filters";
  await checkPaletteShortcuts(ui, screenshot);
  await saved();
  assert.equal((await model()).document.revision, seeded.document.revision);
  check("Palette pins and recent tools survive reload, respect filters and never edit the model");
  phase = "Info neighborhood";
  await ui.locator('#canvas-host [data-node-id="node:b"]').hover();
  const info = ui.locator("#usage-popover");
  await info.getByRole("button", { name: "Pin", exact: true }).click();
  assert.equal(await info.locator('[data-usage-focus="view:@all"]').count(), 1);
  assert.match((await info.locator(".usage-caption").textContent()) ?? "", /^2 views ·/);
  assert.match(
    (await info.locator(".usage-type-description").textContent()) ?? "",
    /business behavior/,
  );
  await screenshot("node-info-extra-connection");
  await info.getByRole("button", { name: "Close info" }).click();
  check("Hover and pinned Info show the node definition and All model for a missing connection");
  await chooseNode("a");
  phase = "inspector section preferences";
  await checkSectionMemory(ui, chooseNode, chooseEdge);
  check("Node and relationship section choices survive selection changes independently");
  phase = "canvas focus mode";
  await checkCanvasFocus(ui, screenshot);
  check("Focus mode hides both panels and restores their layout across viewport changes");
  phase = "compact node inspector";
  await checkInspectorLayout(ui, "node", screenshot);
  await screenshot("node-inspector");
  check("Node actions, section help and paired fields work at narrow and wide widths");

  phase = "typing debounce focus and one-step Undo";
  const beforeTyping = await model(),
    beforePosts = posts.length,
    finalText = "Alpha typed quickly";
  const label = ui.locator("#entity-label");
  await label.focus();
  await ui.keyboard.press("Control+a");
  await label.pressSequentially(finalText, { delay: 20 });
  await expectLabel("a", finalText);
  assert.equal(
    posts.length - beforePosts,
    1,
    "A continuous typing burst should create one saved edit.",
  );
  assert.deepEqual(
    await label.evaluate((element) => ({
      focused: document.activeElement === element,
      start: (element as HTMLTextAreaElement).selectionStart,
      end: (element as HTMLTextAreaElement).selectionEnd,
      value: (element as HTMLTextAreaElement).value,
    })),
    { focused: true, start: finalText.length, end: finalText.length, value: finalText },
  );
  assert(await label.isEditable(), "Saving must not disable the active text field.");
  await undo(beforeTyping);
  check("Typing autosaves once per burst, keeps focus/caret and has one exact Undo");

  phase = "invalid numeric draft";
  await chooseNode("a");
  await ui.locator(".node-geometry #node-width").waitFor();
  const beforeInvalid = await model(),
    invalidPosts = posts.length;
  await ui.locator("#node-width").fill("");
  await ui.locator("#entity-label").fill("Label while width is invalid");
  await Bun.sleep(900);
  assert.equal(posts.length, invalidPosts);
  assert.deepEqual(await model(), beforeInvalid);
  await ui.locator("#node-width").fill("0");
  await Bun.sleep(900);
  assert.equal(posts.length, invalidPosts);
  assert.deepEqual(await model(), beforeInvalid);
  assert.equal(await ui.locator("#entity-label").inputValue(), "Label while width is invalid");
  await ui.locator("#node-width").fill("190");
  await until(async () => {
    const current = await model();
    return (
      current.document.views.main?.nodes.a?.width === 190 &&
      current.document.entities.a?.label === "Label while width is invalid"
    );
  }, "Correcting width did not save the coherent draft.");
  await saved();
  await undo(beforeInvalid);
  check(
    "Blank or out-of-range numbers retain the whole draft without writes; correcting them saves and undoes coherently",
  );

  phase = "incoming snapshot while a numeric draft is invalid";
  await chooseNode("a");
  await ui.locator(".node-geometry #node-width").waitFor();
  const beforeRemote = await model(),
    remotePosts = posts.length;
  const originalNode = beforeRemote.document.views.main?.nodes.a;
  assert(originalNode);
  await ui.locator("#node-width").fill("");
  const remote = await service.apply(modelId, {
    expectedRevision: beforeRemote.document.revision,
    expectedChecksum: beforeRemote.checksum,
    operations: [
      { kind: "updateEntity", entityId: "a", label: "Remote label to retain" },
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "a",
        bounds: {
          x: originalNode.x + 25,
          y: originalNode.y,
          width: originalNode.width,
          height: originalNode.height,
        },
      },
    ],
  });
  await ui.waitForFunction(
    (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
    remote.document.revision,
  );
  await frames();
  await Bun.sleep(700);
  assert.equal(
    await ui.locator("#node-width").inputValue(),
    "",
    "An incoming snapshot must preserve an invalid raw numeric draft.",
  );
  assert.equal(
    posts.length,
    remotePosts,
    "An invalid draft must not write in response to an incoming snapshot.",
  );
  await ui.locator("#node-width").fill("195");
  await until(
    async () => (await model()).document.views.main?.nodes.a?.width === 195,
    "Corrected local width was not saved.",
  );
  await saved();
  const merged = await model();
  assert.equal(
    merged.document.entities.a?.label,
    "Remote label to retain",
    "Correcting width must not re-author the stale untouched label control.",
  );
  assert.equal(
    merged.document.views.main?.nodes.a?.x,
    originalNode.x + 25,
    "Correcting width must preserve an untouched incoming coordinate.",
  );
  await undo(remote);
  check(
    "Incoming snapshots preserve invalid raw input, and correcting it keeps untouched remote labels and coordinates",
  );

  phase = "editing while an earlier write is held";
  await chooseNode("a");
  intercept = "hold";
  heldWrite = undefined;
  await ui.locator("#entity-label").fill("Queued first value");
  await until(
    async () => heldWrite !== undefined && releaseWrite !== undefined,
    "The first autosave never reached transport.",
  );
  assert(
    await ui.locator("#entity-label").isEditable(),
    "In-flight autosave must leave typing enabled.",
  );
  await ui.locator("#entity-label").fill("Queued latest value");
  await ui
    .locator("#entity-label")
    .evaluate((element) => (element as HTMLTextAreaElement).setSelectionRange(4, 10, "forward"));
  await Bun.sleep(700);
  assert.equal(await ui.locator("#entity-label").inputValue(), "Queued latest value");
  assert(await ui.locator("#entity-label").isEditable());
  const release = releaseWrite;
  assert(release);
  release();
  await expectLabel("a", "Queued latest value");
  assert.deepEqual(
    await ui.locator("#entity-label").evaluate((element) => ({
      focused: element === document.activeElement,
      start: (element as HTMLTextAreaElement).selectionStart,
      end: (element as HTMLTextAreaElement).selectionEnd,
    })),
    { focused: true, start: 4, end: 10 },
  );
  check(
    "A newer edit survives an in-flight save without disabling input, reverting text or moving its selection",
  );

  phase = "restoring the original value while a save is held";
  const restoredLabel = await ui.locator("#entity-label").inputValue();
  intercept = "hold";
  heldWrite = undefined;
  await ui.locator("#entity-label").fill("Temporary value awaiting receipt");
  await until(
    async () => heldWrite !== undefined && releaseWrite !== undefined,
    "The temporary value never reached transport.",
  );
  await ui.locator("#entity-label").fill(restoredLabel);
  const releaseRestored = releaseWrite;
  assert(releaseRestored);
  releaseRestored();
  await expectLabel("a", restoredLabel);
  assert.equal(await ui.locator("#entity-label").inputValue(), restoredLabel);
  check("Restoring A while B is in flight preserves the newer A intent after B commits");

  phase = "selection switch flush";
  await chooseNode("a");
  await ui.locator("#entity-label").fill("Actor A before switching");
  await ui.locator('#canvas-host [data-node-id="node:b"]').click();
  await ui.waitForFunction(
    () => document.querySelector<HTMLTextAreaElement>("#entity-label")?.value === "Actor B",
  );
  await ui.locator("#entity-label").fill("Actor B after switching");
  await expectLabel("a", "Actor A before switching");
  await expectLabel("b", "Actor B after switching");
  assert.equal(await ui.locator("#entity-label").inputValue(), "Actor B after switching");
  assert(
    await ui.locator("#entity-label").evaluate((element) => element === document.activeElement),
  );
  check(
    "Switching selection flushes the outgoing object and never applies its draft or completion to the next object",
  );

  phase = "rapid toggle and select changes";
  await chooseNode("b");
  await ui.locator(".node-layout-hints > summary").click();
  await ui.locator("#node-layout-pinned").check();
  await ui.locator("#node-layout-pinned").uncheck();
  await ui.locator("#node-layout-pinned").check();
  await ui.locator("#node-layout-band").fill("Reviewed band");
  await until(async () => {
    const hint = (await model()).document.views.main?.nodeHints?.b;
    return hint?.pinned === true && hint.band === "Reviewed band";
  }, "Rapid checkbox changes did not save the final value.");
  await saved();
  await chooseEdge();
  phase = "compact relationship inspector";
  await checkInspectorLayout(ui, "edge", screenshot);
  await screenshot("edge-inspector");
  check("Relationship actions, joint coordinates and endpoint pickers fit one row per group");
  const beforeEdge = await model();
  phase = "caption modes, view default and independent resets";
  const mode = ui.locator("#edge-caption-mode");
  const settings = ui.locator("#view-menu > summary");
  const edge = (snapshot: ModelSnapshot) => {
    const link = snapshot.document.views.main?.edges.link;
    assert(link);
    return link;
  };
  const change = async (act: () => Promise<unknown>) => {
    const revision = (await model()).document.revision;
    await act();
    await until(async () => (await model()).document.revision > revision, "Change did not save.");
    await saved();
    return model();
  };
  await settings.click();
  const menu = ui.locator(".view-menu-content");
  await checkControlSpacing(menu);
  for (const summary of await menu.locator(".view-settings-disclosure > summary:visible").all()) {
    await summary.click();
    await checkControlSpacing(menu);
    await summary.click();
  }
  assert.equal(
    await ui.locator("#view-display-settings + #view-routing-settings:not([open])").count(),
    1,
  );
  assert.equal(
    await ui.locator("#view-routing-settings .connection-spacing-fields input").count(),
    3,
  );
  assert.equal(await ui.locator("#view-connection-settings .connection-spacing-fields").count(), 0);
  const align = ui.locator("#edge-caption-alignment");
  const background = ui.locator("#edge-caption-background");
  const captionBox = ui.locator('[data-edge-id="edge:link"] [data-edge-caption-box]');
  const viewPosition = ui.locator("#connection-label-position");
  const position = ui.locator('[data-inspector-section="Caption"] #edge-caption-position-mode');
  const expectAppearanceHidden = async () => {
    assert.equal(await align.boundingBox(), null);
    assert.equal(await background.boundingBox(), null);
  };
  const presets = ["Auto", "Auto horizontal", "Auto follow", "Auto follow with background"];
  assert.deepEqual(
    await ui
      .locator("#view-connection-settings select")
      .evaluateAll((items) => items.map((item) => item.id)),
    ["connection-routing", "connection-caption", "connection-label-position"],
  );
  assert.deepEqual(await viewPosition.locator("option").allTextContents(), presets);
  const centered = await change(() => viewPosition.selectOption("auto-follow-background"));
  assert.equal(centered.document.views.main?.layout?.labelPosition, "auto-follow-background");
  assert.equal(edge(centered).labelAppearance, undefined);
  await settings.click();
  await ui.locator('#inspector-content:not([aria-busy="true"]) #edge-caption-mode').waitFor();
  assert.deepEqual(await position.locator("option").allTextContents(), [
    "View default (Auto follow with background)",
    ...presets,
    "Custom",
  ]);
  assert.equal(await captionBox.count(), 1);
  await expectAppearanceHidden();
  await position.selectOption("custom");
  const left = await align.boundingBox();
  const right = await background.boundingBox();
  assert(left && right);
  assert.equal(left.y, right.y);
  assert(left.x + left.width <= right.x);
  assert.equal(await ui.locator("#edge-caption-offset").inputValue(), "0");
  await change(() => position.selectOption("auto"));
  await expectAppearanceHidden();
  const horizontal = await change(() => position.selectOption("auto-horizontal"));
  assert.deepEqual(edge(horizontal).labelAppearance, { position: "auto-horizontal" });
  await expectAppearanceHidden();
  assert.equal(await align.inputValue(), "horizontal");
  assert.equal(await background.inputValue(), "none");
  assert.equal(await captionBox.count(), 0);
  await change(() => position.selectOption("auto-follow"));
  await expectAppearanceHidden();
  assert.equal(await align.inputValue(), "tangent");
  assert.equal(await captionBox.count(), 0);
  const boxed = await change(() => position.selectOption("auto-follow-background"));
  assert.equal(await captionBox.count(), 1);
  assert.equal(edge(boxed).labelPlacement, undefined);
  await expectAppearanceHidden();
  await position.selectOption("custom");
  assert.equal(await ui.locator("#edge-caption-offset").inputValue(), "0");
  const manual = await change(() => ui.locator("#edge-caption-offset").fill("14"));
  assert.equal(edge(manual).labelPlacement?.offset, 14);
  const restored = await change(() => position.selectOption(""));
  assert.equal(edge(restored).labelPlacement, undefined);
  assert.equal(edge(restored).labelAppearance, undefined);
  await expectAppearanceHidden();
  check("Alignment and Background share a row only when caption position is Custom");
  await settings.click();
  const follow = await change(() => viewPosition.selectOption("auto-follow"));
  assert.equal(follow.document.views.main?.layout?.labelPosition, "auto-follow");
  assert.equal(await captionBox.count(), 0);
  await change(() => viewPosition.selectOption("auto-horizontal"));
  const automatic = await change(() => viewPosition.selectOption("auto"));
  assert.equal(automatic.document.views.main?.layout?.labelPosition, undefined);
  check("View and inspector position presets follow the edge and seed a zero curve offset");
  await change(() => viewPosition.selectOption("auto-follow-background"));
  const typeDefault = await change(() => ui.locator("#connection-caption").selectOption("type"));
  assert.equal(typeDefault.document.views.main?.layout?.caption, "type");
  await settings.click();
  await ui.locator('#inspector-content:not([aria-busy="true"]) #edge-caption-mode').waitFor();
  await position.selectOption("custom");
  assert.deepEqual(await align.locator("option").allTextContents(), [
    "View default (Follow edge)",
    "Horizontal",
    "Follow edge",
  ]);
  assert.deepEqual(await background.locator("option").allTextContents(), [
    "View default (White box)",
    "None",
    "White box",
  ]);
  assert.equal(await align.inputValue(), "");
  assert.equal(await background.inputValue(), "");
  assert.equal(await captionBox.count(), 1);
  await change(() => align.selectOption("horizontal"));
  await change(() => background.selectOption("none"));
  assert.equal(await captionBox.count(), 0);
  const custom = await change(() => mode.selectOption("label"));
  assert.deepEqual(edge(custom).labelAppearance, {
    alignment: "horizontal",
    background: "none",
    mode: "label",
  });
  await settings.click();
  await ui.locator("#toggle-connection-reset").click();
  const allDefaults = await change(() => ui.locator("#reset-all-edge-defaults").click());
  assert.equal(edge(allDefaults).routing, undefined);
  assert.equal(edge(allDefaults).labelAppearance, undefined);
  assert.deepEqual(edge(allDefaults).routingPoints, edge(custom).routingPoints);
  assert.deepEqual(allDefaults.document.relationships, custom.document.relationships);
  assert.equal(await captionBox.count(), 1);
  await settings.click();
  await undo(custom);
  await ui.waitForFunction(
    () => document.querySelector<HTMLSelectElement>("#edge-caption-background")?.value === "none",
  );
  await position.selectOption("custom");
  await change(() => align.selectOption(""));
  await change(() => background.selectOption(""));
  const inheritedStyles = await change(() => mode.selectOption(""));
  assert.deepEqual(edge(inheritedStyles), edge(typeDefault));
  assert.equal(await captionBox.count(), 1);
  check(
    "Label alignment and background inherit independently; one reset and Undo cover all defaults",
  );
  assert.deepEqual(await mode.locator("option").allTextContents(), [
    "View default (Type)",
    "None",
    "Label",
    "Type",
  ]);
  const displayed = ui.locator('[data-edge-id="edge:link"] [data-route-label="caption"]');
  const typeLabel = service
    .getModelProfile(typeDefault.document)
    .edgeTypes.find((type) => type.id === "association")?.label;
  assert(typeLabel);
  assert.equal(await displayed.textContent(), typeLabel);
  await change(() => mode.selectOption("label"));
  assert.equal(await displayed.textContent(), "Original relation");
  const explicit = await change(() => mode.selectOption("type"));
  assert.equal(edge(explicit).labelAppearance?.mode, "type");
  assert.equal(await displayed.textContent(), typeLabel);
  const hidden = await change(() => mode.selectOption("hidden"));
  assert.equal(edge(hidden).labelAppearance?.mode, "hidden");
  assert.equal(await displayed.count(), 0);
  assert.deepEqual(hidden.document.relationships, typeDefault.document.relationships);
  await ui.reload();
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await saved();
  await chooseEdge();
  assert.equal(await mode.inputValue(), "hidden");
  await settings.click();
  await ui.locator("#toggle-connection-reset").click();
  const shapes = await change(() => ui.locator("#reset-view-edges").click());
  assert.equal(edge(shapes).routing, undefined);
  assert.equal(edge(shapes).labelAppearance?.mode, "hidden");
  await ui.locator("#toggle-connection-reset").click();
  const labels = await change(() => ui.locator("#reset-view-edge-labels").click());
  assert.equal(edge(labels).labelAppearance, undefined);
  assert.deepEqual(edge(labels).routingPoints, edge(beforeEdge).routingPoints);
  assert.equal(edge(labels).routing, undefined);
  await settings.click();
  await undo(shapes);
  await undo(hidden);
  await ui.waitForFunction(
    () => document.querySelector<HTMLSelectElement>("#edge-caption-mode")?.value === "hidden",
  );
  const inherited = await change(() => mode.selectOption(""));
  assert.deepEqual(edge(inherited), edge(typeDefault));
  assert.equal(await displayed.textContent(), typeLabel);
  await settings.click();
  const fallback = await change(() => ui.locator("#connection-caption").selectOption(""));
  assert.equal(fallback.document.views.main?.layout?.caption, undefined);
  await settings.click();
  assert.equal(await displayed.textContent(), "Original relation");
  check("Caption overrides survive reload; independent resets and Undo keep bends and shared text");

  phase = "rapid edge shape and text changes";
  await ui.locator("#edge-routing").selectOption("orthogonal-rounded");
  await ui.locator("#edge-routing").selectOption("polyline");
  await ui.locator("#edge-routing").selectOption("");
  await ui.locator("#relationship-label").fill("Updated relation");
  await until(async () => {
    const current = await model();
    return (
      current.document.views.main?.edges.link?.routing === undefined &&
      current.document.relationships.link?.label === "Updated relation"
    );
  }, "The final relationship selection and text did not autosave.");
  await saved();
  assert.deepEqual(
    (await model()).document.views.main?.edges.link?.routingPoints,
    beforeEdge.document.views.main?.edges.link?.routingPoints,
  );
  assert.equal((await model()).document.views.main?.edges.link?.routeMode, "manual");
  assert.equal(await ui.locator("#edge-routing").inputValue(), "");
  await assertNoSave();
  check(
    "Rapid checkbox and shape changes persist their final values; inherited shape keeps existing manual bends",
  );

  phase = "failed autosave draft recovery";
  await chooseNode("c");
  const beforeFailure = await model();
  intercept = "reject";
  await ui.locator("#entity-label").fill("Retained after rejection");
  await until(async () => expectedRejection, "The deliberate failed save was not attempted.");
  await ui
    .locator("#inspector-content")
    .getByText(/not saved|could not save|retry/i)
    .first()
    .waitFor();
  assert.equal(
    (await model()).document.entities.c?.label,
    beforeFailure.document.entities.c?.label,
  );
  assert.equal(await ui.locator("#entity-label").inputValue(), "Retained after rejection");
  assert(await ui.locator("#entity-label").isEditable(), "A failed draft remains editable.");
  await screenshot("retained-error");
  const retry = ui.locator("#inspector-content").getByRole("button", { name: /retry/i });
  if (await retry.count()) {
    await retry.first().click();
    await expectLabel("c", "Retained after rejection");
  } else {
    await ui.locator("#entity-label").fill("Recovered retained draft");
    await expectLabel("c", "Recovered retained draft");
  }
  await assertNoSave();
  check(
    "A rejected save keeps its visible editable draft and can recover without losing the user’s text",
  );

  phase = "reload confirms autosaved state";
  const completed = await model();
  await ui.reload();
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await saved();
  await chooseNode("c");
  assert.equal(
    await ui.locator("#entity-label").inputValue(),
    completed.document.entities.c?.label,
  );
  assert.deepEqual(await model(), completed);
  await screenshot("autosave-complete");
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await Promise.all(
    ["failure.json", "failure.png"].map((name) => rm(path.join(artifacts, name), { force: true })),
  );
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, checks, writes: posts.length, errors, cspViolations }, null, 2),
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
        posts,
        errors,
        cspViolations,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  releaseWrite?.();
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
