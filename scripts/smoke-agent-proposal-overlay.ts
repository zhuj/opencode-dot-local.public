/** Browser verification of the production read-only proposal layer and review entry point. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import type { AgentProposal } from "#diagram/agent/contracts.js";
import type { AgentProposalOverlay } from "#diagram/agent/proposal-overlay-contracts.js";

const root = path.resolve(import.meta.dir, "..");
const temporary = path.join(root, ".tmp/agent-proposal-overlay");
await mkdir(temporary, { recursive: true });
const now = new Date().toISOString();
const proposal: AgentProposal = {
  id: "proposal",
  kind: "prepared",
  modelId: "model",
  changeSetId: "prepared",
  reviewDigest: "a".repeat(64),
  state: "outdated",
  version: 2,
  createdAt: now,
  updatedAt: now,
  prepared: {
    id: "prepared",
    modelId: "model",
    workspaceId: "b".repeat(64),
    expectedRevision: 1,
    expectedChecksum: "c".repeat(64),
    proposedRevision: 2,
    proposedChecksum: "d".repeat(64),
    operationsDigest: "e".repeat(64),
    validationDigest: "f".repeat(64),
    createdAt: now,
    expiresAt: now,
    summary: {
      operationCount: 1,
      operationKinds: [{ kind: "updateEntity", count: 1 }],
      totalChanges: 1,
      changes: [{ kind: "entity", action: "update", id: "entity", label: "Changed object" }],
      omittedChanges: 0,
    },
  },
};
const before = {
  id: "first",
  sourceId: "entity",
  label: "<img src=x onerror=alert(1)>",
  x: 50,
  y: 80,
  width: 190,
  height: 75,
};
const after = { ...before, label: "Proposed component", x: 300, y: 200 };
const removed = {
  id: "removed",
  sourceId: "removed-source",
  label: "Removed occurrence",
  x: 360,
  y: 50,
  width: 180,
  height: 65,
};
const added = {
  id: "added",
  sourceId: "added-source",
  label: "New occurrence",
  x: 650,
  y: 160,
  width: 160,
  height: 60,
};
const overlay: AgentProposalOverlay = {
  proposalId: proposal.id,
  modelId: proposal.modelId,
  changeSetId: proposal.changeSetId,
  state: "outdated",
  reviewDigest: proposal.reviewDigest,
  currentSource: { revision: 9, checksum: "9".repeat(64), observedAt: now },
  capture: {
    version: 1,
    status: "ready",
    capturedAt: now,
    baseRevision: 1,
    baseChecksum: proposal.prepared.expectedChecksum,
    proposedRevision: 2,
    proposedChecksum: proposal.prepared.proposedChecksum,
    operationsDigest: proposal.prepared.operationsDigest,
    totalAffectedViews: 3,
    omittedViews: 0,
    notices: ["This capture uses historical source geometry."],
    views: [
      {
        id: "first-view",
        name: "First view",
        action: "changed",
        changedNodes: 3,
        changedEdges: 0,
        hiddenChanges: 0,
        settingsChanged: false,
        scene: {
          nodes: [before, removed],
          edges: [],
          omittedNodes: 0,
          omittedEdges: 0,
          omittedChanges: 0,
          changes: [
            {
              kind: "node",
              id: before.id,
              action: "changed",
              before,
              after,
              fields: ["occurrence", "source"],
            },
            { kind: "node", id: removed.id, action: "removed", before: removed, fields: [] },
            { kind: "node", id: added.id, action: "added", after: added, fields: [] },
          ],
        },
      },
      {
        id: "second-view",
        name: "Second view",
        action: "changed",
        changedNodes: 1,
        changedEdges: 0,
        hiddenChanges: 0,
        settingsChanged: false,
        scene: {
          nodes: [{ ...before, id: "other-occurrence" }],
          edges: [],
          omittedNodes: 0,
          omittedEdges: 0,
          omittedChanges: 0,
          changes: [
            {
              kind: "node",
              id: "other-occurrence",
              action: "changed",
              before: { ...before, id: "other-occurrence" },
              after: { ...after, id: "other-occurrence" },
              fields: ["source"],
            },
          ],
        },
      },
      {
        id: "omitted-view",
        name: "Budgeted view",
        action: "changed",
        changedNodes: 500,
        changedEdges: 0,
        hiddenChanges: 0,
        settingsChanged: false,
      },
    ],
  },
};
const entry = path.join(temporary, "entry.ts");
const editorShell = (await readFile(path.join(root, "src/diagrams/client/index.html"), "utf8"))
  .match(/<body>([\s\S]*?)<\/body>/)?.[1]
  ?.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
assert.ok(editorShell, "The production editor shell supplies its required controls.");
await writeFile(
  entry,
  `
import 'reflect-metadata';
import {createAgentProposalOverlay} from '${path.join(root, "src/diagrams/client/agent-proposal-overlay.ts")}';
import {createAgentProposalsUI} from '${path.join(root, "src/diagrams/client/agent-proposals-ui.ts")}';
import {EditorUI} from '${path.join(root, "src/diagrams/client/editor-ui.ts")}';
import {installCanvasGestures} from '${path.join(root, "src/diagrams/client/canvas-gesture.ts")}';
const proposal = ${JSON.stringify(proposal)};
const overlay = ${JSON.stringify(overlay)};
const calls = []; window.fixtureCalls = calls;
const host = document.querySelector('#canvas');
const toolbar = document.querySelector('#editing-toolbar'); toolbar.hidden = false;
host.before(toolbar);
const mount = document.querySelector('#canvas-host'); host.append(mount);
mount.innerHTML = '<svg class="sprotty-graph" tabindex="0" viewBox="0 0 800 500"><g/></svg>';
// Use the production capture listeners. The command sinks are spies so a failure
// identifies a routed editing action without mutating a separate fixture model.
const commands = []; window.fixtureCommands = commands;
const gesture = installCanvasGestures({
  mount, modelId: 'live-model', viewId: 'live-view', profile: {id:'fixture',version:'1',nodeTypes:[],edgeTypes:[]},
  router: {}, dispatch: async () => {}, dispatchGeometry: async () => {}, model: () => [], get: () => undefined,
  selected: () => [], version: () => ({revision:1,checksum:'live'}), viewType: () => undefined,
  viewport: () => undefined, paletteActive: () => false, readOnly: () => false,
  autoConnection: async () => false, report: message => {throw new Error(message);}
});
const editor = new EditorUI({
  idleWork: {schedule: () => {}, cancel: () => {}, dispose: () => {}},
  snapshot: () => undefined, profile: () => undefined, viewId: () => 'live-view', selection: () => ['node:fixture'],
  canvas: () => gesture, ready: () => true, notify: () => {}, report: error => {throw error;}
});
Object.assign(editor, {keys: () => ['node:fixture'], nodes: () => [{}], edges: () => [{}], clipboard: {}});
for (const command of ['duplicate','cut','paste','reverse','remove','nudge','editLabel','replay','selectAll','selectSimilar'])
  editor[command] = (...args) => {commands.push({command,args});};
document.querySelector('#undo-edit').disabled = false;
document.querySelector('#redo-edit').disabled = false;
window.fixtureGesture = {start: () => gesture.startAutoConnect(), state: () => gesture.gestureState()};
const layer = createAgentProposalOverlay({host: document.querySelector('#canvas'), report: error => {throw error;}});
window.fixtureNavigate = () => layer.clear();
window.fixtureOverlayGeneration = () => layer.generation;
let overlayDelay, releaseOverlay;
window.fixtureDelayOverlay = () => {overlayDelay = new Promise(resolve => {releaseOverlay = resolve;});};
window.fixtureReleaseOverlay = () => releaseOverlay?.();
window.fixtureClearOnReviewClose = () => document.querySelector('.agent-proposal-dialog').addEventListener('close', () => layer.clear(), {once:true});
const ui = createAgentProposalsUI({
  request: async (url, body) => {calls.push({url, body}); if (url.endsWith('/overlay')) {
    const delay = overlayDelay; overlayDelay = undefined;
    if (delay) {window.fixtureOverlayWaiting = true; await delay; window.fixtureOverlayWaiting = false;}
    return overlay;
  } return {proposal, details: {changeSet: proposal.prepared,
    operations: [{kind:'updateEntity',entityId:'entity',label:'Proposed component'}], page: {offset:0,total:1,nextOffset:null}}};},
  records: () => [proposal], namespace: () => 'overlay-smoke', refresh: async () => {}, navigate: () => {}, report: error => {throw error;}, announce: () => {},
  showProposalOverlay: value => layer.show(value), overlayGeneration: () => layer.generation
});
document.querySelector('#open-review').addEventListener('click', () => ui.inspect(proposal.id));
`,
);
const built = await Bun.build({
  entrypoints: [entry],
  outdir: temporary,
  naming: "bundle.[ext]",
  target: "browser",
  // This fixture exercises keyboard ownership, not GLSP rendering. Its minimal
  // canvas uses the page styles below and does not load third-party stylesheets.
  plugins: [
    {
      name: "keyboard-fixture-styles",
      setup(build) {
        build.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "css" }));
      },
    },
  ],
});
assert.ok(built.success, String(built.logs));
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Proposal overlay smoke</title>
<style>body{font:14px system-ui;margin:12px}#canvas{position:relative;width:960px;height:650px;border:1px solid #ccd3df}button,select{font:inherit;padding:5px}dialog{max-width:850px;max-height:85vh;overflow:auto}.agent-card-actions{display:flex;gap:8px}.agent-proposal-detail pre{white-space:pre-wrap}#editing-toolbar>:not(.history-tools){display:none}#canvas-host>svg{position:absolute;inset:40px 0 0;width:100%;height:calc(100% - 40px)}</style></head>
<body><button id="open-review">Open review</button><div id="canvas"><button id="canvas-edit">Canvas editing action</button><button id="previously-inert" inert>Already inactive</button></div><div id="editor-fixture" hidden>${editorShell}</div><script type="module" src="/bundle.js"></script></body></html>`;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    return new URL(request.url).pathname === "/bundle.js"
      ? new Response(Bun.file(path.join(temporary, "bundle.js")), {
          headers: { "Content-Type": "text/javascript" },
        })
      : new Response(html, { headers: { "Content-Type": "text/html" } });
  },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.port}`);
  const commands = () =>
    page.evaluate(
      () =>
        (window as unknown as { fixtureCommands: Array<{ command: string; args: unknown[] }> })
          .fixtureCommands,
    );
  await page.locator("#canvas-host svg.sprotty-graph").focus();
  await page.keyboard.press("Control+d");
  assert.deepEqual(await commands(), [{ command: "duplicate", args: [] }]);
  await page.evaluate(() => {
    (window as unknown as { fixtureCommands: unknown[] }).fixtureCommands.length = 0;
  });
  await page.getByRole("button", { name: "Open review", exact: true }).click();
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).click();
  const layer = page.getByRole("region", { name: "Captured proposal preview" });
  await layer.waitFor({ state: "visible" });
  assert.equal(
    await page.locator("#canvas-edit").evaluate((element) => (element as HTMLElement).inert),
    true,
    "Keyboard interaction cannot reach the editing canvas behind the historical layer.",
  );
  assert.equal(
    await page.locator("#editing-toolbar").evaluate((element) => (element as HTMLElement).inert),
    true,
    "The production editing toolbar is outside the canvas and must also be inert.",
  );
  const editingShortcuts = [
    { key: "d", ctrlKey: true },
    { key: "x", ctrlKey: true },
    { key: "v", ctrlKey: true },
    { key: "z", ctrlKey: true },
    { key: "z", ctrlKey: true, shiftKey: true },
    { key: "y", ctrlKey: true },
    { key: "r", ctrlKey: true },
    { key: "d", metaKey: true },
    { key: "Delete" },
    { key: "F2" },
    { key: "ArrowRight" },
  ];
  for (const shortcut of editingShortcuts) await layer.dispatchEvent("keydown", shortcut);
  await page.getByRole("button", { name: "Open review", exact: true }).focus();
  for (const shortcut of editingShortcuts)
    await page.locator("#open-review").dispatchEvent("keydown", shortcut);
  const undoBounds = await page.locator("#undo-edit").boundingBox();
  assert.ok(undoBounds);
  await page.mouse.click(undoBounds.x + undoBounds.width / 2, undoBounds.y + undoBounds.height / 2);
  assert.deepEqual(
    await commands(),
    [],
    "Production editor shortcuts and toolbar clicks cannot edit while a captured preview is active, even after focus leaves it.",
  );
  await layer.getByRole("button", { name: "Close preview", exact: true }).focus();
  assert.match(
    (await layer.getByRole("status").textContent()) ?? "",
    /revision 9 and differs from this capture/,
  );
  assert.match((await layer.textContent()) ?? "", /− Removed/);
  assert.match((await layer.textContent()) ?? "", /\+ Added/);
  assert.match((await layer.textContent()) ?? "", /Δ Proposed/);
  assert.equal(
    await page.locator("img").count(),
    0,
    "Captured labels cannot create HTML elements.",
  );
  assert.equal(
    await layer.locator('[data-layer="captured-base"] [data-occurrence-id="first"]').count(),
    1,
  );
  assert.equal(
    await layer.locator('[data-layer="proposed-changes"] [data-occurrence-id="first"]').count(),
    2,
    "Both old and proposed geometry stay visible.",
  );
  await page.screenshot({ path: path.join(temporary, "captured-proposal.png") });
  await layer
    .getByRole("combobox", { name: "Affected view in captured proposal" })
    .selectOption("second-view");
  assert.equal(
    await layer
      .locator('[data-layer="captured-base"] [data-occurrence-id="other-occurrence"]')
      .count(),
    1,
  );
  await layer
    .getByRole("combobox", { name: "Affected view in captured proposal" })
    .selectOption("omitted-view");
  assert.match((await layer.textContent()) ?? "", /exceeds the retained capture budget/);
  await page.getByRole("button", { name: "Open review", exact: true }).click();
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  assert.equal(
    await layer.count(),
    1,
    "A foreground review dialog owns Escape before the preview.",
  );
  await page.keyboard.press("Escape");
  assert.equal(await layer.count(), 0);
  assert.equal(
    await page.locator("#canvas-edit").evaluate((element) => (element as HTMLElement).inert),
    false,
  );
  assert.equal(
    await page.locator("#editing-toolbar").evaluate((element) => (element as HTMLElement).inert),
    false,
  );
  assert.equal(
    await page.locator("#previously-inert").evaluate((element) => (element as HTMLElement).inert),
    true,
    "Closing restores each control's original inert state.",
  );
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "open-review",
    "Close restores focus to the review entry point.",
  );
  await page.locator("#canvas-host svg.sprotty-graph").focus();
  await page.keyboard.press("Control+d");
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  assert.deepEqual(await commands(), [
    { command: "duplicate", args: [] },
    { command: "replay", args: ["undo"] },
    { command: "replay", args: ["redo"] },
  ]);
  assert.equal(
    await page.evaluate(() =>
      (window as unknown as { fixtureGesture: { start(): boolean } }).fixtureGesture.start(),
    ),
    true,
  );
  await page.getByRole("button", { name: "Open review", exact: true }).click();
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).click();
  await layer.waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Open review", exact: true }).focus();
  await page.keyboard.press("Escape");
  assert.equal(await layer.count(), 0, "Escape closes the preview even after focus leaves it.");
  const gestureState = () =>
    page.evaluate(() =>
      (window as unknown as { fixtureGesture: { state(): string } }).fixtureGesture.state(),
    );
  assert.equal(
    await gestureState(),
    "auto-source",
    "The hidden live canvas cannot consume the preview's Escape.",
  );
  await page.keyboard.press("Escape");
  assert.equal(await gestureState(), "idle", "Normal gesture cancellation resumes after close.");
  await page.getByRole("button", { name: "Open review", exact: true }).click();
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).click();
  await layer.waitFor({ state: "visible" });
  await page.evaluate(() => (window as unknown as { fixtureNavigate(): void }).fixtureNavigate());
  assert.equal(
    await layer.count(),
    0,
    "Navigation can clear the historical layer before replacing the canvas.",
  );
  const overlayGeneration = () =>
    page.evaluate(() =>
      (window as unknown as { fixtureOverlayGeneration(): number }).fixtureOverlayGeneration(),
    );
  const beforeNavigation = await overlayGeneration();
  await page.evaluate(() =>
    (window as unknown as { fixtureDelayOverlay(): void }).fixtureDelayOverlay(),
  );
  await page.getByRole("button", { name: "Open review", exact: true }).click();
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).click();
  await page.waitForFunction(
    () => (window as unknown as { fixtureOverlayWaiting: boolean }).fixtureOverlayWaiting,
  );
  await page.evaluate(() => (window as unknown as { fixtureNavigate(): void }).fixtureNavigate());
  assert.equal(
    await overlayGeneration(),
    beforeNavigation + 1,
    "Navigation invalidates pending preview requests even when no overlay is visible.",
  );
  await page.evaluate(() =>
    (window as unknown as { fixtureReleaseOverlay(): void }).fixtureReleaseOverlay(),
  );
  await page
    .getByRole("status")
    .filter({ hasText: "The editor changed while this preview was loading" })
    .waitFor();
  assert.equal(await layer.count(), 0, "A late preview GET cannot reopen the old canvas capture.");
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).click();
  await layer.waitFor({ state: "visible" });
  await page.evaluate(() => (window as unknown as { fixtureNavigate(): void }).fixtureNavigate());
  await page.getByRole("button", { name: "Open review", exact: true }).click();
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).waitFor();
  await page.evaluate(() =>
    (window as unknown as { fixtureClearOnReviewClose(): void }).fixtureClearOnReviewClose(),
  );
  await page.getByRole("button", { name: "Preview on canvas", exact: true }).click();
  await page.locator(".agent-proposal-dialog").waitFor({ state: "detached" });
  assert.equal(
    await layer.count(),
    0,
    "Navigation during the asynchronous dialog-close handoff also invalidates the capture.",
  );
  const calls = await page.evaluate(
    () =>
      (window as unknown as { fixtureCalls: Array<{ url: string; body?: unknown }> }).fixtureCalls,
  );
  assert.ok(calls.some((call) => call.url.endsWith("/overlay")));
  assert.ok(
    calls.every((call) => call.body === undefined),
    "Opening an overlay only reads; it cannot apply a source mutation.",
  );
  assert.deepEqual(errors, []);
  console.log("Agent proposal overlay browser smoke passed.");
} finally {
  await browser.close();
  server.stop(true);
}
