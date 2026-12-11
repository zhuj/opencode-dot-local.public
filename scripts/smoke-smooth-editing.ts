/** Real-browser regression: edit live General objects while guarded writes are held. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { ChangeSet, ModelSnapshot } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Build the editor, then set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.SMOOTH_EDITING_ARTIFACTS ?? path.join(repository, ".tmp/smooth-editing-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "smooth-editing-"));
const modelId = "smooth-general";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const pageErrors: string[] = [];
const observations: Record<string, unknown> = {};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function until<T>(read: () => Promise<T | undefined>, message: string): Promise<T> {
  const deadline = performance.now() + 15_000;
  do {
    const value = await read();
    if (value !== undefined) return value;
    await Bun.sleep(20);
  } while (performance.now() < deadline);
  throw new Error(`${phase}: ${message}`);
}

type Decision = "commit" | "reject" | "abort";
interface HeldWrite {
  body: ChangeSet;
  decision: ReturnType<typeof deferred<Decision>>;
  done: ReturnType<typeof deferred<void>>;
  released: boolean;
}

interface MetricSpec {
  name: string;
  event: "dblclick" | "click" | "keydown";
  target: string;
  selector: string;
  kind: "count" | "label";
  expected?: number | string;
}
interface InteractionTiming {
  name: string;
  domMs: number;
  frameOpportunityMs?: number;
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
    name: "Smooth General editing",
    profileId: "mindmap",
  });
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations: [
      { kind: "setViewType", viewId: "main", viewTypeId: "general" },
      { kind: "createView", viewId: "other", name: "Other projection", viewTypeId: "general" },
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
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  ui.on("pageerror", (error) => pageErrors.push(error.message));
  await ui.addInitScript(() => {
    const metrics: { active?: MetricSpec & { started?: number }; samples: InteractionTiming[] } = {
      samples: [],
    };
    Reflect.set(window, "__smoothTimings", metrics);
    const inspect = () => {
      const active = metrics.active;
      if (active?.started === undefined) return;
      const item = document.querySelector<SVGGraphicsElement>(active.selector);
      const matches =
        active.kind === "count"
          ? document.querySelectorAll(active.selector).length === active.expected
          : item?.getAttribute("data-label") === active.expected;
      if (!matches) return;
      const started = active.started;
      const sample: InteractionTiming = { name: active.name, domMs: performance.now() - started };
      metrics.samples.push(sample);
      delete metrics.active;
      requestAnimationFrame(() => {
        sample.frameOpportunityMs = performance.now() - started;
      });
    };
    for (const type of ["dblclick", "click", "keydown"])
      window.addEventListener(
        type,
        (event) => {
          const active = metrics.active;
          if (
            !active ||
            active.event !== event.type ||
            active.started !== undefined ||
            !(event.target instanceof Element) ||
            !event.target.closest(active.target) ||
            (event instanceof KeyboardEvent && event.key !== "Enter")
          )
            return;
          active.started = performance.now();
          queueMicrotask(inspect);
        },
        true,
      );
    new MutationObserver(inspect).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-label", "data-sync-state", "data-sync-count", "transform"],
    });
  });
  const armMetric = (spec: MetricSpec) =>
    ui.evaluate((spec) => {
      const metrics = Reflect.get(window, "__smoothTimings");
      if (metrics.active)
        throw new Error(`Previous interaction was not measured: ${metrics.active.name}`);
      metrics.active = spec;
    }, spec);
  const writes: HeldWrite[] = [];
  await ui.route(`**/api/models/${modelId}/changes`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const write: HeldWrite = {
      body: route.request().postDataJSON() as ChangeSet,
      decision: deferred<Decision>(),
      done: deferred<void>(),
      released: false,
    };
    writes.push(write);
    const decision = await write.decision.promise;
    try {
      if (decision === "abort") await route.abort("failed");
      else if (decision === "reject")
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "VALIDATION",
              message: "Deliberate smooth-editing validation rejection.",
              details: [],
            },
          }),
        });
      else await route.fulfill({ response: await route.fetch() });
    } finally {
      write.done.resolve();
    }
  });
  const writeAt = (index: number) =>
    until(async () => writes[index], `write ${index + 1} did not arrive`);
  const release = async (index: number, decision: Decision = "commit") => {
    const write = await writeAt(index);
    assert(!write.released, `Write ${index + 1} must only be released once.`);
    write.released = true;
    write.decision.resolve(decision);
    await write.done.promise;
  };
  const model = () => service.getModel(modelId);
  const openView = async (viewId: string) => {
    await ui.locator(`.view-item[data-view-id="${viewId}"]`).click();
    await ui.waitForFunction(
      (viewId) =>
        document
          .querySelector(`.view-item[data-view-id="${viewId}"]`)
          ?.getAttribute("aria-current") === "page",
      viewId,
    );
  };
  const confirmGlobalDelete = async (accept: boolean) => {
    const dialog = ui.getByTestId("confirm-action-dialog");
    const pressed = ui.keyboard.press("Shift+Delete");
    await dialog.waitFor();
    assert.match(
      (await dialog.textContent()) ?? "",
      /(?:every|all) view/i,
      "Global deletion needs explicit confirmation.",
    );
    await (accept
      ? dialog.getByTestId("confirm-action-confirm")
      : dialog.getByTestId("confirm-action-cancel")
    ).click();
    await pressed;
    await dialog.waitFor({ state: "hidden" });
  };
  const absentEverywhere = (snapshot: ModelSnapshot, entityId: string, relationships: string[]) => {
    assert(!snapshot.document.entities[entityId]);
    assert(
      !Object.values(snapshot.document.relationships).some(
        (relation) => relation.sourceId === entityId || relation.targetId === entityId,
      ),
    );
    for (const view of Object.values(snapshot.document.views)) {
      assert(!Object.values(view.nodes).some((occurrence) => occurrence.entityId === entityId));
      assert(
        !Object.values(view.edges).some((occurrence) =>
          relationships.includes(occurrence.relationshipId),
        ),
      );
    }
    assert(!Object.hasOwn(snapshot.document.allLayout?.nodes ?? {}, entityId));
    for (const id of relationships) {
      assert(!snapshot.document.relationships[id]);
      assert(!Object.hasOwn(snapshot.document.allLayout?.edges ?? {}, id));
    }
  };
  const mainNodes = (snapshot: ModelSnapshot) => {
    const view = snapshot.document.views.main;
    assert(view, "The isolated fixture must retain its main view.");
    return view.nodes;
  };
  const node = (id: string) =>
    ui.locator(`#canvas-host > .diagram-mount > svg.sprotty-graph [data-entity-id="${id}"]`);
  const edge = (id: string) =>
    ui.locator(`#canvas-host > .diagram-mount > svg.sprotty-graph [data-relationship-id="${id}"]`);
  const pending = async (item: Locator) =>
    assert.match(
      (await item.getAttribute("data-sync-state")) ?? "",
      /^(queued|sending)$/,
      "A visible editable object must carry its pending state.",
    );
  const bodyPoint = async (id: string) => {
    const bounds = await node(id).locator(".node-shell").boundingBox();
    assert(bounds, `Node ${id} needs a visible body.`);
    return { x: bounds.x + bounds.width * 0.28, y: bounds.y + bounds.height * 0.65 };
  };
  const select = async (id: string) => {
    const at = await bodyPoint(id);
    await ui.mouse.click(at.x, at.y);
  };
  const rename = async (id: string, label: string, keyboard = true, measurement?: string) => {
    await select(id);
    await ui.keyboard.press("F2");
    const editor = ui.getByRole("dialog", { name: "Edit label", exact: true });
    await editor.getByLabel("Label text", { exact: true }).fill(label);
    if (measurement)
      await armMetric({
        name: measurement,
        event: keyboard ? "keydown" : "click",
        target: keyboard ? ".inline-label-editor textarea" : ".inline-label-editor button.primary",
        selector: `[data-entity-id="${id}"]`,
        kind: "label",
        expected: label,
      });
    if (keyboard) await editor.getByLabel("Label text", { exact: true }).press("Enter");
    else await editor.getByRole("button", { name: "Save", exact: true }).click();
    await editor.waitFor({ state: "detached" });
    await ui.waitForFunction(
      ({ id, label }) =>
        document.querySelector(`[data-entity-id="${id}"]`)?.getAttribute("data-label") === label,
      { id, label },
    );
  };
  const blank = async (choice = 0) => {
    const canvas = ui.locator("#canvas-host > .diagram-mount > svg.sprotty-graph");
    const position = await canvas.evaluate((canvas, choice) => {
      const bounds = canvas.getBoundingClientRect();
      const candidates: { x: number; y: number }[] = [];
      for (const y of [130, 290, 460, 620])
        for (const x of [150, 340, 530, 720]) {
          if (x >= bounds.width - 15 || y >= bounds.height - 15) continue;
          const target = document.elementFromPoint(bounds.x + x, bounds.y + y);
          if (
            target &&
            canvas.contains(target) &&
            !target.closest("[data-node-id], [data-edge-id]")
          )
            candidates.push({ x, y });
        }
      return candidates[choice % candidates.length] ?? null;
    }, choice);
    assert(position, "A blank canvas point must be available.");
    await canvas.dblclick({ position });
  };
  const transform = (id: string) =>
    node(id).evaluate((item) => {
      const matrix = (item as SVGGraphicsElement).transform.baseVal.consolidate()?.matrix;
      if (!matrix) throw new Error("Expected a node placement transform.");
      return { x: matrix.e, y: matrix.f };
    });
  const saved = async (predicate: (snapshot: ModelSnapshot) => boolean) =>
    until(async () => {
      const snapshot = await model();
      return predicate(snapshot) ? snapshot : undefined;
    }, "authoritative model did not reach the expected state");
  const noSaving = () =>
    ui.waitForFunction(
      () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
    );
  const drain = async (from: number) => {
    let next = from;
    while (true) {
      const result = await until(async () => {
        if (writes[next]) return "write" as const;
        if (await ui.locator('#save-state[data-saving="false"]').count()) return "saved" as const;
        return undefined;
      }, "queued changes did not drain");
      if (result === "saved") return next;
      await release(next++);
    }
  };

  phase = "multiple local edits behind one held write";
  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await node("existing").waitFor();
  await armMetric({
    name: "Create A",
    event: "dblclick",
    target: "#canvas-host",
    selector: "#canvas-host [data-entity-id]",
    kind: "count",
    expected: 2,
  });
  await blank();
  const first = await writeAt(0);
  const createA = first.body.operations.find((operation) => operation.kind === "createEntity");
  assert(createA?.kind === "createEntity");
  const a = createA.entity.id;
  await node(a).waitFor();
  await pending(node(a));
  await armMetric({
    name: "Create B while A waits",
    event: "dblclick",
    target: "#canvas-host",
    selector: "#canvas-host [data-entity-id]",
    kind: "count",
    expected: 3,
  });
  await blank(1);
  const b = await until(async () => {
    const ids = await ui
      .locator("#canvas-host [data-entity-id]")
      .evaluateAll((items) => items.map((item) => item.getAttribute("data-entity-id")));
    return ids.find((id): id is string => !!id && id !== a && id !== "existing");
  }, "the second node was not drawn before the first acknowledgement");
  await pending(node(b));
  await rename(a, "A first local title", true, "Rename pending A with Enter");
  await rename(a, "A latest local title", false, "Rename pending A with Save");
  const beforeMove = await transform(a),
    at = await bodyPoint(a);
  await ui.mouse.move(at.x, at.y);
  await ui.mouse.down();
  await ui.mouse.move(at.x + 72, at.y + 42, { steps: 8 });
  await ui.mouse.up();
  const afterMove = await until(async () => {
    const position = await transform(a);
    return position.x !== beforeMove.x || position.y !== beforeMove.y ? position : undefined;
  }, "a pending node did not move immediately");
  observations.pending = { a, b, beforeMove, afterMove, locallyEditable: true };
  await ui.getByLabel("Search palette", { exact: true }).fill("Parent of");
  const connect = ui.locator('.palette-tool[data-kind="edge"][data-type-id="parent"]');
  assert(await connect.isEnabled(), "Relationship creation remains enabled during saves.");
  await connect.click();
  await node(a).click();
  await node(b).click();
  const relationshipId = await until(async () => {
    const candidate = ui.locator("#canvas-host [data-relationship-id]").first();
    return (await candidate.count())
      ? ((await candidate.getAttribute("data-relationship-id")) ?? undefined)
      : undefined;
  }, "an edge between two pending nodes did not render immediately");
  await ui.keyboard.press("Escape");
  await pending(node(a));
  await pending(node(b));
  await pending(edge(relationshipId));
  assert.equal(
    writes.length,
    1,
    "Later intent stays locally editable while revision-guarded transport waits for the first acknowledgement.",
  );
  assert.equal(
    (await model()).checksum,
    seeded.checksum,
    "All these edits are visible before the first write reaches the backend.",
  );
  assert(await ui.locator("#select-tool").isEnabled());
  await ui.getByLabel("Search palette", { exact: true }).fill("");
  await ui.screenshot({ path: path.join(artifacts, "general-sequential-pending.png") });

  phase = "older acknowledgements preserve newer local intent";
  await ui.evaluate(
    ({ a, relationshipId, position }) => {
      const regressions: string[] = [];
      const inspect = () => {
        const node = document.querySelector<SVGGraphicsElement>(`[data-entity-id="${a}"]`);
        const matrix = node?.transform.baseVal.consolidate()?.matrix;
        if (node?.getAttribute("data-label") !== "A latest local title") regressions.push("label");
        if (!matrix || matrix.e !== position.x || matrix.f !== position.y)
          regressions.push("position");
        if (!document.querySelector(`[data-relationship-id="${relationshipId}"]`))
          regressions.push("edge");
      };
      const observer = new MutationObserver(inspect);
      const host = document.querySelector("#canvas-host");
      if (!host) throw new Error("Canvas host is unavailable.");
      observer.observe(host, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-label", "transform"],
      });
      Reflect.set(window, "__smoothRegressions", regressions);
      Reflect.set(window, "__smoothObserver", observer);
    },
    { a, relationshipId, position: afterMove },
  );
  await release(0);
  await writeAt(1);
  assert.equal(await node(a).getAttribute("data-label"), "A latest local title");
  assert.deepEqual(await transform(a), afterMove);
  await pending(node(a));
  const sequenceEnd = await drain(1);
  await noSaving();
  const committed = await saved(
    (snapshot) =>
      snapshot.document.entities[a]?.label === "A latest local title" &&
      !!snapshot.document.relationships[relationshipId],
  );
  const occurrenceA = Object.values(mainNodes(committed)).find((node) => node.entityId === a);
  assert(occurrenceA);
  assert.equal(occurrenceA.x, afterMove.x);
  assert.equal(occurrenceA.y, afterMove.y);
  assert.equal(committed.document.relationships[relationshipId]?.sourceId, a);
  assert.equal(committed.document.relationships[relationshipId]?.targetId, b);
  for (const item of [node(a), node(b), edge(relationshipId)])
    assert.equal(await item.getAttribute("data-sync-state"), "");
  const regressions = await ui.evaluate(() => {
    Reflect.get(window, "__smoothObserver").disconnect();
    return Reflect.get(window, "__smoothRegressions") as string[];
  });
  assert.deepEqual(
    regressions,
    [],
    "Acknowledgements must never repaint older labels, placements or relationships over newer intent.",
  );
  observations.sequential = {
    a,
    b,
    relationshipId,
    writes: sequenceEnd,
    latestLabel: committed.document.entities[a]?.label,
    position: afterMove,
    noStalePaints: true,
  };
  observations.syntheticTimings = await ui.evaluate(
    () => Reflect.get(window, "__smoothTimings").samples as InteractionTiming[],
  );

  phase = "undo and redo while the original write is still held";
  const historyIndex = writes.length;
  await rename(a, "A undo-redo target");
  await writeAt(historyIndex);
  assert(await ui.locator("#undo-edit").isEnabled());
  const labelIs = (id: string, label: string) =>
    ui.waitForFunction(
      ({ id, label }) =>
        document.querySelector(`[data-entity-id="${id}"]`)?.getAttribute("data-label") === label,
      { id, label },
    );
  await ui.keyboard.press("Control+z");
  await labelIs(a, "A latest local title");
  assert(await ui.locator("#redo-edit").isEnabled());
  await ui.keyboard.press("Control+Shift+z");
  await labelIs(a, "A undo-redo target");
  await ui.keyboard.press("Control+z");
  await labelIs(a, "A latest local title");
  await rename("existing", "Edited while undo waits");
  assert.equal(
    writes.length,
    historyIndex + 1,
    "Undo/Redo are accepted locally without waiting or prematurely sending dependent compensation.",
  );
  const historyEnd = await drain(historyIndex);
  await noSaving();
  assert.equal(
    historyEnd - historyIndex,
    3,
    "Only the original write, final compensation, and independent edit reach the server; cancelled compensation is not sent.",
  );
  const afterHistory = await model();
  assert.equal(afterHistory.document.entities[a]?.label, "A latest local title");
  assert.equal(afterHistory.document.entities.existing?.label, "Edited while undo waits");
  observations.undoRedo = {
    immediateUndo: true,
    immediateRedo: true,
    cancelledCompensationNotSent: true,
    independentEditSaved: true,
  };

  phase = "palette edge gesture survives an earlier save acknowledgement";
  const paletteIndex = writes.length;
  await rename("existing", "Earlier palette acknowledgement");
  await writeAt(paletteIndex);
  await ui.getByLabel("Search palette", { exact: true }).fill("Parent of");
  await connect.click();
  await node("existing").click();
  await release(paletteIndex);
  await noSaving();
  await ui.waitForFunction(
    () =>
      document.querySelector('[data-entity-id="existing"]')?.getAttribute("data-sync-state") === "",
  );
  await node(a).click();
  const paletteWrite = await writeAt(paletteIndex + 1);
  const paletteCreation = paletteWrite.body.operations.find(
    (operation) => operation.kind === "createRelationship",
  );
  assert(paletteCreation?.kind === "createRelationship");
  assert.equal(paletteCreation.relationship.sourceId, "existing");
  assert.equal(paletteCreation.relationship.targetId, a);
  await pending(edge(paletteCreation.relationship.id));
  await ui.keyboard.press("Escape");
  await ui.getByLabel("Search palette", { exact: true }).fill("");
  await release(paletteIndex + 1);
  await noSaving();
  observations.paletteGesture = {
    sourceSelectedBeforeAcknowledgement: true,
    targetSelectedAfterAcknowledgement: true,
    stableEndpoints: true,
  };

  phase = "auto edge draft survives an earlier save acknowledgement";
  const autoIndex = writes.length;
  await rename("existing", "Earlier auto acknowledgement");
  await writeAt(autoIndex);
  await ui.locator(".auto-edge-tool").click();
  await node(a).click();
  await ui.waitForFunction(() =>
    document.querySelector("#canvas-status")?.textContent?.includes("Click a target"),
  );
  await release(autoIndex);
  await noSaving();
  await ui.waitForFunction(
    () =>
      document.querySelector('[data-entity-id="existing"]')?.getAttribute("data-sync-state") === "",
  );
  await node("existing").click();
  const chooser = ui.getByRole("dialog", { name: "Choose relationship", exact: true });
  await chooser
    .getByRole("button", { name: "Relates · undirected · Universal", exact: true })
    .click();
  await chooser.waitFor({ state: "detached" });
  const autoWrite = await writeAt(autoIndex + 1);
  const autoCreation = autoWrite.body.operations.find(
    (operation) => operation.kind === "createRelationship",
  );
  assert(autoCreation?.kind === "createRelationship");
  assert.equal(autoCreation.relationship.sourceId, a);
  assert.equal(autoCreation.relationship.targetId, "existing");
  await pending(edge(autoCreation.relationship.id));
  await release(autoIndex + 1);
  await noSaving();
  observations.autoGesture = {
    draftPreservedAcrossAcknowledgement: true,
    chooserCompleted: true,
    stableEndpoints: true,
  };

  phase = "shared-view and bend deletion fixture";
  const beforeFixture = await model();
  const fixtureView = beforeFixture.document.views.main;
  assert(fixtureView);
  const occurrenceFor = (id: string) => {
    const occurrence = Object.values(fixtureView.nodes).find(
      (occurrence) => occurrence.entityId === id,
    );
    assert(occurrence);
    return occurrence;
  };
  const aOccurrence = occurrenceFor(a),
    bOccurrence = occurrenceFor(b);
  const relates = service
    .getModelProfile(beforeFixture.document)
    .edgeTypes.find((type) => type.universalKind === "relates");
  assert(relates);
  const fixture = await service.apply(modelId, {
    expectedRevision: beforeFixture.document.revision,
    expectedChecksum: beforeFixture.checksum,
    operations: [
      ...[a, b, "existing"].map((entityId, index) => ({
        kind: "addNodeOccurrence" as const,
        viewId: "other",
        occurrence: {
          id: `other-${entityId}`,
          entityId,
          x: 100 + index * 240,
          y: 100,
          width: 172,
          height: 62,
        },
      })),
      {
        kind: "addEdgeOccurrence",
        viewId: "other",
        occurrence: {
          id: "other-ab",
          relationshipId,
          sourceOccurrenceId: `other-${a}`,
          targetOccurrenceId: `other-${b}`,
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "bend-delete",
          type: relates.id,
          sourceId: a,
          targetId: b,
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "bend-main",
          relationshipId: "bend-delete",
          sourceOccurrenceId: aOccurrence.id,
          targetOccurrenceId: bOccurrence.id,
          routing: "polyline",
          routeMode: "manual",
          routingPoints: [
            { x: aOccurrence.x + 132, y: aOccurrence.y + 130 },
            { x: bOccurrence.x + 44, y: aOccurrence.y + 130 },
          ],
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "other",
        occurrence: {
          id: "bend-other",
          relationshipId: "bend-delete",
          sourceOccurrenceId: `other-${a}`,
          targetOccurrenceId: `other-${b}`,
          routing: "polyline",
          routeMode: "manual",
          routingPoints: [
            { x: 230, y: 230 },
            { x: 380, y: 230 },
          ],
        },
      },
      {
        kind: "createEntity",
        entity: {
          id: "all-delete-target",
          type: "topic",
          label: "Global deletion target",
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id: "all-target-main",
          entityId: "all-delete-target",
          x: 440,
          y: 100,
          width: 172,
          height: 62,
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "other",
        occurrence: {
          id: "all-target-other",
          entityId: "all-delete-target",
          x: 340,
          y: 350,
          width: 172,
          height: 62,
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "all-delete-link",
          type: relates.id,
          sourceId: "all-delete-target",
          targetId: "existing",
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "all-link-main",
          relationshipId: "all-delete-link",
          sourceOccurrenceId: "all-target-main",
          targetOccurrenceId: occurrenceFor("existing").id,
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "other",
        occurrence: {
          id: "all-link-other",
          relationshipId: "all-delete-link",
          sourceOccurrenceId: "all-target-other",
          targetOccurrenceId: "other-existing",
        },
      },
    ],
  });
  await ui.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    fixture.document.revision,
  );
  await edge("bend-delete").waitFor();
  const selectBend = async () => {
    const point = await edge("bend-delete")
      .locator(".link-hit")
      .evaluate((element) => {
        const path = element as SVGPathElement,
          matrix = path.getScreenCTM();
        if (!matrix) throw new Error("The bend route has no screen placement.");
        const at = path.getPointAtLength(path.getTotalLength() / 2);
        const point = new DOMPoint(at.x, at.y).matrixTransform(matrix);
        return { x: point.x, y: point.y };
      });
    await ui.mouse.click(point.x, point.y);
    const bend = edge("bend-delete").locator('[data-bend-index="0"]');
    await bend.click();
    await ui.waitForFunction(
      () =>
        !!document.querySelector(
          '[data-relationship-id="bend-delete"] [data-bend-index="0"][data-bend-selected]',
        ),
    );
  };

  phase = "Delete removes only the selected bend in the current view";
  const bendIndex = writes.length;
  await selectBend();
  await ui.keyboard.press("Delete");
  const bendWrite = await writeAt(bendIndex);
  assert(bendWrite.body.operations.some((operation) => operation.kind === "updateEdgeOccurrence"));
  assert(
    !bendWrite.body.operations.some(
      (operation) =>
        operation.kind === "deleteRelationship" || operation.kind === "removeOccurrence",
    ),
  );
  await edge("bend-delete").waitFor();
  await release(bendIndex);
  await noSaving();
  const afterBend = await model();
  assert(afterBend.document.relationships["bend-delete"]);
  assert.equal(afterBend.document.views.main?.edges["bend-main"]?.routingPoints?.length, 1);
  assert.equal(afterBend.document.views.other?.edges["bend-other"]?.routingPoints?.length, 2);

  phase = "Shift+Delete on a selected bend deletes its edge everywhere after confirmation";
  const bendGlobalIndex = writes.length;
  await selectBend();
  await confirmGlobalDelete(true);
  await edge("bend-delete").waitFor({ state: "detached" });
  const bendGlobalWrite = await writeAt(bendGlobalIndex);
  assert(
    bendGlobalWrite.body.operations.some(
      (operation) =>
        operation.kind === "deleteRelationship" && operation.relationshipId === "bend-delete",
    ),
  );
  await release(bendGlobalIndex);
  await noSaving();
  const afterGlobalBend = await model();
  assert(!afterGlobalBend.document.relationships["bend-delete"]);
  for (const view of Object.values(afterGlobalBend.document.views))
    assert(
      !Object.values(view.edges).some((occurrence) => occurrence.relationshipId === "bend-delete"),
    );
  observations.bendDeletion = {
    plainDeleteChangesCurrentRouteOnly: true,
    shiftDeleteConfirmsAndRemovesCanonicalEdge: true,
  };

  phase = "remove from view and keep editing another object";
  const deletionIndex = writes.length;
  await select(b);
  await ui.keyboard.press("Delete");
  await writeAt(deletionIndex);
  await node(b).waitFor({ state: "detached" });
  await edge(relationshipId).waitFor({ state: "detached" });
  await rename("existing", "Edited while removing B");
  assert((await model()).document.entities[b]);
  assert(Object.values(mainNodes(await model())).some((item) => item.entityId === b));
  await drain(deletionIndex);
  await noSaving();
  const removed = await saved(
    (snapshot) => snapshot.document.entities.existing?.label === "Edited while removing B",
  );
  assert(removed.document.entities[b], "Remove from view retains the canonical object.");
  assert(
    removed.document.relationships[relationshipId],
    "Remove from view retains canonical relationships.",
  );
  assert(!Object.values(mainNodes(removed)).some((item) => item.entityId === b));
  assert(removed.document.views.other?.nodes[`other-${b}`]);
  assert(removed.document.views.other?.edges["other-ab"]);
  observations.removal = {
    immediateNodeAndEdgeRemoval: true,
    unrelatedEditSaved: true,
    canonicalObjectsRetained: true,
    otherViewRetained: true,
  };

  phase = "global node deletion can be cancelled or confirmed while an earlier save waits";
  const globalIndex = writes.length;
  await rename("existing", "Earlier save before global delete");
  await writeAt(globalIndex);
  await openView("other");
  await node(b).waitFor();
  await select(b);
  await confirmGlobalDelete(false);
  assert.equal(writes.length, globalIndex + 1, "Cancelling global deletion sends no mutation.");
  await node(b).waitFor();
  assert((await model()).document.entities[b]);
  await confirmGlobalDelete(true);
  await node(b).waitFor({ state: "detached" });
  await edge(relationshipId).waitFor({ state: "detached" });
  assert.equal(
    writes.length,
    globalIndex + 1,
    "Confirmed deletion is locally visible while an earlier request remains held.",
  );
  assert(
    (await model()).document.entities[b],
    "The held backend still contains the canonically deleted local node.",
  );
  await openView("@all");
  await node(a).waitFor();
  assert.equal(
    await node(b).count(),
    0,
    "The pending global deletion applies to All model immediately.",
  );
  await release(globalIndex);
  const globalWrite = await writeAt(globalIndex + 1);
  assert(
    globalWrite.body.operations.some(
      (operation) =>
        operation.kind === "deleteEntity" && operation.entityId === b && operation.cascade,
    ),
  );
  await release(globalIndex + 1);
  await noSaving();
  const globallyDeleted = await model();
  absentEverywhere(globallyDeleted, b, [relationshipId]);
  assert.equal(
    globallyDeleted.document.entities.existing?.label,
    "Earlier save before global delete",
  );
  observations.globalDeletion = {
    cancelSendsNothing: true,
    confirmedWhileEarlierSavePending: true,
    hiddenInAllBeforeAcknowledgement: true,
    canonicalNodeAndRelationshipsRemovedEverywhere: true,
  };

  phase = "All model Delete is explanatory and Shift+Delete is explicitly global";
  const allIndex = writes.length,
    beforeAllDelete = await model();
  await select("all-delete-target");
  await ui.keyboard.press("Delete");
  assert.equal(
    await ui.getByTestId("confirm-action-dialog").count(),
    0,
    "Plain Delete in All model must not request global deletion.",
  );
  await ui.waitForFunction(() =>
    document.querySelector("#toast-message")?.textContent?.includes("All model"),
  );
  assert.match((await ui.locator("#toast-message").textContent()) ?? "", /Shift\+Delete/i);
  assert.equal(writes.length, allIndex);
  assert.equal((await model()).checksum, beforeAllDelete.checksum);
  await node("all-delete-target").waitFor();
  await confirmGlobalDelete(true);
  await node("all-delete-target").waitFor({ state: "detached" });
  await writeAt(allIndex);
  await release(allIndex);
  await noSaving();
  absentEverywhere(await model(), "all-delete-target", ["all-delete-link"]);
  observations.allDeletion = {
    plainDeleteNoMutation: true,
    explanatoryStatus: true,
    confirmedShiftDeleteRemovesEverywhere: true,
  };
  await openView("main");
  await node(a).waitFor();

  phase = "known rejection rolls back only its own edit";
  const rejectedIndex = writes.length;
  await rename(a, "Rejected A title");
  await writeAt(rejectedIndex);
  await rename("existing", "Independent edit after rejection");
  await release(rejectedIndex, "reject");
  await writeAt(rejectedIndex + 1);
  await ui.waitForFunction(
    (a) =>
      document.querySelector(`[data-entity-id="${a}"]`)?.getAttribute("data-sync-state") ===
      "failed",
    a,
  );
  assert.equal(await node(a).getAttribute("data-label"), "A latest local title");
  await release(rejectedIndex + 1);
  await noSaving();
  assert.equal(
    (await model()).document.entities.existing?.label,
    "Independent edit after rejection",
  );
  await ui.locator("#save-state").click();
  await ui
    .locator('#sync-status-panel li[data-sync-state="failed"]')
    .getByRole("button", { name: "Dismiss", exact: true })
    .click();
  await ui
    .locator("#sync-status-panel")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  observations.rejection = { failedObjectRestored: true, unrelatedEditSaved: true };

  phase = "unknown outcome remains visible and is never automatically reposted";
  const uncertainIndex = writes.length;
  await rename(a, "Unconfirmed A title");
  await writeAt(uncertainIndex);
  await release(uncertainIndex, "abort");
  await ui.waitForFunction(
    (a) =>
      document.querySelector(`[data-entity-id="${a}"]`)?.getAttribute("data-sync-state") ===
      "uncertain",
    a,
  );
  await rename("existing", "Independent edit after unknown result");
  const unrelated = await writeAt(uncertainIndex + 1);
  assert(
    unrelated.body.operations.some(
      (operation) => operation.kind === "updateEntity" && operation.entityId === "existing",
    ),
  );
  await release(uncertainIndex + 1);
  await noSaving();
  await ui.locator("#save-state").click();
  const check = ui
    .locator("#sync-status-panel")
    .getByRole("button", { name: "Check saved state", exact: true });
  await check.click();
  await ui.waitForFunction(() =>
    [...document.querySelectorAll<HTMLButtonElement>("#sync-status-panel button")].some(
      (button) => button.textContent === "Check saved state" && !button.disabled,
    ),
  );
  await Bun.sleep(1_000);
  assert.equal(
    writes.length,
    uncertainIndex + 2,
    "A network failure and explicit refresh must not replay a mutation with an unknown outcome.",
  );
  assert.equal(await node(a).getAttribute("data-sync-state"), "uncertain");
  assert.equal(await node(a).getAttribute("data-label"), "Unconfirmed A title");
  const afterUnknown = await model();
  assert.equal(afterUnknown.document.entities[a]?.label, "A latest local title");
  assert.equal(
    afterUnknown.document.entities.existing?.label,
    "Independent edit after unknown result",
  );
  observations.unknown = {
    intentPreserved: true,
    unrelatedEditSaved: true,
    mutationNotReposted: true,
  };
  const timings = await ui.evaluate(
    () => Reflect.get(window, "__smoothTimings").samples as InteractionTiming[],
  );
  assert.equal(
    timings.length,
    4,
    "Each initial creation and label edit must have a DOM acceptance sample.",
  );
  assert(
    timings.every(
      (sample) => Number.isFinite(sample.domMs) && Number.isFinite(sample.frameOpportunityMs),
    ),
  );
  observations.syntheticTimings = {
    browser: browser.version(),
    viewport: "1600 × 1050",
    fixture: "Three topic nodes and one relationship; first write held before the backend",
    method:
      "DOM mutation observed from captured input event; next animation-frame callback is a frame opportunity, not a measured paint. No archive workload or throttling.",
    samples: timings.map((sample) => ({
      name: sample.name,
      domMs: Math.round(sample.domMs * 100) / 100,
      frameOpportunityMs: Math.round((sample.frameOpportunityMs ?? 0) * 100) / 100,
    })),
  };
  assert.deepEqual(pageErrors, []);
  await writeFile(
    path.join(artifacts, "results.json"),
    `${JSON.stringify({ observations, writes: writes.map((write) => write.body), pageErrors }, null, 2)}\n`,
  );
  console.log(JSON.stringify({ passed: true, observations }, null, 2));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify({ phase, error: error instanceof Error ? error.stack : String(error), observations, pageErrors }, null, 2)}\n`,
  );
  throw new Error(`Smooth editing smoke failed during ${phase}.`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
