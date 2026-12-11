/** Delayed real-browser creation, stable-ID reconciliation, draft safety and rejected/unknown outcomes. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type Route } from "playwright-core";
import type { ChangeSet, ModelSnapshot } from "#diagram/contracts.js";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH.");
const artifacts =
  process.env.CREATION_ARTIFACTS ?? path.join(repository, ".tmp/optimistic-creation-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "optimistic-creation-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const pageErrors: string[] = [],
  observations: Record<string, unknown> = {};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function within<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout: ${phase}`)), 15000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let general = await service.createModel({
    id: "general-preview",
    name: "General previews",
    profileId: "mindmap",
  });
  general = await service.apply(general.document.id, {
    expectedRevision: general.document.revision,
    expectedChecksum: general.checksum,
    operations: [
      { kind: "setViewType", viewId: "main", viewTypeId: "general" },
      {
        kind: "createEntity",
        entity: { id: "existing", type: "topic", label: "Existing node", properties: {} },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "existing", entityId: "existing", x: 0, y: 0, width: 172, height: 62 },
      },
    ],
  });
  let estimation = await service.createModel({
    id: "estimation-preview",
    name: "Estimation previews",
    profileId: "estimation",
  });
  estimation = await service.apply(estimation.document.id, {
    expectedRevision: estimation.document.revision,
    expectedChecksum: estimation.checksum,
    operations: estimationExampleOperations(service.getModelProfile(estimation.document)),
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(15000);
  await ui.addInitScript(() => {
    let actionAt = performance.now();
    for (const name of ["pointerdown", "pointerup", "click", "dblclick", "keydown"])
      document.addEventListener(
        name,
        () => {
          actionAt = performance.now();
        },
        true,
      );
    const timings: Record<string, { domMs: number; frameOpportunityMs?: number }> = {};
    Reflect.set(window, "__creationTimings", timings);
    new MutationObserver(() => {
      for (const item of document.querySelectorAll<HTMLElement>('[data-creation-state="saving"]')) {
        const id = item.dataset.creationId ?? item.dataset.estimationId;
        if (!id || timings[id]) continue;
        const start = actionAt;
        const timing: { domMs: number; frameOpportunityMs?: number } = {
          domMs: performance.now() - start,
        };
        timings[id] = timing;
        requestAnimationFrame(() => {
          timing.frameOpportunityMs = performance.now() - start;
        });
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-creation-state"],
    });
  });
  ui.on("pageerror", (error) => pageErrors.push(error.message));
  const posts: ChangeSet[] = [];
  let pendingHttp:
    | {
        seen: ReturnType<typeof deferred<ChangeSet>>;
        release: ReturnType<typeof deferred<"continue" | "reject" | "abort">>;
      }
    | undefined;
  const holdHttp = () => {
    assert(!pendingHttp);
    const hold = {
      seen: deferred<ChangeSet>(),
      release: deferred<"continue" | "reject" | "abort">(),
    };
    pendingHttp = hold;
    return hold;
  };
  await ui.route("**/api/models/*/changes", async (route: Route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as ChangeSet;
    posts.push(body);
    const hold = pendingHttp;
    pendingHttp = undefined;
    if (!hold) return route.continue();
    hold.seen.resolve(body);
    const decision = await hold.release.promise;
    if (decision === "abort") return route.abort("failed");
    if (decision === "reject")
      return route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "VALIDATION",
            message: "Deliberate creation validation rejection.",
            details: [],
          },
        }),
      });
    return route.continue();
  });
  let glspHold:
    | {
        seen: ReturnType<
          typeof deferred<{ args: { clientEntityId: string; clientOccurrenceId: string } }>
        >;
        release: ReturnType<typeof deferred<void>>;
      }
    | undefined;
  let glspDeleteHold:
    | {
        seen: ReturnType<typeof deferred<{ elementIds: string[] }>>;
        release: ReturnType<typeof deferred<void>>;
      }
    | undefined;
  await ui.routeWebSocket("**/glsp", (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const action = JSON.parse(String(message)).params?.action;
      if (action?.kind === "deleteElement" && glspDeleteHold) {
        const hold = glspDeleteHold;
        glspDeleteHold = undefined;
        hold.seen.resolve(action);
        void hold.release.promise.then(() => server.send(message));
        return;
      }
      const hold = action?.kind === "createNode" ? glspHold : undefined;
      if (hold) {
        glspHold = undefined;
        hold.seen.resolve(action);
        void hold.release.promise.then(() => server.send(message));
      } else server.send(message);
    });
    server.onMessage((message) => socket.send(message));
  });
  const waitSaved = async (modelId: string, id: string): Promise<ModelSnapshot> => {
    const deadline = Date.now() + 15000;
    do {
      const next = await service.getModel(modelId);
      if (next.document.entities[id]) return next;
      await Bun.sleep(20);
    } while (Date.now() < deadline);
    throw new Error(`Node did not persist: ${id}`);
  };
  const createId = (body: ChangeSet) => {
    const operation = body.operations.find((operation) => operation.kind === "createEntity");
    assert(operation?.kind === "createEntity");
    return operation.entity.id;
  };
  const blank = async (choice = 0) => {
    const canvas = ui.locator("#canvas-host > .diagram-mount > svg.sprotty-graph");
    const position = await canvas.evaluate((canvas, choice) => {
      const bounds = canvas.getBoundingClientRect(),
        candidates: { x: number; y: number }[] = [];
      for (const y of [130, 240, 370, 510])
        for (const x of [130, 300, 475, 650]) {
          if (x >= bounds.width - 15 || y >= bounds.height - 15) continue;
          const target = document.elementFromPoint(bounds.x + x, bounds.y + y);
          if (
            target &&
            canvas.contains(target) &&
            !target.closest("[data-node-id], [data-edge-id], .creation-preview-layer")
          )
            candidates.push({ x, y });
        }
      return candidates[choice % candidates.length] ?? null;
    }, choice);
    assert(position, "A fresh blank canvas position is required for double-click creation.");
    await canvas.dblclick({ position });
  };

  phase = "General HTTP preview while the write is held";
  await ui.goto(`${app.url}/?model=general-preview&view=main`);
  await ui
    .locator('#canvas-host > .diagram-mount > svg.sprotty-graph [data-entity-id="existing"]')
    .waitFor();
  const http = holdHttp();
  await blank();
  const httpBody = await within(http.seen.promise),
    httpId = createId(httpBody);
  await ui.locator(`[data-creation-id="${httpId}"][data-creation-state="saving"]`).waitFor();
  assert.equal((await service.getModel("general-preview")).checksum, general.checksum);
  assert(
    await ui.locator("#undo-edit").isDisabled(),
    "No optimistic history entry before receipt.",
  );
  assert.match((await ui.locator("#save-state").textContent()) ?? "", /Saving/);
  const zoom = (await ui.locator("#zoom-label").textContent()) ?? "";
  await ui.locator("#zoom-in").click();
  await ui.waitForFunction(
    (previous) => document.querySelector("#zoom-label")?.textContent !== previous,
    zoom,
  );
  await ui.locator("#find-query").fill("User keeps typing");
  await ui
    .locator("#find-query")
    .evaluate((input: HTMLInputElement) => input.setSelectionRange(4, 9));
  await ui.screenshot({ path: path.join(artifacts, "general-pending.png") });
  http.release.resolve("continue");
  const httpSaved = await waitSaved("general-preview", httpId);
  await ui
    .locator(`#canvas-host > .diagram-mount > svg.sprotty-graph [data-entity-id="${httpId}"]`)
    .waitFor();
  await ui.locator(`[data-creation-id="${httpId}"]`).waitFor({ state: "detached" });
  assert.deepEqual(
    await ui
      .locator("#find-query")
      .evaluate((input: HTMLInputElement) => [
        input === document.activeElement,
        input.value,
        input.selectionStart,
        input.selectionEnd,
      ]),
    [true, "User keeps typing", 4, 9],
  );
  observations.generalHttp = {
    id: httpId,
    revision: httpSaved.document.revision,
    pendingPreview: true,
    caretPreserved: true,
    timing: await ui.evaluate((id) => Reflect.get(window, "__creationTimings")[id], httpId),
  };
  await ui.locator("#find-query").fill("");

  phase = "General palette GLSP stable ID";
  const glsp = {
    seen: deferred<{ args: { clientEntityId: string; clientOccurrenceId: string } }>(),
    release: deferred<void>(),
  };
  glspHold = glsp;
  await ui.locator('.palette-tool[data-kind="node"][data-type-id="topic"]').click();
  await ui
    .locator("#canvas-host > .diagram-mount > svg.sprotty-graph")
    .click({ position: { x: 300, y: 230 } });
  const action = await within(glsp.seen.promise);
  assert(action.args.clientEntityId);
  assert(action.args.clientOccurrenceId);
  await ui.locator(`[data-creation-id="${action.args.clientEntityId}"]`).waitFor();
  assert.equal((await service.getModel("general-preview")).checksum, httpSaved.checksum);
  glsp.release.resolve();
  const glspSaved = await waitSaved("general-preview", action.args.clientEntityId);
  assert.equal(
    glspSaved.document.views.main?.nodes[action.args.clientOccurrenceId]?.entityId,
    action.args.clientEntityId,
  );
  await ui
    .locator(
      `#canvas-host > .diagram-mount > svg.sprotty-graph [data-node-id="node:${action.args.clientOccurrenceId}"]`,
    )
    .waitFor();
  await ui
    .locator(`[data-creation-id="${action.args.clientEntityId}"]`)
    .waitFor({ state: "detached" });
  observations.generalGlsp = {
    id: action.args.clientEntityId,
    occurrenceId: action.args.clientOccurrenceId,
    sameIdsAfterConfirmation: true,
    timing: await ui.evaluate(
      (id) => Reflect.get(window, "__creationTimings")[id],
      action.args.clientEntityId,
    ),
  };

  phase = "two General previews appear while queued writes retain serial revision guards";
  const queuePosts = posts.length;
  const firstQueued = holdHttp();
  await blank();
  const firstQueuedBody = await within(firstQueued.seen.promise),
    firstQueuedId = createId(firstQueuedBody);
  await ui.locator(`[data-creation-id="${firstQueuedId}"][data-creation-state="saving"]`).waitFor();
  await blank(1);
  await ui.waitForFunction(
    () =>
      document.querySelectorAll('[data-creation-id][data-creation-state="saving"]').length === 2,
  );
  const queuedIds = await ui
    .locator('[data-creation-id][data-creation-state="saving"]')
    .evaluateAll((items) => items.map((item) => item.getAttribute("data-creation-id")));
  const secondQueuedId = queuedIds.find((id) => id !== firstQueuedId);
  assert(secondQueuedId);
  assert.equal(
    posts.length,
    queuePosts + 1,
    "The second visible preview must wait for the first receipt before sending.",
  );
  const whileQueued = await service.getModel("general-preview");
  assert(
    !whileQueued.document.entities[firstQueuedId] && !whileQueued.document.entities[secondQueuedId],
  );
  firstQueued.release.resolve("continue");
  await waitSaved("general-preview", firstQueuedId);
  const queuedSaved = await waitSaved("general-preview", secondQueuedId);
  for (const id of [firstQueuedId, secondQueuedId]) {
    await ui
      .locator(`#canvas-host > .diagram-mount > svg.sprotty-graph [data-entity-id="${id}"]`)
      .waitFor();
    await ui.locator(`[data-creation-id="${id}"]`).waitFor({ state: "detached" });
    assert(queuedSaved.document.entities[id]);
  }
  assert.equal(posts.length, queuePosts + 2);
  assert.equal(posts[queuePosts + 1]?.expectedRevision, firstQueuedBody.expectedRevision + 1);
  observations.generalQueue = {
    twoImmediatePreviews: true,
    secondSendAfterReceipt: true,
    rebasedRevision: true,
    stableCanonicalIds: true,
  };

  phase = "General GLSP Remove from view hides immediately and preserves the canonical entity";
  await ui
    .locator(
      `#canvas-host > .diagram-mount > svg.sprotty-graph [data-node-id="node:${action.args.clientOccurrenceId}"]`,
    )
    .click();
  const removeOccurrence = ui
    .locator("#inspector-content .occurrence-actions")
    .getByRole("button", { name: "Remove from view", exact: true });
  await removeOccurrence.waitFor();
  const glspRemoval = { seen: deferred<{ elementIds: string[] }>(), release: deferred<void>() };
  glspDeleteHold = glspRemoval;
  const beforeRemovalPosts = posts.length;
  await removeOccurrence.click();
  const removeAction = await within(glspRemoval.seen.promise);
  assert.deepEqual(removeAction.elementIds, [`node:${action.args.clientOccurrenceId}`]);
  await ui
    .locator(`#canvas-host [data-node-id="node:${action.args.clientOccurrenceId}"]`)
    .waitFor({ state: "hidden" });
  const beforeRemoval = await service.getModel("general-preview");
  assert(beforeRemoval.document.views.main?.nodes[action.args.clientOccurrenceId]);
  assert(beforeRemoval.document.entities[action.args.clientEntityId]);
  assert.equal(
    posts.length,
    beforeRemovalPosts,
    "The inspector removal uses GLSP, not an HTTP write.",
  );
  glspRemoval.release.resolve();
  await ui
    .locator(`#canvas-host [data-node-id="node:${action.args.clientOccurrenceId}"]`)
    .waitFor({ state: "detached" });
  const afterRemoval = await service.getModel("general-preview");
  assert(!afterRemoval.document.views.main?.nodes[action.args.clientOccurrenceId]);
  assert(afterRemoval.document.entities[action.args.clientEntityId]);
  observations.generalGlspRemoval = {
    immediateHide: true,
    occurrenceOnly: true,
    canonicalEntityPreserved: true,
  };

  phase = "deferred inspector disclosures";
  await ui
    .locator('#canvas-host > .diagram-mount > svg.sprotty-graph [data-node-id="node:existing"]')
    .click();
  for (const selector of [".usage-views", ".object-connections"]) {
    const details = ui.locator(`#inspector-content ${selector}`);
    await details.waitFor();
    assert.equal(await details.getAttribute("open"), null);
    await details.locator("summary").click();
    await ui.waitForFunction((selector) => {
      const item = document.querySelector(`#inspector-content ${selector}`);
      return !!item && !item.textContent?.includes("Loading");
    }, selector);
    await details.locator("summary").click();
    assert.equal(await details.getAttribute("open"), null);
  }
  phase = "estimation node and edge exist before confirmation, preserving inline input";
  await ui.goto(`${app.url}/?model=estimation-preview&view=main`);
  await ui.locator('[data-estimation-id="release"]').waitFor();
  await ui.getByRole("button", { name: "Outline", exact: true }).click();
  await ui.locator('[data-estimation-id="scope-analysis-role"]').focus();
  const beforeDraftPosts = posts.length;
  await ui.keyboard.press("Insert");
  await ui.locator(".estimation-inline.is-draft").waitFor();
  await ui.locator('[data-estimation-id][data-creation-state="draft"]').waitFor();
  await ui.keyboard.press("Escape");
  await ui
    .locator('[data-estimation-id][data-creation-state="draft"]')
    .waitFor({ state: "detached" });
  assert.equal(posts.length, beforeDraftPosts, "Cancelling an unsent draft must not write.");
  assert.equal((await service.getModel("estimation-preview")).checksum, estimation.checksum);
  await ui.locator('[data-estimation-id="scope-analysis-role"]').focus();
  const treeHold = holdHttp();
  await ui.keyboard.press("Insert");
  const inline = ui.locator(".estimation-inline"),
    title = inline.getByLabel("Node title", { exact: true });
  await ui.locator(".estimation-inline.is-draft").waitFor();
  await title.fill("Submitted estimate");
  for (const [label, value] of [
    ["Optimistic (SP)", "2"],
    ["Most likely (SP)", "3"],
    ["Pessimistic (SP)", "5"],
  ] as const)
    await inline.getByLabel(label, { exact: true }).fill(value);
  assert.equal(posts.length, beforeDraftPosts);
  await ui.keyboard.press("Enter");
  const treeBody = await within(treeHold.seen.promise),
    treeId = createId(treeBody);
  const createdEstimate = treeBody.operations.find(
    (operation) => operation.kind === "createEntity",
  )?.entity;
  assert.equal(createdEstimate?.label, "Submitted estimate");
  assert.deepEqual(createdEstimate?.properties, { optimistic: 2, mostLikely: 3, pessimistic: 5 });
  assert.equal(posts.length, beforeDraftPosts + 1);
  await ui.locator(`[data-estimation-id="${treeId}"][data-creation-state="saving"]`).waitFor();
  assert.equal((await service.getModel("estimation-preview")).checksum, estimation.checksum);
  await ui.locator('[data-estimation-id="define"]').focus();
  await ui.keyboard.press("ArrowDown");
  assert.equal(
    await ui.locator('[data-estimation-id="requirements"]').getAttribute("aria-selected"),
    "true",
    "Arrow navigation works during the request.",
  );
  await title.fill("Immediate estimate");
  await title.focus();
  await title.evaluate((input: HTMLInputElement) => {
    Reflect.set(window, "__creationInput", input);
    input.setSelectionRange(3, 8);
  });
  await ui.screenshot({ path: path.join(artifacts, "estimation-pending.png") });
  treeHold.release.resolve("continue");
  assert.equal(
    (await waitSaved("estimation-preview", treeId)).document.entities[treeId]?.label,
    "Submitted estimate",
  );
  await ui.locator(".estimation-inline.is-creating").waitFor({ state: "detached" });
  assert.deepEqual(
    await title.evaluate((input: HTMLInputElement) => [
      Reflect.get(window, "__creationInput") === input,
      input === document.activeElement,
      input.value,
      input.selectionStart,
      input.selectionEnd,
    ]),
    [true, true, "Immediate estimate", 3, 8],
  );
  assert.equal(await inline.getByLabel("Most likely (SP)", { exact: true }).inputValue(), "3");
  assert.equal(
    await ui.locator('[data-estimation-id="requirements"]').getAttribute("aria-selected"),
    "true",
    "The receipt does not restore an obsolete selection.",
  );
  assert.equal(
    await ui.locator(`[data-estimation-id="${treeId}"]`).getAttribute("data-creation-state"),
    null,
  );
  const editHold = holdHttp();
  await ui.keyboard.press("Enter");
  await within(editHold.seen.promise);
  await title.fill("Typed during save");
  editHold.release.resolve("continue");
  await ui.waitForFunction(() =>
    document.querySelector(".estimation-inline-status")?.textContent?.includes("newer edits"),
  );
  assert.equal(await title.inputValue(), "Typed during save");
  assert.equal(
    (await service.getModel("estimation-preview")).document.entities[treeId]?.label,
    "Immediate estimate",
  );
  await inline.getByRole("button", { name: "Save", exact: true }).click();
  await inline.waitFor({ state: "detached" });
  assert.equal(
    (await service.getModel("estimation-preview")).document.entities[treeId]?.label,
    "Typed during save",
  );
  observations.estimation = {
    id: treeId,
    pendingPreview: true,
    canonicalUnchangedWhileHeld: true,
    inlineDomAndCaretPreserved: true,
    typingDuringSaveRetained: true,
    unsentDraftCancellation: true,
    finalTitleAndPointsInCreate: true,
    timing: await ui.evaluate((id) => Reflect.get(window, "__creationTimings")[id], treeId),
  };

  phase = "unknown creation outcome has no automatic retry";
  await ui.locator('[data-estimation-id="define"]').focus();
  const unknownHold = holdHttp();
  await ui.keyboard.press("Insert");
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Retained uncertain draft");
  await ui.keyboard.press("Enter");
  const unknownBody = await within(unknownHold.seen.promise),
    unknownId = createId(unknownBody),
    sentCount = posts.length;
  unknownHold.release.resolve("abort");
  await ui
    .locator(`[data-estimation-id="${unknownId}"][data-creation-state="uncertain"]`)
    .waitFor();
  assert.match((await ui.locator("#save-state").textContent()) ?? "", /not confirmed/);
  await ui
    .locator(".estimation-inline")
    .getByRole("button", { name: "Check status", exact: true })
    .click();
  await ui.waitForFunction(() =>
    document.querySelector(".estimation-inline-status")?.textContent?.includes("still unconfirmed"),
  );
  assert.equal(
    posts.length,
    sentCount,
    "Checking and navigating must not retry non-idempotent creates.",
  );
  assert.equal(
    await ui.locator(".estimation-inline").getByLabel("Node title", { exact: true }).inputValue(),
    "Retained uncertain draft",
  );
  await ui.screenshot({ path: path.join(artifacts, "estimation-uncertain.png") });
  await ui
    .locator(".estimation-creation-notice")
    .getByRole("button", { name: "Dismiss preview" })
    .click();
  await ui.locator(`[data-estimation-id="${unknownId}"]`).waitFor({ state: "detached" });

  phase = "full create dialog releases the canvas and retains rejected draft";
  await ui.getByRole("button", { name: "+ Root", exact: true }).click();
  const dialog = ui.locator(".estimation-dialog[open]");
  await dialog.getByLabel("Node title", { exact: true }).fill("Retained full draft");
  await dialog
    .getByLabel("Scope and notes", { exact: true })
    .fill("Full description must survive a rejected save.");
  const rejectHold = holdHttp();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  const rejectedBody = await within(rejectHold.seen.promise),
    rejectedId = createId(rejectedBody);
  await dialog.waitFor({ state: "detached" });
  await ui.locator(`[data-estimation-id="${rejectedId}"][data-creation-state="saving"]`).waitFor();
  await ui.getByRole("button", { name: "Diagram", exact: true }).click();
  const viewport = ui.locator(".estimation-viewport"),
    world = ui.locator(".estimation-world");
  const beforePan = await world.getAttribute("style"),
    bounds = await viewport.boundingBox();
  assert(bounds);
  const blankPoint = await viewport.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    for (const y of [0.25, 0.5, 0.75])
      for (const x of [0.1, 0.4, 0.7]) {
        const point = { x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y };
        const target = document.elementFromPoint(point.x, point.y);
        if (
          target &&
          element.contains(target) &&
          !target.closest(".estimation-node, .estimation-inline, button, input")
        )
          return point;
      }
    return null;
  });
  assert(blankPoint, "Choose observed blank canvas space; node dragging is a different gesture.");
  await ui.mouse.move(blankPoint.x, blankPoint.y);
  await ui.mouse.down({ button: "middle" });
  await ui.mouse.move(blankPoint.x + 70, blankPoint.y + 30, { steps: 3 });
  await ui.mouse.up({ button: "middle" });
  assert.notEqual(
    await world.getAttribute("style"),
    beforePan,
    "Panning remains available while creation is held.",
  );
  await ui.screenshot({ path: path.join(artifacts, "estimation-dialog-pending.png") });
  rejectHold.release.resolve("reject");
  await ui.locator(`[data-estimation-id="${rejectedId}"][data-creation-state="failed"]`).waitFor();
  await ui
    .locator(".estimation-creation-notice")
    .getByRole("button", { name: "Review draft" })
    .click();
  assert.equal(
    await dialog.getByLabel("Node title", { exact: true }).inputValue(),
    "Retained full draft",
  );
  assert.equal(
    await dialog.getByLabel("Scope and notes", { exact: true }).inputValue(),
    "Full description must survive a rejected save.",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  observations.failures = {
    unknownNotRetried: true,
    draftRetained: true,
    rejectedDialogDraftRetained: true,
    createDialogNonblocking: true,
  };

  phase = "estimation deletion hides immediately and preserves later navigation on rejection";
  await ui.getByRole("button", { name: "Outline", exact: true }).click();
  await ui.locator(`[data-estimation-id="${treeId}"]`).focus();
  const deleteHold = holdHttp();
  await ui.keyboard.press("Shift+Delete");
  await ui.getByRole("button", { name: "Delete everywhere", exact: true }).click();
  const deleteBody = await within(deleteHold.seen.promise);
  assert(
    deleteBody.operations.some(
      (operation) => operation.kind === "deleteEntity" && operation.entityId === treeId,
    ),
  );
  await ui.locator(".estimation-dialog[open]").waitFor({ state: "detached" });
  await ui.locator(`[data-estimation-id="${treeId}"]`).waitFor({ state: "hidden" });
  assert(
    (await service.getModel("estimation-preview")).document.entities[treeId],
    "Deletion is still held at the network.",
  );
  assert.equal(
    await ui.locator('[data-estimation-id="scope-analysis-role"]').getAttribute("aria-selected"),
    "true",
  );
  await ui.locator('[data-estimation-id="define"]').focus();
  await ui.keyboard.press("ArrowDown");
  deleteHold.release.resolve("reject");
  await ui.locator(`[data-estimation-id="${treeId}"]`).waitFor({ state: "visible" });
  assert.equal(
    await ui.locator('[data-estimation-id="requirements"]').getAttribute("aria-selected"),
    "true",
    "Rejected deletion must not overwrite later navigation.",
  );

  await ui.locator(`[data-estimation-id="${treeId}"]`).focus();
  const confirmedDelete = holdHttp();
  await ui.keyboard.press("Shift+Delete");
  await ui.getByRole("button", { name: "Delete everywhere", exact: true }).click();
  await within(confirmedDelete.seen.promise);
  await ui.locator(`[data-estimation-id="${treeId}"]`).waitFor({ state: "hidden" });
  confirmedDelete.release.resolve("continue");
  await ui.locator(`[data-estimation-id="${treeId}"]`).waitFor({ state: "detached" });
  assert(!(await service.getModel("estimation-preview")).document.entities[treeId]);
  observations.deletion = {
    immediateHide: true,
    dialogNonblocking: true,
    focusParent: true,
    rejectionRestoresNode: true,
    laterSelectionPreserved: true,
    confirmedRemoval: true,
  };

  phase = "General unconfirmed creation survives a read-only status check";
  await ui.goto(`${app.url}/?model=general-preview&view=main`);
  await ui
    .locator('#canvas-host > .diagram-mount > svg.sprotty-graph [data-entity-id="existing"]')
    .waitFor();
  const generalUnknown = holdHttp();
  await blank();
  const generalUnknownBody = await within(generalUnknown.seen.promise),
    generalUnknownId = createId(generalUnknownBody);
  const generalPostCount = posts.length;
  generalUnknown.release.resolve("abort");
  await ui
    .locator(`[data-creation-id="${generalUnknownId}"][data-creation-state="uncertain"]`)
    .waitFor();
  const check = ui
    .locator(".creation-preview-notice")
    .getByRole("button", { name: "Check status" });
  await check.click();
  await ui.waitForFunction(
    () =>
      ![...document.querySelectorAll<HTMLButtonElement>(".creation-preview-notice button")].find(
        (button) => button.textContent === "Check status",
      )?.disabled,
  );
  assert.equal(posts.length, generalPostCount);
  assert(
    await ui
      .locator(`[data-creation-id="${generalUnknownId}"][data-creation-state="uncertain"]`)
      .isVisible(),
  );
  assert.match((await ui.locator("#save-state").textContent()) ?? "", /not confirmed/);
  observations.generalStatusCheck = { noRetry: true, previewRetained: true };
  assert.deepEqual(pageErrors, []);
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ ok: true, observations, posts: posts.length }, null, 2),
  );
  console.log(JSON.stringify({ ok: true, phase, observations, artifacts }, null, 2));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), pageErrors, observations }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
