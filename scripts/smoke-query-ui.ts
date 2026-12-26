import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";
import { checkControlSpacing } from "./editor-spacing-checks.ts";

// Build first, then run with CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-query-ui.ts.
const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath)
  throw new Error("Set CHROMIUM_PATH to a Chromium executable before running the UI smoke.");
const artifacts = process.env.QUERY_UI_ARTIFACTS ?? path.join(repository, ".tmp/query-ui-smoke");
await mkdir(artifacts, { recursive: true });

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "query-ui-browser-"));
  const app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const base = await app.service.createModel({
    id: "query-ui",
    name: "Query UI browser",
    profileId: "mindmap",
  });
  const viewId = Object.keys(base.document.views)[0];
  assert(viewId, "The fixture creates an initial view.");
  const operations: Operation[] = [
    {
      kind: "setFlexCardType",
      typeName: "risk",
      definition: {
        name: "Risk",
        schema: {
          type: "object",
          properties: { score: { type: "number" } },
          required: ["score"],
          additionalProperties: false,
        },
      },
    },
  ];
  for (const [id, label, team, score] of [
    ["a", "Alpha", "platform", 1],
    ["b", "Beta", "finance", 4],
    ["c", "Gamma", "platform", 2],
    ["d", "Delta", "platform", 5],
  ] as const) {
    operations.push({
      kind: "createEntity",
      entity: {
        id,
        type: "topic",
        label,
        properties: {},
        metadata: { team },
        tags: { status: "active" },
        flex: [{ type: "risk", card: { score } }],
      },
    });
  }
  for (const [id, entityId, x] of [
    ["na", "a", 40],
    ["nb", "b", 260],
    ["nc", "c", 480],
    ["na2", "a", 700],
  ] as const) {
    operations.push({
      kind: "addNodeOccurrence",
      viewId,
      occurrence: { id, entityId, x, y: 100, width: 150, height: 75 },
    });
  }
  operations.push({
    kind: "createRelationship",
    relationship: {
      id: "ab",
      type: "parent",
      sourceId: "a",
      targetId: "b",
      label: "Parent",
      properties: {},
    },
  });
  operations.push({
    kind: "addEdgeOccurrence",
    viewId,
    occurrence: {
      id: "eab",
      relationshipId: "ab",
      sourceOccurrenceId: "na",
      targetOccurrenceId: "nb",
    },
  });
  await app.service.apply("query-ui", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
  return { app, viewId, directory };
}

const { app, viewId, directory } = await fixture();
const url = app.url;
const browser = await chromium
  .launch({
    executablePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-zygote",
      "--use-gl=angle",
      "--use-angle=swiftshader",
    ],
  })
  .catch(async (error) => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
    throw error;
  });
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
const errors: string[] = [];
const consoleErrors: string[] = [];
const cspViolations: unknown[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") {
    consoleErrors.push(message.text());
    console.log("BROWSER_CONSOLE", message.text().slice(0, 500));
  }
});
page.setDefaultTimeout(20_000);
await observeContentSecurityPolicy(page, cspViolations);
await page.route("**/api/agent/config", (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: '{"enabled":false}' }),
);
const assertNoObjectTotals = (value: string | null, description: string) =>
  assert.doesNotMatch(
    value ?? "",
    /\b\d+(?:\s+of\s+\d+)?\s+(?:nodes?|edges?|links?|relationships?|objects?|occurrences?|connections?|routes?|shown|selected|matches)\b/i,
    description,
  );
const nodes = () => page.locator(".workspace-node[data-node-id]");
const waitNodes = async (count: number) => {
  await page.waitForFunction(
    (count) => document.querySelectorAll(".workspace-node[data-node-id]").length === count,
    count,
  );
};
// GLSP publishes selection before its next SVG render. Wait for the rendered
// occurrence identities, not merely the keyboard event or inspector update.
const waitSelection = async (ids: string[]) => {
  await page.waitForFunction((expected) => {
    const selected = Array.from(document.querySelectorAll(".workspace-node.selected"))
      .map((node) => node.getAttribute("data-node-id"))
      .sort();
    return JSON.stringify(selected) === JSON.stringify(expected);
  }, [...ids].sort());
};
const model = async (): Promise<ModelSnapshot> =>
  (await page.request.get(`${url}/api/models/query-ui`)).json();
const viewTotalsVisible = async () => {
  const disclosure = page.locator("#view-menu");
  const wasOpen = await disclosure.evaluate((element) => (element as HTMLDetailsElement).open);
  if (!wasOpen) await disclosure.locator(":scope > summary").click();
  const details = disclosure.locator("#view-details-settings");
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open)))
    await details.locator(":scope > summary").click();
  const visible = await page.locator("#view-count").isVisible();
  if (!wasOpen) await disclosure.locator(":scope > summary").click();
  return visible;
};
try {
  await page.goto(`${url}/?model=query-ui&view=${viewId}`);
  await waitNodes(4);
  assert(await viewTotalsVisible());
  assert.match((await page.locator("#view-count").textContent()) ?? "", /4 nodes/);
  await page.locator('[data-node-id="node:na"]').dblclick();
  let nodeActions = page.locator("#node-action-dialog[open]");
  await nodeActions.waitFor();
  assert.match(
    (await nodeActions.locator(`[data-node-action="view:${viewId}"]`).textContent()) ?? "",
    /2 shown/,
    "Manual views retain their occurrence counts.",
  );
  assertNoObjectTotals(
    await nodeActions.locator('[data-node-action="view:@all"]').textContent(),
    "The automatic view never reports object totals in a usage card.",
  );
  await nodeActions.locator('[data-node-action="close"]').click();
  console.log("LOADED", await page.locator("#canvas-status").textContent());
  await page.locator("#find-type").selectOption("node:");
  await page.locator("#find-query").fill("Alpha");
  await page.waitForFunction(
    () => document.querySelector("#find-count")?.textContent === "2 matches",
  );
  assert.equal(await nodes().count(), 4);
  await waitSelection(["node:na", "node:na2"]);
  await page.locator("#filter-options > summary").click();
  await page.locator("#view-filter-mode").selectOption("visible");
  await page.keyboard.press("Escape");
  await waitNodes(2);
  assert.equal(await viewTotalsVisible(), false);
  for (const selector of ["#canvas-status", "#view-filter-summary", "#find-count"])
    assertNoObjectTotals(
      await page.locator(selector).textContent(),
      `${selector} is count-free while filtered.`,
    );
  await page.locator("#manage-views").click();
  assert.equal(
    await page
      .locator(`#view-manager-table tr[data-view-id="${viewId}"] .view-manager-counts`)
      .textContent(),
    "Dynamic",
    "The Views dialog also suppresses totals for a transient visible filter.",
  );
  await page.locator("#view-manager-close").click();
  await page.locator("#canvas-host").click({ position: { x: 20, y: 20 } });
  await waitSelection([]);
  await page.keyboard.press("Control+a");
  await waitSelection(["node:na", "node:na2"]);
  await page.screenshot({ path: path.join(artifacts, "filter.png"), fullPage: true });
  await page.locator('[data-node-id="node:na"]').hover();
  const info = page.locator("#usage-popover");
  await info.getByRole("button", { name: "Pin", exact: true }).click();
  const full = info.locator('[data-usage-focus="view:@all"]');
  const current = info.locator(".usage-row.current");
  assert.equal(await full.locator('[data-preview-relationship="ab"]').count(), 1);
  assert.equal(await current.locator("[data-preview-relationship]").count(), 0);
  assert.match((await current.locator(".usage-connection").textContent()) ?? "", /not shown/);
  await page.screenshot({ path: path.join(artifacts, "filtered-info.png"), fullPage: true });
  await page.locator("#clear-view-filter").click();
  await waitNodes(4);
  await full.waitFor({ state: "detached" });
  assert.equal(await current.locator('[data-preview-relationship="ab"]').count(), 1);
  assert.doesNotMatch(
    (await current.locator(".usage-connection").textContent()) ?? "",
    /not shown/,
  );
  await info.getByRole("button", { name: "Close info" }).click();
  assert(await viewTotalsVisible(), "Clearing a filter restores manual-view totals.");
  // Previously hidden nodes must remain unselected after Ctrl+A in the masked view.
  await waitSelection(["node:na", "node:na2"]);
  console.log("QUICK_FILTER_AND_CLEAR_OK");

  await page.locator("#view-menu > summary").click();
  await page.locator("#view-sources").click();
  const sourceReview = page.locator("#view-evolution-dialog[open]");
  await sourceReview.getByRole("button", { name: "Edit source queries…", exact: true }).click();
  let dialog = page.locator("dialog.dynamic-view-dialog[open]");
  await dialog.getByRole("button", { name: "Add source", exact: true }).click();
  await dialog.getByLabel("Source name", { exact: true }).fill("Delta source");
  await dialog
    .getByRole("group", { name: "Node conditions · all must match" })
    .getByRole("button", { name: "Add condition", exact: true })
    .click();
  await dialog.getByLabel("Node condition 1 value", { exact: true }).fill("Delta");
  await page.waitForFunction(() => {
    const submit = document.querySelector<HTMLButtonElement>(
      'dialog.dynamic-view-dialog[open] button[type="submit"]',
    );
    return submit && !submit.disabled;
  });
  assert.equal(
    await dialog.getByRole("button", { name: "Review source changes", exact: true }).isEnabled(),
    true,
  );
  await dialog.getByRole("button", { name: "Review source changes", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await sourceReview.getByTestId("view-update-check").click();
  await sourceReview.locator(':scope[data-review-state="ready"]').waitFor();
  await sourceReview.getByTestId("view-update-apply").click();
  await sourceReview.locator(':scope[data-review-state="applied"]').waitFor();
  await sourceReview.getByRole("button", { name: "Done", exact: true }).click();
  await waitNodes(5);
  let saved = await model();
  const savedView = saved.document.views[viewId];
  assert(savedView);
  assert.equal(savedView.sources?.[0]?.name, "Delta source");
  assert(Object.values(savedView.nodes).some((node) => node.entityId === "d"));
  assert.equal(await viewTotalsVisible(), false);
  // Canvas publication precedes deferred sidebar maintenance. Wait for the
  // sidebar to observe this source-backed view before checking its new hint.
  await page.locator(`#views [data-view-id="${viewId}"].is-dynamic-view`).waitFor();
  assertNoObjectTotals(
    await page.locator(`#views [data-view-id="${viewId}"]`).getAttribute("title"),
    "Dynamic view sidebar hints are count-free.",
  );
  await page.locator("#manage-views").click();
  const manager = page.locator("#view-manager-dialog[open]");
  for (const grouping of ["hierarchy", "subsystem"]) {
    await manager.locator("#view-manager-grouping").selectOption(grouping);
    await checkControlSpacing(manager);
    for (const id of [viewId, "@all"])
      assert.equal(
        await manager.locator(`tr[data-view-id="${id}"] .view-manager-counts`).textContent(),
        "Dynamic",
        "Dynamic views have no numeric object/link cell in either grouping.",
      );
  }
  await page.screenshot({ path: path.join(artifacts, "dynamic-views.png"), fullPage: true });
  await manager.locator("#view-manager-close").click();
  await page.locator('[data-node-id="node:na"]').hover();
  await page.locator("#usage-popover").waitFor({ state: "visible" });
  assertNoObjectTotals(
    await page.locator("#usage-popover .usage-row.current").textContent(),
    "Dynamic view hovers omit occurrence and relationship totals.",
  );
  await page.locator('[data-node-id="node:na"]').dblclick();
  nodeActions = page.locator("#node-action-dialog[open]");
  await nodeActions.waitFor();
  for (const id of [viewId, "@all"])
    assertNoObjectTotals(
      await nodeActions.locator(`[data-node-action="view:${id}"]`).textContent(),
      "Dynamic view usage cards omit object and relationship totals.",
    );
  await nodeActions.locator('[data-node-action="close"]').click();
  await page.locator("#layout-view").click();
  await page.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
  const layout = page.locator(".layout-dialog[open]");
  await layout.locator("[data-preview-entity]").first().waitFor();
  await checkControlSpacing(layout);
  assertNoObjectTotals(
    await layout.locator(".layout-status").textContent(),
    "Dynamic layout previews omit node and route totals.",
  );
  assert.doesNotMatch(
    (await layout.locator("option").allTextContents()).join(" "),
    /Selected nodes \(\d+\)/,
  );
  await layout.getByRole("button", { name: "Cancel", exact: true }).click();
  console.log("SOURCE_SAVE_AFTER_VALIDATION_OK");

  await page.locator("#view-filter").click();
  dialog = page.locator("dialog.dynamic-view-dialog[open]");
  await dialog.getByRole("tab", { name: "Expression · jq" }).click();
  await checkControlSpacing(dialog);
  assert.equal(
    await dialog.getByLabel("Graph selection query (jq)", { exact: true }).getAttribute("readonly"),
    "",
  );
  await dialog.getByRole("button", { name: "To jq", exact: true }).click();
  for (const invalid of [
    { expression: "{nodeIds: [}", code: "QUERY_SYNTAX_ERROR" },
    {
      expression: 'error("Intentional UI smoke preview error")',
      code: "QUERY_RUNTIME_ERROR",
    },
  ]) {
    const failedPreview = page.waitForEvent("console", {
      predicate: (message) =>
        message.type() === "error" &&
        message.text().includes("Previewing query") &&
        message.text().includes(`[${invalid.code}]`),
    });
    await dialog.getByLabel("Graph selection query (jq)", { exact: true }).fill(invalid.expression);
    const failureLog = (await failedPreview).text();
    assert(failureLog.includes('"modelId":"query-ui"'));
    assert(failureLog.includes(`"viewId":"${viewId}"`));
    assert.match(failureLog, /"queryId":"[a-f0-9-]{36}"/);
    assert(failureLog.length < 32_768, "A small bad query must retain bounded useful diagnostics.");
    await dialog
      .locator(".dynamic-query-preview .dynamic-view-error")
      .waitFor({ state: "visible" });
    assert.equal(
      await dialog.getByRole("button", { name: "Apply filter", exact: true }).isEnabled(),
      false,
      "An invalid current query cannot be applied.",
    );
    assert.equal(
      await dialog
        .getByLabel("Graph selection query (jq)", { exact: true })
        .getAttribute("aria-invalid"),
      "true",
    );
  }
  console.log("BAD_JQ_PREVIEW_DIAGNOSTICS_OK");
  const expression = '{nodeIds:[.nodes[] | select(.metadata.team == "platform") | .id],edgeIds:[]}';
  await dialog.getByLabel("Graph selection query (jq)", { exact: true }).fill(expression);
  await page.waitForFunction(() => {
    const labels = [...document.querySelectorAll(".dynamic-query-preview li")].map(
      (item) => item.textContent,
    );
    return ["Alpha", "Gamma", "Delta"].every((label) => labels.includes(label));
  });
  assertNoObjectTotals(
    await dialog.locator(".dynamic-query-preview").textContent(),
    "Query previews show examples without numeric membership summaries.",
  );
  await dialog.getByRole("tab", { name: "Builder", exact: true }).click();
  assert.equal(
    await dialog.getByRole("button", { name: "Use builder rules instead", exact: true }).count(),
    1,
  );
  await dialog.getByRole("tab", { name: "Expression · jq" }).click();
  assert.equal(
    await dialog.getByLabel("Graph selection query (jq)", { exact: true }).inputValue(),
    expression,
  );
  await dialog.getByRole("radio", { name: /^Show matches only/ }).check();
  await page.screenshot({ path: path.join(artifacts, "sources.png"), fullPage: true });
  await dialog.getByLabel("Graph selection query (jq)", { exact: true }).fill(`${expression} | .`);
  await page.waitForFunction(() => {
    const submit = document.querySelector<HTMLButtonElement>(
      'dialog.dynamic-view-dialog[open] button[type="submit"]',
    );
    return submit && !submit.disabled;
  });
  assert.equal(
    await dialog.getByRole("button", { name: "Apply filter", exact: true }).isEnabled(),
    true,
  );
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await waitNodes(4);
  assert.equal(await page.locator('[data-entity-id="b"][data-node-id]').count(), 0);
  await page.locator("#clear-view-filter").click();
  await waitNodes(5);
  assert.equal(
    await viewTotalsVisible(),
    false,
    "A source-backed view stays count-free after clearing a temporary filter.",
  );
  console.log("CUSTOM_JQ_PREVIEW_APPLY_AND_CLEAR_OK");

  await page.locator('[data-node-id="node:nb"]').click();
  await page.getByRole("button", { name: "Attributes & cards…", exact: true }).click();
  let attributes = page.locator("dialog.object-attributes-dialog[open]");
  await attributes.getByLabel("Attribute data format").selectOption("yaml");
  await checkControlSpacing(attributes);
  await attributes
    .getByLabel("Arbitrary nested JSON values")
    .fill("team: platform\nnested:\n  checked: true\n");
  await attributes.getByLabel("Card data", { exact: true }).fill("score: 7\n");
  const checkboxes = await attributes.locator(".object-attribute-enable").evaluateAll((labels) =>
    labels.map((label) => {
      const input = label.querySelector("input"),
        text = label.querySelector("span");
      if (!input || !text) throw new Error("Attribute toggle is missing its checkbox or label.");
      const control = input.getBoundingClientRect(),
        caption = text.getBoundingClientRect();
      return { width: control.width, height: control.height, gap: caption.left - control.right };
    }),
  );
  assert(checkboxes.length >= 2);
  assert(
    checkboxes.every(
      (box) => box.width === 16 && box.height === 16 && box.gap >= 0 && box.gap <= 12,
    ),
  );
  await page.screenshot({ path: path.join(artifacts, "attributes.png"), fullPage: true });
  // The dialog closes after accepting the optimistic edit; inspect storage only
  // after its durable change receipt arrives.
  const attributesSaved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url() === `${url}/api/models/query-ui/changes`,
  );
  await attributes.getByRole("button", { name: "Save attributes", exact: true }).click();
  await attributes.waitFor({ state: "detached" });
  assert.equal((await attributesSaved).status(), 200);
  saved = await model();
  assert.deepEqual(saved.document.entities.b?.metadata?.nested, { checked: true });
  assert.equal(saved.document.entities.b?.flex?.[0]?.card.score, 7);
  console.log("YAML_ATTRIBUTES_AND_CARD_SAVE_OK");

  await page.getByRole("button", { name: "Attributes & cards…", exact: true }).click();
  attributes = page.locator("dialog.object-attributes-dialog[open]");
  await attributes.getByLabel("Arbitrary nested JSON values").fill('{"team":"stale-draft"}');
  const concurrent = await model();
  const changed = await page.request.post(`${url}/api/models/query-ui/changes`, {
    headers: { "X-Diagram-Client": "1" },
    data: {
      expectedRevision: concurrent.document.revision,
      expectedChecksum: concurrent.checksum,
      operations: [{ kind: "updateEntity", entityId: "b", label: "Beta fresh" }],
    },
  });
  assert.equal(changed.status(), 200);
  const concurrentResult = await changed.json();
  await page.waitForFunction(
    (revision) => document.querySelector("#revision")?.textContent === `Revision ${revision}`,
    concurrentResult.document.revision,
  );
  await attributes.getByRole("button", { name: "Save attributes", exact: true }).click();
  await attributes.locator(".object-attributes-status").waitFor({ state: "visible" });
  assert.match(
    (await attributes.locator(".object-attributes-status").textContent()) ?? "",
    /model changed/,
  );
  assert.equal((await model()).document.entities.b?.metadata?.team, "platform");
  await attributes.getByRole("button", { name: "Cancel", exact: true }).click();
  console.log("STALE_ATTRIBUTES_DRAFT_PRESERVED_OK");

  await page.locator("#browse-tab").click();
  await page.locator("#object-query").fill("Delta");
  await page.waitForFunction(() =>
    document.querySelector("#browser-count")?.textContent?.startsWith("1 object"),
  );
  assert.equal(await page.locator('[data-object-id="d"]').count(), 1);
  console.log("OBJECT_PICKER_QUERY_OK");
  await page.locator("#view-filter").click();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await page.locator("dialog.dynamic-view-dialog[open]").evaluate((dialog) => {
    const bounds = dialog.getBoundingClientRect(),
      body = dialog.querySelector(".dynamic-view-body");
    if (!body) throw new Error("The filter dialog body is missing.");
    return {
      left: bounds.left,
      right: bounds.right,
      viewport: innerWidth,
      bodyWidth: body.clientWidth,
      contentWidth: body.scrollWidth,
    };
  });
  assert(mobile.left >= -1 && mobile.right <= mobile.viewport + 1);
  assert(mobile.contentWidth <= mobile.bodyWidth + 1);
  await checkControlSpacing(page.locator("dialog.dynamic-view-dialog[open]"));
  await page.screenshot({ path: path.join(artifacts, "mobile-filter.png"), fullPage: true });
  console.log("MOBILE_DIALOG_LAYOUT_OK");
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, [], "Editor and query workers preserve the production CSP.");
  const expectedConsoleErrors = [
    /^\[\d+\] \[Model Studio\] Previewing query .*\[QUERY_SYNTAX_ERROR\]/,
    /^\[\d+\] \[Model Studio\] Previewing query .*\[QUERY_RUNTIME_ERROR\].*Intentional UI smoke preview error/,
    /^\[\d+\] \[Model Studio\] Editing object attributes: The model changed while this dialog was open\./,
  ];
  assert.deepEqual(
    consoleErrors.filter(
      (message) => !expectedConsoleErrors.some((pattern) => pattern.test(message)),
    ),
    [],
  );
  console.log("UI_SMOKE_OK");
} catch (error) {
  await page.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true });
  console.error("BODY", ((await page.locator("body").textContent()) ?? "").slice(-14000));
  console.error("PAGE_ERRORS", errors);
  throw error;
} finally {
  await browser.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
