/** Real-browser typed-view prefill regression. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { DiagramView, ModelSnapshot, Operation } from "#diagram/contracts.js";
import type { GraphQueryRequest, GraphQuerySelection } from "#diagram/graph-query.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.VIEW_PREFILL_ARTIFACTS ?? path.join(repository, ".tmp/view-prefill-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "view-prefill-browser-"));
const modelId = "view-prefill-ui";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [];
const cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};

const node = (id: string, type: string, label: string): Operation => ({
  kind: "createEntity",
  entity: { id, type, label, properties: {} },
});
const edge = (id: string, type: string, sourceId: string, targetId: string): Operation => ({
  kind: "createRelationship",
  relationship: { id, type, sourceId, targetId, properties: {} },
});
const members = (view: DiagramView) => ({
  nodeIds: Object.values(view.nodes)
    .map((item) => item.entityId)
    .sort(),
  edgeIds: Object.values(view.edges)
    .map((item) => item.relationshipId)
    .sort(),
});
const viewById = (snapshot: ModelSnapshot, id: string): DiagramView => {
  const view = snapshot.document.views[id];
  assert(view, `View ${id} must exist.`);
  return view;
};
const selected = (selection: GraphQuerySelection) => ({
  nodeIds: [...new Set([...selection.nodeIds, ...selection.contextNodeIds])].sort(),
  edgeIds: [...selection.edgeIds].sort(),
});

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({
    id: modelId,
    name: "Typed view query verification",
    profileId: "archimate4",
  });
  const objects: Operation[] = [
    node("order-start", "event", "Order received"),
    node("check-order", "process", "Check order"),
    node("fulfil-order", "process", "Fulfil order"),
    node("order-finished", "event", "Order fulfilled"),
    node("order-role", "role", "Order reviewer"),
    node("order-team", "businessActor", "Order operations"),
    node("order-record", "businessObject", "Customer order"),
    node("application-record", "dataObject", "Application order record"),
    node("order-service", "service", "Order fulfilment service"),
    node("unrelated-process", "process", "Unrelated account review"),
    node("unrelated-start", "event", "Unrelated request"),
    edge("start-check", "triggering", "order-start", "check-order"),
    edge("check-fulfil", "triggering", "check-order", "fulfil-order"),
    edge("fulfil-finished", "triggering", "fulfil-order", "order-finished"),
    edge("team-role", "assignment", "order-team", "order-role"),
    edge("role-check", "assignment", "order-role", "check-order"),
    edge("check-record", "access", "check-order", "order-record"),
    edge("check-application-record", "access", "check-order", "application-record"),
    edge("fulfil-service", "realization", "fulfil-order", "order-service"),
    edge("unrelated-role", "assignment", "order-role", "unrelated-process"),
    edge("unrelated-record", "access", "unrelated-process", "order-record"),
    edge("unrelated-trigger", "triggering", "unrelated-start", "unrelated-process"),
    node("delivery-art", "safe:art", "Orders ART"),
    node("delivery-team", "safe:agileTeam", "Order delivery team"),
    node("sibling-team", "safe:agileTeam", "Account delivery team"),
    node("local-story", "safe:story", "Improve an order message"),
    node("sibling-story", "safe:story", "Improve an account message"),
    edge("art-delivery-team", "safe:organizes", "delivery-art", "delivery-team"),
    edge("art-sibling-team", "safe:organizes", "delivery-art", "sibling-team"),
    edge("team-local-story", "safe:delivers", "delivery-team", "local-story"),
    edge("team-sibling-story", "safe:delivers", "sibling-team", "sibling-story"),
  ];
  const entityIds = objects.flatMap((operation) =>
    operation.kind === "createEntity" ? [operation.entity.id] : [],
  );
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations: [
      ...objects,
      { kind: "includeObjects", viewId: "main", entityIds, includeRelations: true },
    ],
  });
  let canonical = {
    entities: structuredClone(seeded.document.entities),
    relationships: structuredClone(seeded.document.relationships),
  };
  const assertCanonical = (snapshot: ModelSnapshot) => {
    assert.deepEqual(
      snapshot.document.entities,
      canonical.entities,
      "Prefill must reuse existing node identities and values.",
    );
    assert.deepEqual(
      snapshot.document.relationships,
      canonical.relationships,
      "Prefill must reuse existing relationship identities and values.",
    );
  };

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  const recordError = (message: string) => {
    errors.push(message);
    process.stderr.write(`[${phase}] ${message}\n`);
  };
  ui.on("pageerror", (error) => recordError(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") recordError(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = () => service.getModel(modelId);
  const waitSaved = () =>
    ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: "Saved locally" })
      .waitFor({ state: "attached" });
  const waitModel = async (check: (snapshot: ModelSnapshot) => boolean): Promise<ModelSnapshot> => {
    const deadline = Date.now() + 15_000;
    do {
      const snapshot = await model();
      if (check(snapshot)) return snapshot;
      await Bun.sleep(25);
    } while (Date.now() < deadline);
    throw new Error(`The model did not reach its expected state during ${phase}.`);
  };
  const namedView = (snapshot: ModelSnapshot, name: string) =>
    Object.values(snapshot.document.views).find((view) => view.name === name);
  const readTextControl = (control: Locator) =>
    control.evaluate((element) =>
      "value" in element ? String(element.value) : (element.textContent ?? ""),
    );
  const queryResult = async (dialog: Locator, targetModelId = modelId) => {
    const expression = await readTextControl(dialog.getByTestId("prefill-query"));
    const parameters = JSON.parse(
      await readTextControl(dialog.getByTestId("prefill-parameters")),
    ) as NonNullable<GraphQueryRequest["parameters"]>;
    assert(expression.trim(), "The dialog must expose the executable query.");
    const result = await service.queryModel(targetModelId, {
      expression,
      parameters,
      resultKind: "selection",
    });
    assert(result.selection);
    return selected(result.selection);
  };
  const preview = async (dialog: Locator) => {
    await dialog.getByTestId("prefill-preview").click();
    await dialog.locator('[data-testid="prefill-result"][data-prefill-status="ready"]').waitFor();
  };
  const expandFor = async (control: Locator) => {
    const details = control.locator("xpath=ancestor::details[1]");
    if (
      (await details.count()) &&
      !(await details.evaluate((element) => (element as HTMLDetailsElement).open))
    )
      await details.locator("summary").first().click();
  };
  const newView = async (
    name: string,
    type = "business",
    recipe = "archimate.event-process",
    parameter = "start",
    anchor = "order-start",
  ) => {
    await waitSaved();
    if (!(await ui.locator("#new-view").isVisible())) {
      const rail = ui.locator('[data-right-rail-toggle="views"]');
      if (await rail.isVisible()) await rail.click();
      else if ((await ui.locator("#toggle-views-section").getAttribute("aria-expanded")) !== "true")
        await ui.locator("#toggle-views-section").click();
    }
    await ui.locator("#new-view").click();
    const dialog = ui.locator("#view-dialog");
    await dialog.waitFor();
    await dialog.locator("#view-name").fill(name);
    await dialog.locator("#view-preset").selectOption(type);
    await dialog.getByTestId("prefill-recipe").selectOption(recipe);
    await dialog.locator(`[data-prefill-parameter="${parameter}"]`).selectOption(anchor);
    return dialog;
  };
  const openFill = async () => {
    await waitSaved();
    const menu = ui.locator("#view-menu");
    if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open)))
      await menu.locator("summary").click();
    await ui.locator("#prefill-view").click();
    const dialog = ui.locator("#view-prefill-dialog");
    await dialog.waitFor();
    await dialog.getByTestId("prefill-recipe").selectOption("archimate.event-process");
    await dialog.locator('[data-prefill-parameter="start"]').selectOption("order-start");
    return dialog;
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });

  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.locator("#new-view:not([disabled])").waitFor();
  phase = "optional recipe and cancellation";
  await ui.locator("#new-view").click();
  const emptyDialog = ui.locator("#view-dialog");
  assert.equal(
    await emptyDialog.getByTestId("prefill-recipe").inputValue(),
    "",
    "New views default to no prefill.",
  );
  await emptyDialog.locator("#cancel-view").click();
  assert.deepEqual(
    (await model()).document,
    seeded.document,
    "Cancelling view creation must not write a view.",
  );

  phase = "return from a query to an empty view";
  await ui.locator("#new-view").click();
  const emptyAfterRecipe = ui.locator("#view-dialog");
  await emptyAfterRecipe.locator("#view-name").fill("Intentionally empty view");
  await emptyAfterRecipe.locator("#view-preset").selectOption("business");
  await emptyAfterRecipe.getByTestId("prefill-recipe").selectOption("archimate.event-process");
  await emptyAfterRecipe.getByTestId("prefill-recipe").selectOption("");
  await emptyAfterRecipe.locator("#view-submit").click();
  await emptyAfterRecipe.waitFor({ state: "hidden" });
  await waitSaved();
  const emptySnapshot = await waitModel(
    (snapshot) => !!namedView(snapshot, "Intentionally empty view"),
  );
  const intentionallyEmpty = namedView(emptySnapshot, "Intentionally empty view");
  assert(intentionallyEmpty);
  assert.deepEqual(members(intentionallyEmpty), { nodeIds: [], edgeIds: [] });
  assertCanonical(emptySnapshot);

  phase = "typed event query, preview invalidation and edge selection";
  const eventName = "Order process from existing objects";
  const create = await newView(eventName);
  assert.equal(
    await create.locator('[data-prefill-node-type="dataObject"]').count(),
    0,
    "Business projection must not offer application-only node types.",
  );
  assert.equal(
    await create.locator('[data-prefill-parameter="start"] option[value="order-record"]').count(),
    0,
    "Anchor choices must be compatible with the recipe.",
  );
  await preview(create);
  assert.equal(await create.locator("#view-submit").isEnabled(), true);
  // Start a real worker request and change a parameter in the same browser turn,
  // before any worker result can arrive. The old request must lose apply authority.
  const interrupted = await create.evaluate((dialog) => {
    const previewButton = dialog.querySelector<HTMLButtonElement>(
      '[data-testid="prefill-preview"]',
    );
    const result = dialog.querySelector<HTMLElement>('[data-testid="prefill-result"]');
    const depth = dialog.querySelector<HTMLInputElement>('[data-prefill-parameter="depth"]');
    if (!previewButton || !result || !depth) throw new Error("Missing prefill controls.");
    previewButton.click();
    const wasRunning = result.dataset.prefillStatus === "running";
    depth.value = "2";
    depth.dispatchEvent(new Event("input", { bubbles: true }));
    return { wasRunning, status: result.dataset.prefillStatus ?? null };
  });
  assert.deepEqual(interrupted, { wasRunning: true, status: null });
  await create.locator('[data-prefill-parameter="depth"]').fill("3");
  assert.equal(
    await create.locator("#view-submit").isDisabled(),
    true,
    "Changing a parameter invalidates the reviewed result.",
  );
  assert.equal(
    await create.locator('[data-testid="prefill-result"][data-prefill-status="ready"]').count(),
    0,
  );
  const access = create.locator('[data-prefill-edge-type="access"]');
  await expandFor(access);
  await access.uncheck();
  const information = create.locator('[data-prefill-node-type="businessObject"]');
  await expandFor(information);
  await information.uncheck();
  await preview(create);
  assert.equal(
    (await queryResult(create)).nodeIds.includes("order-record"),
    false,
    "Excluded node types must stay out of the result even when information enrichment is on.",
  );
  await information.check();
  await preview(create);
  const expected = await queryResult(create);
  assert(expected.nodeIds.includes("order-start") && expected.nodeIds.includes("fulfil-order"));
  assert(
    !expected.nodeIds.includes("unrelated-process"),
    "Shared performers and information must not expand into unrelated behavior.",
  );
  assert(
    !expected.nodeIds.includes("application-record"),
    "Typed view scope must exclude application information.",
  );
  assert(
    !expected.edgeIds.includes("check-record"),
    "Excluded relationship types must stay out of output.",
  );
  await create.evaluate((dialog) => {
    dialog.scrollTop = 0;
  });
  await screenshot("event-query-dialog");
  await create.getByTestId("prefill-result").scrollIntoViewIfNeeded();
  await screenshot("event-query-preview");
  await create.locator("#view-submit").click();
  await create.waitFor({ state: "hidden" });
  await waitSaved();
  let after = await waitModel((snapshot) => !!namedView(snapshot, eventName));
  let eventView = namedView(after, eventName);
  assert(eventView);
  const eventViewId = eventView.id;
  assert.equal(eventView.viewTypeId, "business");
  assert.deepEqual(
    members(eventView),
    expected,
    "The executed displayed query and view membership must agree.",
  );
  assertCanonical(after);
  await screenshot("populated-business-view");
  observations.eventView = { viewId: eventView.id, ...members(eventView) };

  phase = "fill existing view and preserve layout";
  await ui.goto(`${app.url}/?model=${modelId}&view=${eventViewId}`);
  await ui.locator("#new-view:not([disabled])").waitFor();
  let fill = await openFill();
  await preview(fill);
  const allExpected = await queryResult(fill);
  const beforeFill = structuredClone(eventView.nodes);
  await fill.locator("#prefill-apply").click();
  await fill.waitFor({ state: "hidden" });
  await waitSaved();
  after = await waitModel((snapshot) =>
    Object.values(viewById(snapshot, eventViewId).edges).some(
      (item) => item.relationshipId === "check-record",
    ),
  );
  eventView = viewById(after, eventViewId);
  assert.deepEqual(members(eventView), allExpected);
  for (const [id, occurrence] of Object.entries(beforeFill))
    assert.deepEqual(
      eventView.nodes[id],
      occurrence,
      "Adding existing objects must preserve existing node positions.",
    );
  const beforeRepeat = structuredClone(eventView);
  fill = await openFill();
  await preview(fill);
  await fill.locator("#prefill-apply").click();
  await fill.waitFor({ state: "hidden" });
  await waitSaved();
  after = await model();
  assert.deepEqual(
    viewById(after, eventViewId),
    beforeRepeat,
    "Rerunning an additive prefill must neither duplicate occurrences nor move nodes.",
  );
  assertCanonical(after);
  observations.repeat = { stableMembership: true, stablePlacement: true };

  phase = "stale model preview rejection";
  fill = await openFill();
  await preview(fill);
  const externallyChanged = await service.apply(modelId, {
    expectedRevision: after.document.revision,
    expectedChecksum: after.checksum,
    operations: [
      {
        kind: "updateEntity",
        entityId: "unrelated-process",
        label: "Updated unrelated account review",
      },
    ],
  });
  canonical = {
    entities: structuredClone(externallyChanged.document.entities),
    relationships: structuredClone(externallyChanged.document.relationships),
  };
  await ui
    .locator("#revision")
    .filter({ hasText: `Revision ${externallyChanged.document.revision}` })
    .waitFor();
  await fill.locator("#prefill-apply").click();
  await fill
    .getByRole("alert")
    .filter({ hasText: /model changed.*preview again/i })
    .waitFor();
  assert.deepEqual(
    (await model()).document,
    externallyChanged.document,
    "A preview based on an older model must never be applied.",
  );
  await ui.keyboard.press("Escape");
  await fill.waitFor({ state: "hidden" });
  after = externallyChanged;
  observations.stalePreview = { rejectedWithoutWrites: true };

  phase = "bounded preview, explicit limit recovery and cancellation";
  const beforeCancel = structuredClone(after.document);
  fill = await openFill();
  await fill.locator('[data-prefill-parameter="maxNodes"]').fill("1");
  await fill.getByTestId("prefill-preview").click();
  await fill
    .getByRole("alert")
    .filter({ hasText: /current node limit of 1/i })
    .waitFor();
  assert.doesNotMatch((await fill.getByRole("alert").textContent()) ?? "", /jq:|\/dev\/stdin/);
  assert.equal(await fill.locator('[data-prefill-parameter="maxNodes"]').inputValue(), "1");
  assert.equal(await fill.locator("#prefill-apply").isDisabled(), true);
  assert.deepEqual(
    (await model()).document,
    beforeCancel,
    "A limit failure must not apply or increase the bound automatically.",
  );
  await fill.getByRole("alert").scrollIntoViewIfNeeded();
  await screenshot("limit-recovery-dialog");
  await fill
    .getByRole("button", { name: "Raise node limit to 500 and preview again", exact: true })
    .press("Enter");
  await fill.locator('[data-testid="prefill-result"][data-prefill-status="ready"]').waitFor();
  assert.equal(await fill.locator('[data-prefill-parameter="maxNodes"]').inputValue(), "500");
  assert.equal(
    JSON.parse(await readTextControl(fill.getByTestId("prefill-parameters"))).maxNodes,
    500,
  );
  assert.deepEqual(
    await queryResult(fill),
    allExpected,
    "An explicit higher limit must return the full existing selection without truncation.",
  );
  assert.equal(await fill.locator("#prefill-apply").isEnabled(), true);
  assert.deepEqual((await model()).document, beforeCancel, "Retrying a preview must not apply it.");
  await fill.locator('[data-prefill-parameter="maxEdges"]').fill("0");
  await fill.getByTestId("prefill-preview").click();
  await fill
    .getByRole("alert")
    .filter({ hasText: /current relationship limit of 0/i })
    .waitFor();
  assert.equal(await fill.locator("#prefill-apply").isDisabled(), true);
  await fill.locator('[data-prefill-parameter="maxEdges"]').fill("1");
  assert.equal(
    await fill.getByTestId("prefill-limit-retry").count(),
    0,
    "Changing a setting clears the previous recovery action.",
  );
  await fill.getByTestId("prefill-preview").click();
  await fill
    .getByRole("alert")
    .filter({ hasText: /current relationship limit of 1/i })
    .waitFor();
  await fill
    .getByRole("button", {
      name: "Raise relationship limit to 1000 and preview again",
      exact: true,
    })
    .press("Enter");
  await fill.locator('[data-testid="prefill-result"][data-prefill-status="ready"]').waitFor();
  assert.equal(await fill.locator('[data-prefill-parameter="maxEdges"]').inputValue(), "1000");
  assert.equal(
    JSON.parse(await readTextControl(fill.getByTestId("prefill-parameters"))).maxEdges,
    1000,
  );
  assert.deepEqual(await queryResult(fill), allExpected);
  await ui.keyboard.press("Escape");
  await fill.waitFor({ state: "hidden" });
  assert.equal(await ui.getByTestId("prefill-limit-retry").count(), 0);
  assert.deepEqual(
    (await model()).document,
    beforeCancel,
    "Failed/cancelled previews must not write model or view data.",
  );
  observations.limitRecovery = {
    nodeMaximum: 500,
    relationshipMaximum: 1000,
    explicitRetryOnly: true,
    noWrites: true,
  };

  phase = "saved reusable source";
  const sourceName = "Reusable order process";
  const sourceDialog = await newView(sourceName);
  await sourceDialog.getByTestId("prefill-save-source").check();
  await preview(sourceDialog);
  const sourceExpected = await queryResult(sourceDialog);
  await sourceDialog.locator("#view-submit").click();
  await sourceDialog.waitFor({ state: "hidden" });
  await waitSaved();
  after = await waitModel((snapshot) => !!namedView(snapshot, sourceName)?.sources?.length);
  const sourceView = namedView(after, sourceName);
  assert(sourceView);
  assert.equal(sourceView.sources?.length, 1);
  assert.equal(
    sourceView.generation?.policy,
    "review",
    "New saved recipes default to reviewed updates.",
  );
  assert.equal(sourceView.sources?.[0]?.recipe?.id, "archimate.event-process");
  assert(
    sourceView.sources?.[0]?.expression?.includes("order-start"),
    "A saved source must retain the selected anchor.",
  );
  assert.deepEqual(members(sourceView), sourceExpected);
  assertCanonical(after);
  const sourceDefinition = structuredClone(sourceView.sources);
  await ui.goto(`${app.url}/?model=${modelId}&view=${sourceView.id}`);
  await ui.locator("#new-view:not([disabled])").waitFor();
  const repeatSource = await openFill();
  await repeatSource.getByTestId("prefill-save-source").check();
  await preview(repeatSource);
  await repeatSource.locator("#prefill-apply").click();
  await repeatSource.waitFor({ state: "hidden" });
  await waitSaved();
  after = await model();
  assert.deepEqual(
    viewById(after, sourceView.id).sources,
    sourceDefinition,
    "Saving identical query settings must reuse the source instead of duplicating it.",
  );
  const refreshed = await service.apply(modelId, {
    expectedRevision: after.document.revision,
    expectedChecksum: after.checksum,
    operations: [
      node("followup-process", "process", "Send order receipt"),
      edge("finished-followup", "triggering", "order-finished", "followup-process"),
    ],
  });
  canonical = {
    entities: structuredClone(refreshed.document.entities),
    relationships: structuredClone(refreshed.document.relationships),
  };
  await ui.goto(`${app.url}/?model=${modelId}&view=${sourceView.id}`);
  await ui.locator("#new-view:not([disabled])").waitFor();
  assert.equal(
    (await model()).checksum,
    refreshed.checksum,
    "Opening a review view preserves saved membership until Apply.",
  );
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#refresh-view-sources").click();
  const updates = ui.locator("#view-evolution-dialog");
  await updates.locator(':scope[data-review-state="ready"]').waitFor();
  assert.equal(
    (await model()).checksum,
    refreshed.checksum,
    "Checking a saved recipe must be read-only.",
  );
  await updates.getByTestId("view-update-apply").click();
  await updates.locator(':scope[data-review-state="applied"]').waitFor();
  await updates.getByRole("button", { name: "Done", exact: true }).click();
  after = await waitModel((snapshot) =>
    members(viewById(snapshot, sourceView.id)).nodeIds.includes("followup-process"),
  );
  assert.deepEqual(viewById(after, sourceView.id).sources, sourceDefinition);
  assertCanonical(after);
  observations.savedSource = { refreshedExistingObjects: true, unchangedQuery: true };

  phase = "namespaced SAFe team in a combined model";
  const teamName = "Orders team delivery";
  const teamDialog = await newView(
    teamName,
    "safe:work",
    "safe.team-delivery",
    "team",
    "delivery-team",
  );
  assert.equal(
    await teamDialog.locator('[data-prefill-parameter="team"] option[value="order-start"]').count(),
    0,
  );
  await preview(teamDialog);
  const teamExpected = await queryResult(teamDialog);
  assert.deepEqual(teamExpected.nodeIds, ["delivery-art", "delivery-team", "local-story"]);
  assert(
    !teamExpected.nodeIds.includes("sibling-team"),
    "Parent ART context must not expand into sibling teams.",
  );
  await screenshot("safe-team-query-dialog");
  await teamDialog.locator("#view-submit").click();
  await teamDialog.waitFor({ state: "hidden" });
  await waitSaved();
  after = await waitModel((snapshot) => !!namedView(snapshot, teamName));
  const teamView = namedView(after, teamName);
  assert(teamView);
  assert.deepEqual(members(teamView), teamExpected);
  assertCanonical(after);
  observations.namespacedSafe = { ...teamExpected, parentDoesNotExpandSiblings: true };

  phase = "standalone SAFe model";
  const standaloneId = "view-prefill-standalone-safe";
  let standalone = await service.createModel({
    id: standaloneId,
    name: "Standalone SAFe query verification",
    profileId: "safe",
  });
  standalone = await service.apply(standaloneId, {
    expectedRevision: standalone.document.revision,
    expectedChecksum: standalone.checksum,
    operations: [
      node("standalone-art", "art", "Standalone Orders ART"),
      node("standalone-team", "agileTeam", "Standalone order team"),
      node("standalone-story", "story", "Standalone order story"),
      edge("standalone-organizes", "organizes", "standalone-art", "standalone-team"),
      edge("standalone-delivers", "delivers", "standalone-team", "standalone-story"),
    ],
  });
  const standaloneCanonical = structuredClone(standalone.document);
  await ui.goto(`${app.url}/?model=${standaloneId}&view=main`);
  await ui.locator("#new-view:not([disabled])").waitFor();
  const standaloneDialog = await newView(
    "Standalone team delivery",
    "work",
    "safe.team-delivery",
    "team",
    "standalone-team",
  );
  await preview(standaloneDialog);
  const standaloneExpected = await queryResult(standaloneDialog, standaloneId);
  assert.deepEqual(standaloneExpected.nodeIds, [
    "standalone-art",
    "standalone-story",
    "standalone-team",
  ]);
  assert.deepEqual(standaloneExpected.edgeIds, ["standalone-delivers", "standalone-organizes"]);
  await standaloneDialog.locator("#view-submit").click();
  await standaloneDialog.waitFor({ state: "hidden" });
  await waitSaved();
  standalone = await service.getModel(standaloneId);
  const standaloneView = namedView(standalone, "Standalone team delivery");
  assert(standaloneView);
  assert.deepEqual(members(standaloneView), standaloneExpected);
  assert.deepEqual(standalone.document.entities, standaloneCanonical.entities);
  assert.deepEqual(standalone.document.relationships, standaloneCanonical.relationships);
  observations.standaloneSafe = standaloneExpected;
  await ui.goto(`${app.url}/?model=${modelId}&view=${eventViewId}`);
  await ui.locator("#new-view:not([disabled])").waitFor();

  phase = "fit while canvas is temporarily unmeasured";
  const mount = ui.locator("#canvas-host > .diagram-mount");
  await mount.locator("svg.sprotty-graph").waitFor();
  const resizeMount = (width: string) =>
    mount.evaluate(async (element, nextWidth) => {
      (element as HTMLElement).style.width = nextWidth;
      window.dispatchEvent(new Event("workspace-layout-change"));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    }, width);
  await resizeMount("0px");
  assert.equal(await mount.evaluate((element) => element.getBoundingClientRect().width), 0);
  await ui.locator("#zoom-fit").click();
  await ui.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  assert.deepEqual(
    await mount
      .locator("[transform]")
      .evaluateAll((elements) =>
        elements
          .map((element) => element.getAttribute("transform"))
          .filter((value) => /NaN|Infinity/.test(value ?? "")),
      ),
    [],
    "Fitting a zero-width canvas must preserve a finite viewport.",
  );
  await resizeMount("");
  await ui.locator("#zoom-fit").click();
  observations.zeroSizeCanvas = { finiteViewport: true };

  phase = "narrow dialog and keyboard cancellation";
  await ui.setViewportSize({ width: 390, height: 844 });
  await ui.locator('#sidebar[data-collapsed="true"]').waitFor();
  const narrow = await newView("Narrow query", "business");
  const bounds = await narrow.boundingBox();
  assert(
    bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390,
    "The prefill dialog must fit a narrow viewport.",
  );
  assert.equal(
    await narrow.evaluate((element) => element.scrollWidth <= element.clientWidth),
    true,
    "The dialog must not require horizontal scrolling.",
  );
  await screenshot("narrow-prefill-dialog");
  await ui.keyboard.press("Escape");
  await narrow.waitFor({ state: "hidden" });
  assert.equal(namedView(await model(), "Narrow query"), undefined);
  assert.deepEqual(errors, [], "Browser must not log uncaught errors.");
  assert.deepEqual(cspViolations, [], "Prefill must work under the production CSP.");
  for (const file of ["failure-model.json", "failure.png", "failure-body.txt", "failure.json"])
    await rm(path.join(artifacts, file), { force: true });
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ status: "passed", observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(
    `${JSON.stringify({ status: "passed", artifacts, observations }, null, 2)}\n`,
  );
} catch (error) {
  if (app)
    await writeFile(
      path.join(artifacts, "failure-model.json"),
      JSON.stringify(await app.service.getModel(modelId), null, 2),
    ).catch(() => undefined);
  if (page) {
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
    await writeFile(
      path.join(artifacts, "failure-body.txt"),
      await page
        .locator("body")
        .textContent()
        .then((text) => text ?? "unavailable")
        .catch(() => "unavailable"),
    );
  }
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, cspViolations, observations }, null, 2),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
