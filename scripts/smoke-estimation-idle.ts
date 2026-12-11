/** Real-browser cancellation, inactivity and external-update checks. Build the editor first. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type Route } from "playwright-core";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import { startServer } from "#diagram/server/api.js";

type FetchRecord = { path: string; aborted: boolean; complete: boolean };
type SmokeWindow = Window & {
  idleSmoke: {
    reads: FetchRecord[];
    activity?: number;
    nodes: Map<string, Element>;
    palette?: Element;
  };
};
const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts = path.join(repository, ".tmp/estimation-idle-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "estimation-idle-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const observations: Record<string, unknown> = {};

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let snapshot = await service.createModel({
    id: "estimation-idle",
    name: "Idle work verification",
    profileId: "estimation",
  });
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: estimationExampleOperations(service.getModelProfile(snapshot.document)),
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() !== "error") return;
    // This isolated diagram server has no agent host; its optional config probe returns 404.
    if (message.location().url === `${app?.url}/api/agent/config` && message.text().includes("404"))
      return;
    errors.push(message.text());
  });
  await ui.addInitScript(() => {
    const state: SmokeWindow["idleSmoke"] = { reads: [], nodes: new Map() };
    (window as unknown as SmokeWindow).idleSmoke = state;
    const fetch = window.fetch.bind(window);
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const record: FetchRecord = { path: url.pathname, aborted: false, complete: false };
      if (url.pathname.startsWith("/api/")) state.reads.push(record);
      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      signal?.addEventListener(
        "abort",
        () => {
          record.aborted = true;
        },
        { once: true },
      );
      try {
        return await fetch(input, init);
      } finally {
        record.complete = true;
      }
    }) as typeof window.fetch;
  });
  const root = ui.locator('[data-estimation-id="release"]');
  const currentLabel = () => root.locator(".estimation-node-label").textContent();
  const settle = async () => {
    await ui.waitForFunction(
      () => document.querySelector("#inspector-content")?.getAttribute("aria-busy") !== "true",
    );
    await ui.waitForTimeout(350);
  };
  const startActivity = () =>
    ui.evaluate(() => {
      const state = (window as unknown as SmokeWindow).idleSmoke;
      state.activity = window.setInterval(() => window.dispatchEvent(new Event("input")), 40);
      window.dispatchEvent(new Event("input"));
    });
  const stopActivity = () =>
    ui.evaluate(() => {
      const state = (window as unknown as SmokeWindow).idleSmoke;
      window.clearInterval(state.activity);
      delete state.activity;
    });
  const rename = async (label: string) => {
    snapshot = await service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [{ kind: "updateEntity", entityId: "release", label }],
    });
  };
  const modelReads = () =>
    ui.evaluate(() =>
      (window as unknown as SmokeWindow).idleSmoke.reads.filter(
        (read) => read.path === "/api/models/estimation-idle",
      ),
    );

  await ui.goto(`${app.url}/?model=estimation-idle&view=main`);
  await root.waitFor();
  await settle();
  const original = await currentLabel();
  await ui.evaluate(() => {
    const state = (window as unknown as SmokeWindow).idleSmoke;
    state.reads = [];
    for (const node of document.querySelectorAll<HTMLElement>("[data-estimation-id]")) {
      if (node.dataset.estimationId) state.nodes.set(node.dataset.estimationId, node);
    }
    const palette = document.querySelector("#palette input[type=search]");
    if (palette) state.palette = palette;
  });

  phase = "secondary panels wait for inactivity";
  await ui.locator('[data-estimation-id="define"]').click();
  await startActivity();
  await ui.waitForTimeout(450);
  // Current policy (see markInspectorPending in main.ts): a selection change
  // renders synchronously, and background reconciliation of the same object
  // never disables its form. The panel therefore stays editable while busy;
  // only the canvas/inspector refresh waits for inactivity.
  assert.equal(
    await ui.locator("#inspector-content").evaluate((element) => (element as HTMLElement).inert),
    false,
    "Inspector must stay editable while activity defers background refresh.",
  );
  const defineLabel = ui.locator('[data-estimation-id="define"] .estimation-node-label');
  const originalDefineLabel = await defineLabel.textContent();
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: [{ kind: "updateEntity", entityId: "define", label: "Define renamed externally" }],
  });
  await ui.waitForTimeout(450);
  assert.equal(
    await defineLabel.textContent(),
    originalDefineLabel,
    "Canvas must not publish the external rename while the user is active.",
  );
  assert.equal(
    await ui.locator("#inspector-content").evaluate((element) => (element as HTMLElement).inert),
    false,
  );
  await stopActivity();
  await defineLabel.filter({ hasText: "Define renamed externally" }).waitFor();
  await settle();
  assert.equal(
    await ui.locator("#inspector-content").evaluate((element) => (element as HTMLElement).inert),
    false,
  );
  observations.inactivity =
    "Inspector stays editable while activity defers background refresh; the external rename publishes after quiet.";

  phase = "external changes coalesce while the user is active";
  // Recapture references settled by phase 1 (selection/tool changes may
  // legitimately rebuild the palette); phase 2 measures retention across
  // the deferred background refresh itself.
  await ui.evaluate(() => {
    const state = (window as unknown as SmokeWindow).idleSmoke;
    state.reads = [];
    const palette = document.querySelector("#palette input[type=search]");
    if (palette) state.palette = palette;
  });
  await startActivity();
  await rename("Remote change one");
  await rename("Remote change two");
  await ui.waitForTimeout(450);
  assert.equal(await currentLabel(), original);
  assert.equal((await modelReads()).length, 0);
  await stopActivity();
  await root.locator(".estimation-node-label").filter({ hasText: "Remote change two" }).waitFor();
  await settle();
  assert.equal((await modelReads()).length, 1, "Two events should share one background read.");
  const retained = await ui.evaluate(() => {
    const state = (window as unknown as SmokeWindow).idleSmoke;
    return {
      nodes: [...state.nodes].filter(
        ([id, node]) => document.querySelector(`[data-estimation-id="${id}"]`) === node,
      ).length,
      palette: state.palette === document.querySelector("#palette input[type=search]"),
    };
  });
  assert.equal(retained.nodes, 35);
  assert.equal(retained.palette, true);
  observations.externalChanges = { reads: 1, retained };

  phase = "input aborts an in-flight read and stale responses cannot publish";
  let held: Route | undefined;
  let heldBody = "";
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let intercepted = false;
  await ui.route("**/api/models/estimation-idle", async (route) => {
    if (intercepted) {
      await route.continue();
      return;
    }
    intercepted = true;
    const response = await route.fetch();
    heldBody = await response.text();
    held = route;
    await gate;
    await route.fulfill({ response, body: heldBody }).catch(() => undefined);
  });
  await rename("Obsolete delayed response");
  const holdDeadline = Date.now() + 10_000;
  while (!held && Date.now() < holdDeadline) await ui.waitForTimeout(20);
  assert(held, "The external refresh should start after inactivity.");
  await startActivity();
  await rename("Latest external change");
  release?.();
  await ui.waitForTimeout(350);
  assert.equal(await currentLabel(), "Remote change two");
  assert(
    (await modelReads()).some((read) => read.aborted),
    "User input must abort the background fetch.",
  );
  await stopActivity();
  await root
    .locator(".estimation-node-label")
    .filter({ hasText: "Latest external change" })
    .waitFor();
  await settle();
  observations.cancellation = { reads: await modelReads(), finalLabel: await currentLabel() };
  await ui.unroute("**/api/models/estimation-idle");

  phase = "semantic history and stale palette actions remain safe before panel refresh";
  await ui.locator('[data-estimation-id="define"]').dblclick();
  const inline = ui.locator(".estimation-inline");
  const originalSectionTitle = await inline.getByLabel("Node title", { exact: true }).inputValue();
  await inline.getByLabel("Node title", { exact: true }).fill("Local section edit");
  await inline.getByRole("button", { name: "Save", exact: true }).click();
  await inline.waitFor({ state: "hidden" });
  await ui.waitForFunction(
    () => !(document.getElementById("undo-edit") as HTMLButtonElement).disabled,
  );
  snapshot = await service.getModel(snapshot.document.id);
  const profile = service.getModelProfile(snapshot.document);
  const noteType = profile.nodeTypes.find(
    (type) =>
      (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === "note",
  );
  assert(noteType);
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: [
      {
        kind: "createEntity",
        entity: {
          id: "stale-choice",
          type: noteType.id,
          label: "Earlier palette choice",
          properties: {},
        },
      },
    ],
  });
  await ui.waitForFunction(
    (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
    snapshot.document.revision,
  );
  // Current policy: history observes the authoritative snapshot immediately
  // (renderEditorChrome), but in optimistic mode the entry is preserved
  // across unrelated external changes. replayLocal replays only this
  // transition's touched fields (historyTransitionTarget) and fails safely
  // if the same field changed elsewhere, so Undo stays enabled here.
  assert.equal(
    await ui.locator("#undo-edit").isDisabled(),
    false,
    "Undo must survive an unrelated external change in optimistic history.",
  );
  await ui.locator('#existing-entity option[value="stale-choice"]').waitFor({ state: "attached" });
  await ui.locator("#undo-edit").click();
  await ui.waitForFunction(
    (title) =>
      document
        .querySelector('[data-estimation-id="define"] .estimation-node-label')
        ?.textContent?.includes(title),
    originalSectionTitle,
  );
  assert(
    (await service.getModel(snapshot.document.id)).document.entities["stale-choice"],
    "Undo of the local edit must preserve the unrelated external entity.",
  );
  snapshot = await service.getModel(snapshot.document.id);
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: [{ kind: "deleteEntity", entityId: "stale-choice" }],
  });
  await ui.waitForFunction(
    (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
    snapshot.document.revision,
  );
  await ui.locator("#existing-entity").selectOption("stale-choice");
  await ui.getByRole("button", { name: "Add to this view", exact: true }).click();
  assert.equal(
    (await service.getModel(snapshot.document.id)).checksum,
    snapshot.checksum,
    "A deleted palette choice must not submit another change.",
  );
  assert.equal(await ui.locator('#existing-entity option[value="stale-choice"]').count(), 0);
  observations.staleActions =
    "History observes the authoritative snapshot immediately and preserves the local transition across unrelated external changes; a stale palette choice is safely discarded.";

  phase = "reload and ordinary graph view remain functional";
  await ui.reload();
  await root
    .locator(".estimation-node-label")
    .filter({ hasText: "Latest external change" })
    .waitFor();
  await ui.locator('.view-item[data-view-id="graph"]').click();
  await ui.waitForFunction(
    () => !!document.querySelector(".sprotty-graph") && !document.querySelector(".estimation-tree"),
  );
  await ui.locator("#view-menu > summary").click();
  // The control now lives in the collapsed "Display & grid" section.
  await ui.locator('#view-menu summary:has-text("Display & grid")').click();
  await ui.locator("#show-existing-links").waitFor({ state: "visible" });
  assert.deepEqual(errors, []);
  observations.status = "passed";
  await writeFile(path.join(artifacts, "result.json"), JSON.stringify(observations, null, 2));
  console.log(JSON.stringify({ status: "passed", artifacts, checks: Object.keys(observations) }));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, observations }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
