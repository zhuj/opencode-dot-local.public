/** Expand existing view membership from selection using the real browser and jq worker. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { DiagramView, ModelSnapshot, Operation, Profile } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import type { OccurrenceSupport } from "#diagram/view-evolution/contracts.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable after building the editor.");
const directory = await mkdtemp(path.join(tmpdir(), "view-expansion-ui-"));
const artifacts =
  process.env.VIEW_EXPANSION_ARTIFACTS ?? path.join(repository, ".tmp/view-expansion-ui");
await mkdir(artifacts, { recursive: true });
await mkdir(path.join(directory, "profiles"));
const typeIds = ["task", "deliverable", "excluded"];
const profile: Profile = {
  id: "expansion-fixture",
  version: "1.0.0",
  label: "Expansion examples",
  description: "One-hop and multiple-anchor browser fixture.",
  nodeTypes: typeIds.map((id) => ({ id, label: id, shape: "rect" as const, color: "#395989" })),
  edgeTypes: [
    { id: "links", label: "Links to", sources: typeIds, targets: typeIds },
    { id: "blocks", label: "Blocks", sources: typeIds, targets: typeIds },
  ],
  constraints: [],
  viewTypes: [
    {
      id: "work-only",
      label: "Work only",
      nodeTypes: ["task", "deliverable"],
      edgeTypes: ["links", "blocks"],
    },
  ],
};
await writeFile(path.join(directory, "profiles/expansion.json"), JSON.stringify(profile));
const modelId = "expand-existing";
const app = await startServer({
  dataDirectory: path.join(directory, "models"),
  profileDirectory: path.join(directory, "profiles"),
  port: 0,
  publicDirectory: path.join(repository, "dist/editor"),
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  cspViolations: unknown[] = [];
const members = (view: DiagramView) => ({
  nodes: [...new Set(Object.values(view.nodes).map((node) => node.entityId))].sort(),
  edges: [...new Set(Object.values(view.edges).map((edge) => edge.relationshipId))].sort(),
});
try {
  const initial = await app.service.createModel({
    id: modelId,
    name: "Expand current view",
    profileId: profile.id,
  });
  const viewId = Object.keys(initial.document.views)[0];
  assert(viewId);
  const operations: Operation[] = [{ kind: "setViewType", viewId, viewTypeId: "work-only" }];
  for (const [id, type, label] of [
    ["a", "task", "Anchor Alpha"],
    ["b", "task", "Anchor Beta"],
    ["c", "task", "First neighbor"],
    ["d", "deliverable", "Blocked delivery"],
    ["e", "task", "Second neighbor"],
    ["x", "excluded", "Outside view type"],
    ["z", "task", "Unrelated"],
  ] as const)
    operations.push({ kind: "createEntity", entity: { id, type, label, properties: {} } });
  for (const [id, type, sourceId, targetId] of [
    ["ab", "links", "a", "b"],
    ["ac", "links", "a", "c"],
    ["ce", "links", "c", "e"],
    ["bd", "blocks", "b", "d"],
    ["ax", "links", "a", "x"],
  ] as const)
    operations.push({
      kind: "createRelationship",
      relationship: { id, type, sourceId, targetId, label: id, properties: {} },
    });
  for (const [id, entityId, x] of [
    ["na", "a", 60],
    ["na2", "a", 310],
    ["nb", "b", 560],
  ] as const)
    operations.push({
      kind: "addNodeOccurrence",
      viewId,
      occurrence: { id, entityId, x, y: 140, width: 150, height: 75 },
    });
  const seeded = await app.service.apply(modelId, {
    expectedRevision: initial.document.revision,
    expectedChecksum: initial.checksum,
    operations,
  });
  const original = structuredClone(seeded.document);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-zygote",
      "--use-gl=angle",
      "--use-angle=swiftshader",
    ],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  const ui = page;
  ui.setDefaultTimeout(20_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(ui, cspViolations);
  const dialog = () => ui.locator("#view-expansion-dialog[open]");
  const read = () => app.service.getModel(modelId);
  const waitModel = async (check: (snapshot: ModelSnapshot) => boolean) => {
    const until = Date.now() + 20_000;
    do {
      const snapshot = await read();
      if (check(snapshot)) return snapshot;
      await Bun.sleep(40);
    } while (Date.now() < until);
    throw new Error(`Saved model did not reach the expected state during ${phase}.`);
  };
  const waitRendered = (count: number) =>
    ui.waitForFunction(
      (expected) => document.querySelectorAll(".workspace-node[data-node-id]").length === expected,
      count,
    );
  // The canvas virtualizes offscreen nodes. Wait for the accepted revision while
  // checking complete membership through the saved document below.
  const waitRevision = (snapshot: ModelSnapshot) =>
    ui.waitForFunction(
      (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
      snapshot.document.revision,
    );
  const chooseTypes = async (values: string[]) => {
    const checklist = dialog()
      .getByRole("group", { name: "Relationship types", exact: true })
      .and(ui.locator("fieldset"));
    const search = checklist.getByLabel("Filter Relationship types by name", { exact: true });
    await search.fill("");
    const clear = checklist.getByRole("button", { name: /^Clear matches/ });
    if (await clear.isEnabled()) await clear.click();
    for (const value of values) {
      await search.fill(value === "links" ? "Links to" : "Blocks");
      await checklist.locator(`input[data-choice-id="${value}"]`).check();
    }
    await search.fill("");
  };
  const preview = async () => {
    await dialog().getByRole("button", { name: "Preview expansion", exact: true }).click();
    const ready = dialog().locator('#view-expansion-preview[data-state="ready"]');
    await ready.waitFor();
    assert.equal(
      await ready.locator("h3").evaluate((heading) => document.activeElement === heading),
      true,
      "A completed preview brings its review heading into keyboard focus.",
    );
  };
  const rightClick = async (node: Locator) => {
    await node.click({ button: "right" });
    await ui.getByRole("menuitem", { name: "Expand view…", exact: true }).click();
    await dialog().waitFor();
  };
  const apply = async () => {
    await dialog().getByRole("button", { name: "Add to view", exact: true }).click();
    await dialog().waitFor({ state: "detached" });
  };
  const assertPreserved = (snapshot: ModelSnapshot) => {
    assert.deepEqual(
      snapshot.document.entities,
      original.entities,
      "Expansion must not create or edit model objects.",
    );
    assert.deepEqual(
      snapshot.document.relationships,
      original.relationships,
      "Expansion must reuse existing relationships.",
    );
    const view = snapshot.document.views[viewId];
    assert(view);
    for (const [id, occurrence] of Object.entries(original.views[viewId]?.nodes ?? {}))
      assert.deepEqual(
        view.nodes[id],
        occurrence,
        `Existing occurrence ${id} retains its geometry.`,
      );
    assert.equal(
      view.sources,
      original.views[viewId]?.sources,
      "Expansion does not install saved query sources.",
    );
    assert.equal(view.viewTypeId, "work-only");
  };
  await ui.goto(`${app.url}/?model=${modelId}&view=${viewId}`);
  await waitRendered(3);

  phase = "single anchor context expansion";
  await rightClick(ui.locator('[data-node-id="node:na"]'));
  await dialog().getByLabel("Incoming levels", { exact: true }).fill("0");
  await dialog().getByLabel("Outgoing levels", { exact: true }).fill("1");
  await chooseTypes(["links"]);
  await preview();
  assert.equal(
    await dialog().getByRole("button", { name: "Add to view", exact: true }).isEnabled(),
    true,
  );
  await ui.screenshot({ path: path.join(artifacts, "desktop-preview.png"), fullPage: true });
  await ui.setViewportSize({ width: 420, height: 900 });
  await ui.screenshot({ path: path.join(artifacts, "narrow-preview.png"), fullPage: true });
  await ui.setViewportSize({ width: 1440, height: 1050 });
  await apply();
  let saved = await waitModel((snapshot) =>
    members(snapshot.document.views[viewId] as DiagramView).nodes.includes("c"),
  );
  assert.deepEqual(members(saved.document.views[viewId] as DiagramView), {
    nodes: ["a", "b", "c"],
    edges: ["ab", "ac"],
  });
  assertPreserved(saved);
  await waitRevision(saved);
  console.log("SINGLE_ANCHOR_TYPED_EXPANSION_OK");

  phase = "repeat expansion is a no-op";
  await ui.locator('[data-node-id="node:na"]').dblclick();
  await ui.locator('#node-action-dialog[open] [data-node-action="expand-view"]').click();
  await dialog().waitFor();
  await dialog().getByLabel("Incoming levels", { exact: true }).fill("0");
  await dialog().getByLabel("Outgoing levels", { exact: true }).fill("1");
  await chooseTypes(["links"]);
  await preview();
  assert.equal(
    await dialog().getByRole("button", { name: "Add to view", exact: true }).isEnabled(),
    false,
  );
  await dialog().getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal((await read()).checksum, saved.checksum, "A no-op preview never writes.");
  console.log("NODE_ACTION_AND_NO_DUPLICATE_MEMBERS_OK");

  phase = "multiple selected anchors";
  await ui.locator('[data-node-id="node:na"]').click();
  await ui.locator('[data-node-id="node:na2"]').click({ modifiers: ["Shift"] });
  await ui.locator('[data-node-id="node:nb"]').click({ modifiers: ["Shift"] });
  await rightClick(ui.locator('[data-node-id="node:na"]'));
  await dialog()
    .locator("summary")
    .filter({ hasText: /^Starting nodes/ })
    .click();
  const starts = dialog()
    .getByRole("group", { name: "Starting nodes", exact: true })
    .and(ui.locator("fieldset"));
  assert.equal(
    await starts.locator("input[data-choice-id]:checked").count(),
    2,
    "Repeated occurrences deduplicate to two selected identities.",
  );
  await dialog().getByLabel("Incoming levels", { exact: true }).fill("0");
  await dialog().getByLabel("Outgoing levels", { exact: true }).fill("1");
  await chooseTypes(["blocks"]);
  await preview();
  await apply();
  saved = await waitModel((snapshot) =>
    members(snapshot.document.views[viewId] as DiagramView).nodes.includes("d"),
  );
  assert.deepEqual(members(saved.document.views[viewId] as DiagramView), {
    nodes: ["a", "b", "c", "d"],
    edges: ["ab", "ac", "bd"],
  });
  assertPreserved(saved);
  await waitRevision(saved);
  console.log("MULTIPLE_ANCHORS_AND_RELATIONSHIP_SET_OK");

  phase = "raw jq validation and apply";
  await ui.locator('[data-node-id="node:na"]').click();
  await rightClick(ui.locator('[data-node-id="node:na"]'));
  await dialog().getByRole("button", { name: "To jq", exact: true }).click();
  const jq = dialog().getByLabel("Expansion query (jq)", { exact: true });
  assert.equal(await jq.getAttribute("readonly"), null);
  await jq.fill("{nodeIds:[}");
  await dialog().getByRole("button", { name: "Preview expansion", exact: true }).click();
  await dialog().locator('#view-expansion-preview[data-state="error"]').waitFor();
  assert.equal(
    await dialog().getByRole("button", { name: "Add to view", exact: true }).isEnabled(),
    false,
  );
  await jq.fill('{nodeIds:["x"],edgeIds:[]}');
  await dialog().getByRole("button", { name: "Preview expansion", exact: true }).click();
  await dialog().locator('#view-expansion-preview[data-state="error"]').waitFor();
  assert.equal(
    await dialog().getByRole("button", { name: "Add to view", exact: true }).isEnabled(),
    false,
  );
  assert.equal(
    (await read()).checksum,
    saved.checksum,
    "Invalid and out-of-scope queries never write.",
  );
  await jq.fill('{nodeIds:($selected + ["e"]),edgeIds:["ce"]}');
  await preview();
  // Another client changes the view after preview; that reviewed snapshot must
  // not authorize additions against a different current model version.
  phase = "stale expansion preview";
  const beforeRename = await read();
  const renamed = await app.service.apply(modelId, {
    expectedRevision: beforeRename.document.revision,
    expectedChecksum: beforeRename.checksum,
    operations: [{ kind: "renameView", viewId, name: "Live review view" }],
  });
  await waitRevision(renamed);
  const add = dialog().getByRole("button", { name: "Add to view", exact: true });
  if (await add.isEnabled()) {
    await add.click();
    await ui.waitForFunction(() =>
      /changed/i.test(document.querySelector("#view-expansion-dialog")?.textContent ?? ""),
    );
  }
  assert.equal(
    (await read()).checksum,
    renamed.checksum,
    "A stale expansion preview never writes.",
  );
  await preview();
  await apply();
  saved = await waitModel((snapshot) =>
    members(snapshot.document.views[viewId] as DiagramView).nodes.includes("e"),
  );
  assert.deepEqual(members(saved.document.views[viewId] as DiagramView), {
    nodes: ["a", "b", "c", "d", "e"],
    edges: ["ab", "ac", "bd", "ce"],
  });
  assertPreserved(saved);
  await waitRevision(saved);
  console.log("RAW_JQ_AND_TYPED_SCOPE_VALIDATION_OK");

  phase = "generated membership keeps source support";
  const generatedId = "generated-anchors";
  const beforeGenerated = await read();
  const createdGenerated = await app.service.apply(modelId, {
    expectedRevision: beforeGenerated.document.revision,
    expectedChecksum: beforeGenerated.checksum,
    operations: [
      {
        kind: "createView",
        viewId: generatedId,
        name: "Generated anchors",
        viewTypeId: "work-only",
      },
    ],
  });
  const generatedBase = await app.service.setViewSources(modelId, generatedId, {
    expectedRevision: createdGenerated.document.revision,
    expectedChecksum: createdGenerated.checksum,
    sources: [
      { id: "anchors", name: "Selected anchors", expression: '{nodeIds:["a","b"],edgeIds:[]}' },
    ],
  });
  const generatedView = structuredClone(generatedBase.document.views[generatedId]);
  assert(generatedView?.generation);
  assert.deepEqual(members(generatedView), { nodes: ["a", "b"], edges: [] });
  for (const node of Object.values(generatedView.nodes))
    assert.equal(generatedView.generation.support.nodes[node.id]?.manual, false);
  await ui.goto(`${app.url}/?model=${modelId}&view=${generatedId}`);
  await waitRendered(2);
  await rightClick(ui.locator('[data-entity-id="a"][data-node-id]').first());
  await dialog().getByLabel("Incoming levels", { exact: true }).fill("0");
  await dialog().getByLabel("Outgoing levels", { exact: true }).fill("1");
  await chooseTypes(["links"]);
  await preview();
  await apply();
  const generatedExpanded = await waitModel((snapshot) =>
    members(snapshot.document.views[generatedId] as DiagramView).nodes.includes("c"),
  );
  const expandedView = generatedExpanded.document.views[generatedId];
  assert(expandedView?.generation);
  assert.deepEqual(members(expandedView), { nodes: ["a", "b", "c"], edges: ["ab", "ac"] });
  assert.deepEqual(expandedView.sources, generatedView.sources, "Saved rules are preserved.");
  for (const [id, occurrence] of Object.entries(generatedView.nodes)) {
    assert.deepEqual(
      expandedView.nodes[id],
      occurrence,
      "Existing generated placements stay in place.",
    );
    const beforeSupport: OccurrenceSupport | undefined = generatedView.generation.support.nodes[id];
    const afterSupport: OccurrenceSupport | undefined = expandedView.generation.support.nodes[id];
    assert.equal(
      afterSupport?.manual,
      false,
      "Adding relationships must not make existing generated endpoints manual.",
    );
    assert.deepEqual(
      afterSupport?.sourceIds,
      beforeSupport?.sourceIds,
      "Existing generated endpoints retain source support.",
    );
  }
  assert.deepEqual(generatedExpanded.document.entities, original.entities);
  assert.deepEqual(generatedExpanded.document.relationships, original.relationships);
  console.log("GENERATED_SOURCE_MEMBERSHIP_PRESERVED_OK");

  phase = "all-model guard";
  await ui.goto(`${app.url}/?model=${modelId}&view=%40all`);
  await ui.locator('[data-entity-id="a"][data-node-id]').first().waitFor();
  await ui.locator('[data-entity-id="a"][data-node-id]').first().click({ button: "right" });
  await ui.locator("#canvas-context-menu").waitFor({ state: "visible" });
  assert.equal(await ui.getByRole("menuitem", { name: "Expand view…", exact: true }).count(), 0);
  await ui.keyboard.press("Escape");
  await ui.locator('[data-entity-id="a"][data-node-id]').first().dblclick();
  await ui.locator("#node-action-dialog[open]").waitFor();
  assert.equal(await ui.locator('#node-action-dialog [data-node-action="expand-view"]').count(), 0);
  assert.deepEqual(errors, [], "Expansion must not throw uncaught browser errors.");
  assert.deepEqual(cspViolations, [], "Expansion queries preserve the application CSP.");
  await ui.screenshot({ path: path.join(artifacts, "expanded-view.png"), fullPage: true });
  console.log("VIEW_EXPANSION_UI_OK");
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true });
    console.error(
      "VIEW_EXPANSION_UI_FAILED",
      phase,
      await page.locator("#view-expansion-dialog, #canvas-status").allTextContents(),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
