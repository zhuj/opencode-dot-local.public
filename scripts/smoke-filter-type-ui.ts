import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator } from "playwright-core";
import type { Operation, Profile } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

// Build first, then CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-filter-type-ui.ts.
// Uses real renderer, dialog events, worker and jq; no mocked query responses.
const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const directory = await mkdtemp(path.join(tmpdir(), "filter-type-ui-"));
const artifacts =
  process.env.FILTER_TYPE_UI_ARTIFACTS ?? path.join(repository, ".tmp/filter-type-ui");
await mkdir(artifacts, { recursive: true });
await mkdir(path.join(directory, "profiles"));
const typeIds = ["work.Task", "work.task", "milestone", "unplaced"];
const profile: Profile = {
  id: "filter-ui-fixture",
  version: "1.0.0",
  label: "Review workspace",
  description: "Type identity and filter browser regression fixture.",
  nodeTypes: (
    [
      ["work.Task", "Review task"],
      ["work.task", "Review task"],
      ["milestone", "Review milestone"],
      ["unplaced", "Unplaced review"],
    ] as const
  ).map(([id, label]) => ({
    id,
    label,
    shape: "rect" as const,
    color: "#395989",
  })),
  edgeTypes: [
    { id: "tracks", label: "Tracks work", sources: typeIds, targets: typeIds },
    { id: "references", label: "References work", sources: typeIds, targets: typeIds },
  ],
  constraints: [],
};
await writeFile(path.join(directory, "profiles/filter.json"), JSON.stringify(profile));
const app = await startServer({
  dataDirectory: path.join(directory, "models"),
  profileDirectory: path.join(directory, "profiles"),
  port: 0,
  publicDirectory: path.join(repository, "dist/editor"),
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  const base = await app.service.createModel({
    id: "filter-types",
    name: "Filter types",
    profileId: profile.id,
  });
  const viewId = Object.keys(base.document.views)[0];
  assert(viewId);
  const operations: Operation[] = [];
  for (const [id, type, label] of [
    ["a", "work.Task", "Primary work"],
    ["b", "work.task", "Legacy work"],
    ["c", "milestone", "Release gate"],
  ] as const)
    operations.push({ kind: "createEntity", entity: { id, type, label, properties: {} } });
  for (const [id, entityId, x] of [
    ["na", "a", 40],
    ["na2", "a", 260],
    ["nb", "b", 480],
    ["nc", "c", 700],
  ] as const)
    operations.push({
      kind: "addNodeOccurrence",
      viewId,
      occurrence: { id, entityId, x, y: 100, width: 150, height: 75 },
    });
  for (const [id, type, sourceId, targetId, sourceOccurrenceId, targetOccurrenceId] of [
    ["ab", "tracks", "a", "b", "na", "nb"],
    ["bc", "references", "b", "c", "nb", "nc"],
  ] as const) {
    operations.push({
      kind: "createRelationship",
      relationship: { id, type, sourceId, targetId, label: id, properties: {} },
    });
    operations.push({
      kind: "addEdgeOccurrence",
      viewId,
      occurrence: { id: `e${id}`, relationshipId: id, sourceOccurrenceId, targetOccurrenceId },
    });
  }
  await app.service.apply("filter-types", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  page.setDefaultTimeout(20_000);
  const errors: string[] = [],
    cspViolations: unknown[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(page, cspViolations);
  const visibleIds = async (selector: string) =>
    await page
      .locator(selector)
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-node-id")).sort(),
      );
  const waitNodes = (ids: string[]) =>
    page.waitForFunction((expected) => {
      const actual = [...document.querySelectorAll(".workspace-node[data-node-id]")]
        .map((node) => node.getAttribute("data-node-id"))
        .sort();
      return JSON.stringify(actual) === JSON.stringify(expected);
    }, [...ids].sort());
  const waitSelected = (ids: string[]) =>
    page.waitForFunction((expected) => {
      const actual = [
        ...document.querySelectorAll(
          ".workspace-node.selected, .link-line.link-selected[data-edge-id]",
        ),
      ]
        .map((node) => node.getAttribute("data-node-id") ?? node.getAttribute("data-edge-id"))
        .sort();
      return JSON.stringify(actual) === JSON.stringify(expected);
    }, [...ids].sort());
  const popup = () => page.locator(".searchable-select-popup:popover-open");
  const waitPreview = (labels: string[]) =>
    page.waitForFunction((expected) => {
      const actual = [...document.querySelectorAll(".dynamic-query-preview li")]
        .map((item) => item.textContent)
        .sort();
      return (
        JSON.stringify(actual) === JSON.stringify(expected) &&
        !document.querySelector<HTMLButtonElement>(".dynamic-view-dialog button[type=submit]")
          ?.disabled
      );
    }, [...labels].sort());
  const choose = async (select: Locator, value: string, search: string) => {
    // The labelled listbox is mounted inside modal dialogs while open. Keep
    // the locator on the original select instead of its same-named popup list.
    const control = select.and(page.locator("select"));
    await control.click();
    await popup().getByRole("combobox").fill(search);
    const index = await control.evaluate(
      (element, match) =>
        [...(element as HTMLSelectElement).options]
          .filter((option) =>
            (option.dataset.optionTitle ?? option.label)
              .normalize("NFC")
              .toLowerCase()
              .includes(match.search.trim().normalize("NFC").toLowerCase()),
          )
          .findIndex((option) => option.value === match.value),
      { value, search },
    );
    assert(index >= 0, `The filtered option list contains ${value}.`);
    await popup().getByRole("option").nth(index).click();
    assert.equal(await control.inputValue(), value);
  };
  const allNodes = ["node:na", "node:na2", "node:nb", "node:nc"];
  await page.goto(`${app.url}/?model=filter-types&view=${viewId}`);
  await waitNodes(allNodes);

  // Open immediately after canvas readiness: deferred panel initialization must
  // not discard the filter dialog or attach its state to the preceding view key.
  await page.locator("#view-filter").click();
  let dialog = page.locator("dialog.dynamic-view-dialog[open]");
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).waitFor();
  await page.waitForFunction(
    () =>
      !document.querySelector<HTMLButtonElement>(".dynamic-view-dialog button[type=submit]")
        ?.disabled,
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

  const findType = page.locator("#find-type");
  await findType.click();
  assert((await popup().locator(".searchable-select-group").allTextContents()).includes("Nodes"));
  assert(
    (await popup().locator(".searchable-select-group").allTextContents()).includes(
      "Review workspace",
    ),
  );
  await popup().getByRole("combobox").fill("rEvIeW Ta");
  assert.equal(
    await popup().getByRole("option").count(),
    2,
    "Title substring search ignores case.",
  );
  assert.equal(await findType.inputValue(), "", "Typing does not commit a type.");
  await popup().getByRole("combobox").fill("no such title");
  assert.equal(await popup().getByRole("option").count(), 0);
  assert.match((await popup().getByRole("status").textContent()) ?? "", /No matching names/);
  await popup().getByRole("combobox").press("Escape");
  assert.equal(await findType.inputValue(), "", "Escape preserves the selected value.");
  assert.equal(await findType.evaluate((element) => element === document.activeElement), true);
  await choose(findType, "node:work.Task", "REVIEW TASK");
  await waitSelected(["node:na", "node:na2"]);
  assert.equal(await page.locator("#find-count").textContent(), "2 matches");
  await choose(findType, "node:work.task", "review task");
  await waitSelected(["node:nb"]);
  assert.equal(await page.locator("#find-count").textContent(), "1 match");
  await page.locator("#find-clear").click();
  console.log("FIND_TYPE_HIERARCHY_SEARCH_AND_EXACT_IDS_OK");

  await page.locator("#view-filter").click();
  dialog = page.locator("dialog.dynamic-view-dialog[open]");
  const nodes = dialog.getByRole("group", { name: "Node conditions · all must match" });
  await nodes.getByRole("button", { name: "Add condition", exact: true }).click();
  await choose(dialog.getByLabel("Node condition 1 field", { exact: true }), "type", "Type");
  await choose(
    dialog.getByLabel("Node condition 1 type", { exact: true }),
    "work.Task",
    "review task",
  );
  await dialog.getByRole("radio", { name: /^Show matches only/ }).check();
  await waitPreview(["Primary work"]);
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await waitNodes(["node:na", "node:na2"]);
  console.log("FILTER_TYPE_APPLY_DUPLICATE_OCCURRENCES_OK");

  // A replacement draft while validation is pending cannot apply stale matches.
  await page.locator("#view-filter").click();
  dialog = page.locator("dialog.dynamic-view-dialog[open]");
  const type = dialog.getByLabel("Node condition 1 type", { exact: true });
  await type.selectOption("milestone");
  await type.selectOption("work.task");
  await type.selectOption("unplaced");
  assert.equal(
    await dialog.getByRole("button", { name: "Apply filter", exact: true }).isEnabled(),
    false,
  );
  await page.waitForFunction(
    () =>
      document.querySelector(".dynamic-query-count")?.textContent ===
      "Valid query · no matching objects.",
  );
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await waitNodes([]);
  await page.locator("#clear-view-filter").click();
  await waitNodes(allNodes);
  console.log("RAPID_TYPE_SELECTION_AND_EMPTY_MATCHES_OK");

  // Relationship conditions operate after node conditions. The unfiltered node
  // stage retains nodes, and the chosen relationship type narrows only edges.
  await page.locator("#view-filter").click();
  dialog = page.locator("dialog.dynamic-view-dialog[open]");
  await dialog
    .getByRole("group", { name: "Relationship conditions · all must match" })
    .getByRole("button", { name: "Add condition", exact: true })
    .click();
  await choose(
    dialog.getByLabel("Relationship condition 1 field", { exact: true }),
    "type",
    "Type",
  );
  await choose(
    dialog.getByLabel("Relationship condition 1 type", { exact: true }),
    "tracks",
    "tracks",
  );
  await waitPreview(["Primary work", "Legacy work", "Release gate", "ab"]);
  await dialog.getByRole("button", { name: "To jq", exact: true }).last().click();
  const expression = dialog.getByLabel("Graph selection query (jq)", { exact: true });
  assert.equal(await expression.getAttribute("readonly"), null);
  assert.match(await expression.inputValue(), /tracks/);
  await page.waitForFunction(
    () =>
      !document.querySelector<HTMLButtonElement>(".dynamic-view-dialog button[type=submit]")
        ?.disabled,
  );
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await waitNodes(allNodes);
  await page.waitForFunction(
    () => document.querySelectorAll(".link-line[data-edge-id]").length === 1,
  );
  await page.locator("#view-filter").click();
  dialog = page.locator("dialog.dynamic-view-dialog[open]");
  assert.equal(
    await dialog.getByRole("tab", { name: "Expression · jq" }).getAttribute("aria-selected"),
    "true",
  );
  await dialog.getByRole("tab", { name: "Builder", exact: true }).click();
  assert.equal(
    await dialog.getByLabel("Relationship condition 1 type", { exact: true }).isDisabled(),
    true,
  );
  await dialog.getByRole("button", { name: "Use builder rules instead", exact: true }).click();
  await choose(
    dialog.getByLabel("Relationship condition 1 type", { exact: true }),
    "references",
    "references",
  );
  await waitPreview(["Primary work", "Legacy work", "Release gate", "bc"]);
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".link-line[data-edge-id]")]
        .map((edge) => edge.getAttribute("data-edge-id"))
        .join() === "edge:ebc",
  );
  await page.locator("#clear-view-filter").click();
  await waitNodes(allNodes);
  assert.deepEqual(await visibleIds(".workspace-node[data-node-id]"), allNodes);
  console.log("RELATIONSHIP_STAGE_AND_BUILDER_JQ_EQUIVALENCE_OK");
  assert.deepEqual(errors, [], "The interaction must not produce uncaught browser errors.");
  assert.deepEqual(cspViolations, [], "The pickers and query editor retain the application CSP.");
  await page.screenshot({ path: path.join(artifacts, "filter-type-result.png"), fullPage: true });
  console.log("FILTER_TYPE_UI_OK", JSON.stringify({ base: app.url, artifacts }));
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await page.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true });
    console.error(
      "FILTER_TYPE_UI_FAILED",
      await page
        .locator(".dynamic-query-preview, #find-count, #view-filter-summary")
        .allTextContents(),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
