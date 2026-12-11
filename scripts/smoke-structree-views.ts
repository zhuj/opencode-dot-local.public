/** Native Structree typed-view browser regression. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { DiagramView, ModelSnapshot, Profile } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { GraphQueryRequest, GraphQuerySelection } from "#diagram/graph-query.js";
import { startServer } from "#diagram/server/api.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.STRUCTREE_VIEWS_ARTIFACTS ?? path.join(repository, ".tmp/structree-views-smoke");
await mkdir(artifacts, { recursive: true });
const native = await workflowFixture();
const modelId = "structree-views-ui";
const recipeId = "structree.requirements-coverage";
const viewTypeId = "requirements-coverage";
const sourceRecords: Array<{ type: string; id: string }> = [];
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "native fixture";
const errors: string[] = [];
const cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
const now = new Date("2026-11-28T12:00:00.000Z");

async function record(type: string, id: string, title: string, fields: Record<string, unknown>) {
  await native.framework.create(
    type,
    {
      id,
      name: id,
      title,
      description: "Synthetic browser regression fixture",
      createdAt: now,
      updatedAt: now,
      retiredAt: null,
      tags: {},
      metadata: {},
      ...fields,
    },
    `# ${title}\n\nExample data for the Structree view review.\n`,
  );
  sourceRecords.push({ type, id });
}
async function sourceBytes() {
  return Object.fromEntries(
    await Promise.all(
      sourceRecords.map(async ({ type, id }) => {
        const source = await native.framework.get(type, id);
        assert(!source.partial, `The synthetic ${type}/${id} source must remain fully valid.`);
        return [
          `${type}/${id}`,
          await readFile(path.join(native.framework.config.root, source.path), "utf8"),
        ];
      }),
    ),
  );
}
const members = (view: DiagramView) => ({
  nodeIds: Object.values(view.nodes)
    .map((node) => node.entityId)
    .sort(),
  edgeIds: Object.values(view.edges)
    .map((edge) => edge.relationshipId)
    .sort(),
});
const selected = (value: GraphQuerySelection) => ({
  nodeIds: [...new Set([...value.nodeIds, ...value.contextNodeIds])].sort(),
  edgeIds: [...value.edgeIds].sort(),
});
function viewOf(snapshot: ModelSnapshot, viewId: string) {
  const view = snapshot.document.views[viewId];
  assert(view, `Expected view ${viewId} to exist.`);
  return view;
}
function semanticRecords(snapshot: ModelSnapshot, profile: Profile) {
  const views = new Set(
    profile.nodeTypes.filter((type) => type.special === "view").map((type) => type.id),
  );
  const entities = Object.fromEntries(
    Object.entries(snapshot.document.entities).filter(([, entity]) => !views.has(entity.type)),
  );
  const ids = new Set(Object.keys(entities));
  return {
    entities,
    relationships: Object.fromEntries(
      Object.entries(snapshot.document.relationships).filter(
        ([, relationship]) => ids.has(relationship.sourceId) && ids.has(relationship.targetId),
      ),
    ),
  };
}

try {
  await record("project", "orders", "Orders modernization", { relations: { partOf: null } });
  await record("project", "integration", "External integration", { relations: { partOf: null } });
  await record("project_goal", "reliable-orders", "Reliable order decisions", {
    relations: { project: "orders", partOf: null },
  });
  for (const [id, title, project] of [
    ["gap", "Agreed requirement · scenario missing", "orders"],
    ["covered", "Requirement covered by external scenario", "orders"],
    ["feature-only", "Requirement linked through a feature", "orders"],
    ["other-project", "Other project requirement", "integration"],
  ] as const)
    await record("prr", id, title, {
      requirements: {
        scope: title,
        status: id === "gap" ? "accepted" : "proposed",
        ...(id === "gap"
          ? {
              acceptedAt: now.toISOString(),
              source: { root: "project", path: "reviews/agreement.md" },
            }
          : {}),
      },
      relations: {
        project,
        partOf: null,
        dependsOn: [],
        commitment: { goals: project === "orders" ? ["reliable-orders"] : [] },
      },
    });
  await record("feature", "review-orders", "Review order decisions", {
    relations: {
      project: "orders",
      commitment: { goals: ["reliable-orders"], requirements: ["feature-only"] },
    },
  });
  await record("scenario", "external-confirmation", "External order confirmation", {
    relations: {
      project: "integration",
      partOf: null,
      dependsOn: [],
      commitment: { features: [], requirements: ["covered"] },
    },
  });
  await record("scenario", "feature-scenario", "Review an order with missing details", {
    relations: {
      project: "orders",
      partOf: null,
      dependsOn: [],
      commitment: { features: ["review-orders"], requirements: [] },
    },
  });
  await record("scenario_acceptance_criteria", "review-criterion", "Explain the missing details", {
    relations: { scenario: "feature-scenario", dependsOn: [], requirements: ["feature-only"] },
  });
  await record("acceptance_test", "acceptance-spec", "Acceptance specification", {
    relations: { partOf: null, dependsOn: [], commitsTo: ["review-criterion"] },
  });
  await record("scenario_test", "scenario-spec", "Scenario test specification", {
    relations: { partOf: null, dependsOn: [], relatesTo: ["acceptance-spec"], commitsTo: [] },
  });
  await record("unit_test", "unit-spec", "Unit test specification", {
    relations: { partOf: null, dependsOn: [], relatesTo: ["scenario-spec"], commitsTo: [] },
  });
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: native.framework.config,
    facade: native.framework,
  });
  app = await startServer({
    ...host,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const applicationUrl = app.url;
  const service = app.service,
    backend = service.repository;
  assert(
    backend instanceof DotLocalRepository,
    "Native records require their real source repository.",
  );
  let snapshot = await service.createModel({
    id: modelId,
    name: "Structree requirements review",
    profileId: "structree",
  });
  assert.deepEqual(snapshot.document.profile, { id: "structree", version: "2.0.0" });
  const profile = service.getModelProfile(snapshot.document);
  const ids = Object.fromEntries(
    await Promise.all(
      sourceRecords.map(
        async ({ type, id }) =>
          [`${type}/${id}`, (await backend.getSource(modelId, type, id)).entityId] as const,
      ),
    ),
  );
  const sourceId = (type: string, id: string): string => {
    const value = ids[`${type}/${id}`];
    assert(value, `${type}/${id} must resolve its canonical source identity.`);
    return value;
  };
  const project = sourceId("project", "orders"),
    gap = sourceId("prr", "gap"),
    covered = sourceId("prr", "covered");
  const indirect = sourceId("prr", "feature-only"),
    other = sourceId("prr", "other-project");
  const coveringScenario = sourceId("scenario", "external-confirmation");
  const scenarioType = profile.nodeTypes.find(
    (type) =>
      type.systemId === "structree" &&
      type.sourceKind === "dot-local" &&
      type.localTypeId === "scenario",
  )?.id;
  const commitmentType = profile.edgeTypes.find(
    (type) =>
      type.systemId === "structree" &&
      type.sourceKind === "dot-local" &&
      type.localTypeId === "rel-scenario-commitment-requirements",
  )?.id;
  assert(scenarioType, "The native profile must expose scenario records.");
  assert(commitmentType, "The native profile must expose scenario-to-PRR commitments.");
  assert(
    profile.viewTypes?.some((view) => view.id === viewTypeId && view.sourceKind === "dot-local"),
  );
  snapshot = await service.apply(modelId, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: [
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: [project, gap, covered, indirect],
        includeRelations: true,
      },
    ],
  });
  assert(
    !members(viewOf(snapshot, "main")).nodeIds.includes(coveringScenario),
    "The actual covering record is absent from the starting view.",
  );
  assert(
    Object.values(snapshot.document.relationships).some(
      (edge) =>
        edge.type === commitmentType &&
        edge.sourceId === coveringScenario &&
        edge.targetId === covered,
    ),
  );
  let canonical = semanticRecords(snapshot, profile),
    canonicalBytes = await sourceBytes();
  const assertCanonical = async (current: ModelSnapshot) => {
    assert.deepEqual(
      semanticRecords(current, service.getModelProfile(current.document)),
      canonical,
      "View work must reuse native identities and leave canonical objects and relationships intact.",
    );
    assert.deepEqual(
      await sourceBytes(),
      canonicalBytes,
      "View work must not modify native Markdown bytes.",
    );
  };
  observations.fixture = {
    nativeStorage: true,
    profile: snapshot.document.profile,
    sourceRecords: sourceRecords.length,
    coveredByScenarioOutsideStartingView: true,
    featureHasNoInventedHierarchy: true,
    testsUseRecordedRelatesToChain: true,
  };

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(20_000);
  const error = (message: string) => {
    errors.push(message);
    process.stderr.write(`[${phase}] ${message}\n`);
  };
  ui.on("pageerror", (value) => error(value.message));
  ui.on("console", (value) => {
    if (value.type() === "error") error(value.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = () => service.getModel(modelId);
  const waitSaved = () =>
    ui.locator('#save-state[data-saving="false"]').filter({ hasText: /Saved/ }).waitFor();
  const waitModel = async (predicate: (current: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 20_000;
    do {
      const current = await model();
      if (predicate(current)) return current;
      await Bun.sleep(30);
    } while (Date.now() < deadline);
    throw new Error(`The model did not reach its expected state during ${phase}.`);
  };
  const namedView = (current: ModelSnapshot, name: string) =>
    Object.values(current.document.views).find((view) => view.name === name);
  const open = async (viewId = "main") => {
    await ui.goto(`${applicationUrl}/?model=${modelId}&view=${viewId}`);
    await ui.locator("#new-view:not([disabled])").waitFor({ state: "attached" });
    await waitSaved();
  };
  const newDialog = async (name: string) => {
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
    await dialog.locator("#view-preset").selectOption(viewTypeId);
    return dialog;
  };
  const expandFor = async (control: Locator) => {
    const details = control.locator("xpath=ancestor::details[1]");
    if (
      (await details.count()) &&
      !(await details.evaluate((element) => (element as HTMLDetailsElement).open))
    )
      await details.locator("summary").first().click();
  };
  const readControl = (control: Locator) =>
    control.evaluate((element) =>
      "value" in element ? String(element.value) : (element.textContent ?? ""),
    );
  const query = async (dialog: Locator) => {
    const expression = await readControl(dialog.getByTestId("prefill-query"));
    const parameters = JSON.parse(
      await readControl(dialog.getByTestId("prefill-parameters")),
    ) as NonNullable<GraphQueryRequest["parameters"]>;
    const result = await service.queryModel(modelId, {
      expression,
      parameters,
      resultKind: "selection",
    });
    assert(result.selection);
    return { expression, parameters, result: selected(result.selection) };
  };
  const preview = async (dialog: Locator) => {
    await dialog.getByTestId("prefill-preview").click();
    await dialog.locator('[data-testid="prefill-result"][data-prefill-status="ready"]').waitFor();
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  const assertGaps = (result: ReturnType<typeof selected>) => {
    assert(
      result.nodeIds.includes(project),
      "A project remains context for a scoped gap question.",
    );
    assert(result.nodeIds.includes(gap), "Agreement alone does not supply a scenario commitment.");
    assert(
      result.nodeIds.includes(indirect),
      "An indirect feature-to-scenario path does not invent the requested direct scenario commitment.",
    );
    assert(
      !result.nodeIds.includes(covered),
      "A real covering scenario must exclude the PRR even when its output type and relationship are hidden.",
    );
    assert(
      !result.nodeIds.includes(other),
      "The question stays within the selected project's PRRs.",
    );
    assert(
      !result.nodeIds.includes(coveringScenario),
      "The output filter stays in force for hidden evidence.",
    );
  };

  await open();
  phase = "typed selector and parameter form";
  const viewName = "Orders · requirements without scenario commitments";
  let dialog = await newDialog(viewName);
  const available = await dialog
    .locator("#view-preset option")
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  for (const id of [
    "project-overview",
    "feature-traceability",
    "requirements-coverage",
    "scenario-verification",
    "contracts-interfaces",
    "change-impact",
    "decisions-evidence",
    "experiment-evidence",
  ])
    assert(available.includes(id), `Ready-made native view ${id} must be offered.`);
  await dialog.getByTestId("prefill-recipe").selectOption(recipeId);
  const scope = dialog.locator('[data-prefill-parameter="scope"]');
  assert.equal(
    await scope.locator(`option[value="${coveringScenario}"]`).count(),
    0,
    "A scenario is not a project/PRR anchor.",
  );
  await scope.selectOption(project);
  await dialog.locator('[data-prefill-parameter="coverageMode"]').selectOption("withoutScenarios");
  const scenarioOutput = dialog.locator(`[data-prefill-node-type="${scenarioType}"]`);
  await expandFor(scenarioOutput);
  await scenarioOutput.uncheck();
  const commitmentOutput = dialog.locator(`[data-prefill-edge-type="${commitmentType}"]`);
  await expandFor(commitmentOutput);
  await commitmentOutput.uncheck();
  await dialog.getByTestId("prefill-save-source").check();
  await dialog.getByTestId("prefill-model-scope").waitFor();
  const beforePreview = await model();
  await preview(dialog);
  await dialog.getByTestId("prefill-gap-context").waitFor();
  const displayed = await query(dialog);
  assert(displayed.expression.includes("missingLinks"));
  assert.equal(displayed.parameters.requiresModelScope, true);
  assert.equal(
    (displayed.parameters.nodeTypes as Record<string, unknown>)[scenarioType],
    undefined,
  );
  assert.equal(
    (displayed.parameters.edgeTypes as Record<string, unknown>)[commitmentType],
    undefined,
  );
  assert.equal(
    (displayed.parameters.inspectionEdgeTypes as Record<string, unknown>)[commitmentType],
    true,
  );
  assertGaps(displayed.result);
  assert.equal(
    (await model()).checksum,
    beforePreview.checksum,
    "Browser and displayed-query previews must be read-only.",
  );
  await assertCanonical(await model());
  await dialog.evaluate((element) => {
    element.scrollTop = 0;
  });
  await screenshot("requirements-dialog-desktop");
  await expandFor(dialog.getByTestId("prefill-query"));
  await dialog.getByTestId("prefill-model-scope").scrollIntoViewIfNeeded();
  await screenshot("requirements-query-preview");
  await dialog.locator("details[open] > summary").evaluateAll((summaries) => {
    for (const summary of summaries) (summary as HTMLElement).click();
  });
  await dialog.getByTestId("prefill-result").scrollIntoViewIfNeeded();
  await screenshot("requirements-selection-preview");
  observations.coverage = {
    question: "withoutScenarios",
    projectContextRetained: true,
    missing: ["gap", "feature-only"],
    externalCoveringScenarioHonored: true,
    nodeAndEdgeOutputExclusionsHonored: true,
    previewReadOnly: true,
  };

  phase = "saved full-model query with typed output";
  await dialog.locator("#view-submit").click();
  await dialog.waitFor({ state: "hidden" });
  await waitSaved();
  snapshot = await waitModel((current) => !!namedView(current, viewName)?.sources?.length);
  const savedView = namedView(snapshot, viewName);
  assert(savedView);
  const viewId = savedView.id,
    source = savedView.sources?.[0];
  assert(source?.expression && source.recipe);
  assert.equal(savedView.viewTypeId, viewTypeId);
  assert.equal(source.viewTypeId, "general");
  assert.equal(source.recipe.id, recipeId);
  assert.equal(source.recipe.version, 1);
  assert.equal(source.recipe.parameters.scope, project);
  assert.equal(source.recipe.parameters.coverageMode, "withoutScenarios");
  assert(!source.recipe.nodeTypeIds.includes(scenarioType));
  assert(!source.recipe.edgeTypeIds.includes(commitmentType));
  assert.equal(savedView.generation?.policy, "review");
  assert.deepEqual(members(savedView), displayed.result);
  const savedSource = structuredClone(savedView.sources);
  const replay = await service.queryModel(modelId, {
    expression: source.expression,
    resultKind: "selection",
  });
  assert(replay.selection);
  assert.deepEqual(selected(replay.selection), displayed.result);
  await assertCanonical(snapshot);
  await ui.waitForFunction(
    (expectedType) =>
      (document.getElementById("view-type") as HTMLSelectElement | null)?.value === expectedType,
    viewTypeId,
  );
  await screenshot("requirements-populated-view");
  observations.savedQuery = {
    inputScope: source.viewTypeId,
    outputViewType: savedView.viewTypeId,
    storedVersion: source.recipe.version,
    policy: savedView.generation?.policy,
    replayMatchesPreview: true,
  };

  phase = "reuse last and saved query settings";
  const beforeReuse = await model();
  dialog = await newDialog("Reusable coverage settings");
  await dialog.getByRole("button", { name: "Reuse last settings", exact: true }).click();
  assert.equal(await dialog.getByTestId("prefill-recipe").inputValue(), recipeId);
  assert.equal(await dialog.locator('[data-prefill-parameter="scope"]').inputValue(), project);
  assert.equal(
    await dialog.locator('[data-prefill-parameter="coverageMode"]').inputValue(),
    "withoutScenarios",
  );
  assert.equal(
    await dialog.locator(`[data-prefill-node-type="${scenarioType}"]`).isChecked(),
    false,
  );
  await preview(dialog);
  assertGaps((await query(dialog)).result);
  await dialog.locator("#cancel-view").click();
  await dialog.waitFor({ state: "hidden" });
  dialog = await newDialog("Reuse saved requirements query");
  const savedOption = await dialog
    .getByTestId("prefill-saved-recipe")
    .locator("option")
    .evaluateAll(
      (options, name) =>
        options
          .find((option) => option.textContent?.startsWith(String(name)))
          ?.getAttribute("value"),
      viewName,
    );
  assert(savedOption);
  await dialog.getByTestId("prefill-saved-recipe").selectOption(savedOption);
  assert.equal(await dialog.locator('[data-prefill-parameter="scope"]').inputValue(), project);
  assert.equal(
    await dialog.locator('[data-prefill-parameter="coverageMode"]').inputValue(),
    "withoutScenarios",
  );
  await preview(dialog);
  assert.deepEqual((await query(dialog)).result, displayed.result);
  await ui.setViewportSize({ width: 390, height: 844 });
  await dialog.evaluate((element) => {
    element.scrollTop = 0;
  });
  const bounds = await dialog.boundingBox();
  assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390);
  assert(
    await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth),
    "The generated parameter form must fit 390px without horizontal scrolling.",
  );
  await screenshot("requirements-dialog-mobile");
  await dialog.locator('[data-prefill-parameter="scope"]').scrollIntoViewIfNeeded();
  await screenshot("requirements-parameters-mobile");
  await dialog.locator("#cancel-view").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    (await model()).checksum,
    beforeReuse.checksum,
    "Reusing and cancelling settings does not create a view or rewrite its source.",
  );
  observations.reuse = {
    lastSettings: true,
    savedRecipe: true,
    outputFiltersRetained: true,
    cancelledWithoutWrites: true,
    mobileWidth: 390,
  };

  phase = "native evidence update and explicit review";
  await ui.setViewportSize({ width: 1440, height: 1000 });
  await record("scenario", "new-gap-coverage", "Newly recorded acceptance scenario", {
    relations: {
      project: "orders",
      partOf: null,
      dependsOn: [],
      commitment: { features: [], requirements: ["gap"] },
    },
  });
  snapshot = await backend.reconcile(modelId);
  canonical = semanticRecords(snapshot, service.getModelProfile(snapshot.document));
  canonicalBytes = await sourceBytes();
  assert(
    members(viewOf(snapshot, viewId)).nodeIds.includes(gap),
    "Review policy keeps the saved occurrence until the user applies the proposed change.",
  );
  await open(viewId);
  const beforeReview = await model();
  assert(members(viewOf(beforeReview, viewId)).nodeIds.includes(gap));
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#refresh-view-sources").click();
  const updates = ui.locator("#view-evolution-dialog");
  await updates.locator(':scope[data-review-state="ready"]').waitFor();
  assert.equal(
    (await model()).checksum,
    beforeReview.checksum,
    "Checking native source changes is read-only.",
  );
  await screenshot("requirements-update-review");
  await updates.getByTestId("view-update-apply").click();
  await updates.locator(':scope[data-review-state="applied"]').waitFor();
  await updates.getByRole("button", { name: "Done", exact: true }).click();
  snapshot = await waitModel((current) => !members(viewOf(current, viewId)).nodeIds.includes(gap));
  assert(members(viewOf(snapshot, viewId)).nodeIds.includes(indirect));
  assert(!members(viewOf(snapshot, viewId)).nodeIds.includes(covered));
  assert(
    snapshot.document.entities[gap],
    "Resolving a gap removes its generated view occurrence, not the native requirement.",
  );
  assert.deepEqual(
    viewOf(snapshot, viewId).sources,
    savedSource,
    "Review reuses the frozen General-scope query and its typed output choices.",
  );
  await assertCanonical(snapshot);
  const afterQuery = await service.queryModel(modelId, {
    expression: source.expression,
    resultKind: "selection",
  });
  assert(afterQuery.selection);
  assert.deepEqual(members(viewOf(snapshot, viewId)), selected(afterQuery.selection));
  observations.review = {
    nativeEvidenceChanged: true,
    savedMembershipPreservedUntilApply: true,
    checkReadOnly: true,
    resolvedGapRemovedFromView: true,
    nativeRequirementPreserved: true,
    frozenQueryUnchanged: true,
  };

  assert.deepEqual(errors, [], "The real browser must not report uncaught or console errors.");
  assert.deepEqual(cspViolations, [], "The Structree workflow must work under the production CSP.");
  for (const file of ["failure-model.json", "failure.png", "failure-body.txt", "failure.json"])
    await rm(path.join(artifacts, file), { force: true });
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ status: "passed", observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(
    `${JSON.stringify({ status: "passed", artifacts, observations, errors, cspViolations }, null, 2)}\n`,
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
    JSON.stringify({ phase, error: String(error), observations, errors, cspViolations }, null, 2),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await native.close();
}
