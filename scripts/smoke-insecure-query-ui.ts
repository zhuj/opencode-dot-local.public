/**
 * Exercise the built query UI with the crypto capabilities of insecure HTTP.
 * Document and worker startup explicitly mask randomUUID/subtle on loopback;
 * getRandomValues, the backend, and all query code are real. Evidence records
 * the actual isSecureContext value and labels this capability simulation.
 * Build first, then run with CHROMIUM_PATH=/path/to/chromium bun this-file.ts.
 * Only a temporary synthetic repository is served; it is removed on completion.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) throw new Error("Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.INSECURE_QUERY_UI_ARTIFACTS ?? path.join(repository, ".tmp/insecure-query-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "insecure-query-browser-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const observations: Record<string, unknown> = {
  mode: "masked secure-context crypto APIs in document and worker; loopback HTTP origin",
  bundleSha256: createHash("sha256")
    .update(await readFile(path.join(repository, "dist/editor/assets/main.js")))
    .digest("hex"),
};

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const base = await app.service.createModel({
    id: "insecure-query-ui",
    name: "HTTP query regression",
    profileId: "mindmap",
  });
  const operations: Operation[] = [];
  for (const [id, label, x] of [
    ["alpha", "Alpha", 60],
    ["beta", "Beta", 300],
  ] as const) {
    operations.push(
      { kind: "createEntity", entity: { id, type: "topic", label, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x, y: 80, width: 180, height: 80 },
      },
    );
  }
  operations.push({
    kind: "createEntity",
    entity: { id: "gamma", type: "topic", label: "Gamma", properties: {} },
  });
  await app.service.apply(base.document.id, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
  const url = app.url;
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(15_000);
  const hideSecureCrypto =
    "Object.defineProperties(globalThis.crypto, {randomUUID: {value: undefined, configurable: true}, subtle: {value: undefined, configurable: true}});\n";
  await ui.addInitScript({ content: hideSecureCrypto });
  await ui.route("**/assets/query-worker.js", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: hideSecureCrypto + (await response.text()) });
  });
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const model = async (): Promise<ModelSnapshot> =>
    (await ui.request.get(`${url}/api/models/insecure-query-ui`)).json();
  const waitNodes = (count: number) =>
    ui.waitForFunction(
      (count) => document.querySelectorAll(".workspace-node[data-node-id]").length === count,
      count,
    );

  await ui.goto(`${url}/?model=insecure-query-ui&view=main`);
  const environment = await ui.evaluate(() => ({
    origin: location.origin,
    isSecureContext,
    randomUUID: typeof crypto.randomUUID,
    subtle: typeof crypto.subtle,
    getRandomValues: typeof crypto.getRandomValues,
    randomBytes: Array.from(crypto.getRandomValues(new Uint8Array(16))).length,
  }));
  observations.environment = environment;
  console.log("INSECURE_QUERY_ENVIRONMENT", JSON.stringify(environment));
  assert.equal(
    environment.randomUUID,
    "undefined",
    "randomUUID must be unavailable during the regression.",
  );
  assert.equal(
    environment.subtle,
    "undefined",
    "subtle must be unavailable during the regression.",
  );
  assert.equal(environment.getRandomValues, "function");
  assert.equal(environment.randomBytes, 16);
  await waitNodes(2);

  phase = "find in view";
  await ui.locator("#projection-toolbar").waitFor();
  await ui.keyboard.press("Control+f");
  await ui.locator("#find-query").waitFor();
  await ui.locator("#find-type").selectOption("node:");
  await ui.locator("#find-query").fill("Alpha");
  await ui.waitForFunction(() => document.querySelector("#find-count")?.textContent === "1 match");
  const queryWorker = ui.workers().find((worker) => worker.url().includes("query-worker"));
  assert(queryWorker, "Find must have evaluated through the real query worker.");
  const workerEnvironment = await queryWorker.evaluate(() => ({
    isSecureContext,
    randomUUID: typeof crypto.randomUUID,
    subtle: typeof crypto.subtle,
    getRandomValues: typeof crypto.getRandomValues,
  }));
  observations.workerEnvironment = workerEnvironment;
  assert.deepEqual(workerEnvironment, {
    isSecureContext: environment.isSecureContext,
    randomUUID: "undefined",
    subtle: "undefined",
    getRandomValues: "function",
  });
  assert.equal(await ui.locator('[data-node-id="node:alpha"].selected').count(), 1);
  await ui.locator("#find-clear").click();
  observations.find = "passed";

  phase = "model object browser";
  await ui.locator("#browse-tab").click();
  await ui.locator("#object-query").fill("Gamma");
  await ui.waitForFunction(() =>
    document.querySelector("#browser-count")?.textContent?.startsWith("1 object"),
  );
  assert.equal(await ui.locator('[data-object-id="gamma"]').count(), 1);
  observations.browser = "passed";

  phase = "view filter preview";
  await ui.locator("#view-filter").click();
  let dialog = ui.locator("dialog.dynamic-view-dialog[open]");
  await dialog.getByRole("tab", { name: "Expression · jq" }).click();
  await dialog.getByRole("button", { name: "To jq", exact: true }).click();
  await dialog
    .getByLabel("Graph selection query (jq)", { exact: true })
    .fill('{nodeIds:[.nodes[] | select(.label == "Alpha") | .id],edgeIds:[]}');
  await ui.waitForFunction(
    () =>
      JSON.stringify(
        [...document.querySelectorAll(".dynamic-query-preview li")].map((item) => item.textContent),
      ) === JSON.stringify(["Alpha"]),
  );
  assert.equal(await dialog.locator(".dynamic-query-preview .dynamic-view-error").count(), 0);
  assert(
    await dialog.getByRole("button", { name: "Apply filter", exact: true }).isEnabled(),
    "The current jq query must validate successfully without secure-context crypto APIs.",
  );
  await dialog.getByRole("radio", { name: /^Show matches only/ }).check();
  await dialog.getByRole("button", { name: "Apply filter", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await waitNodes(1);
  assert.equal(await ui.locator('[data-node-id="node:alpha"]').count(), 1);
  await ui.locator("#clear-view-filter").click();
  await waitNodes(2);
  observations.filterPreview = "passed";

  phase = "saved source preview";
  await ui.locator("#view-menu > summary").click();
  await ui.locator("#view-sources").click();
  const sourceReview = ui.locator("#view-evolution-dialog[open]");
  await sourceReview.getByRole("button", { name: "Edit source queries…", exact: true }).click();
  dialog = ui.locator("dialog.dynamic-view-dialog[open]");
  await dialog.getByRole("button", { name: "Add source", exact: true }).click();
  await dialog.getByLabel("Source name", { exact: true }).fill("Gamma source");
  await dialog
    .getByRole("group", { name: "Node conditions · all must match" })
    .getByRole("button", { name: "Add condition", exact: true })
    .click();
  await dialog.getByLabel("Node condition 1 value", { exact: true }).fill("Gamma");
  await ui.waitForFunction(
    () =>
      JSON.stringify(
        [...document.querySelectorAll(".dynamic-query-preview li")].map((item) => item.textContent),
      ) === JSON.stringify(["Gamma"]),
  );
  assert.equal(await dialog.locator(".dynamic-query-preview .dynamic-view-error").count(), 0);
  assert(
    await dialog.getByRole("button", { name: "Review source changes", exact: true }).isEnabled(),
    "The saved source must validate before its reviewed changes can be applied.",
  );
  await ui.screenshot({ path: path.join(artifacts, "source-preview.png"), fullPage: true });
  await dialog.getByRole("button", { name: "Review source changes", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await sourceReview.getByTestId("view-update-check").click();
  await sourceReview.locator(':scope[data-review-state="ready"]').waitFor();
  await sourceReview.getByTestId("view-update-apply").click();
  await sourceReview.locator(':scope[data-review-state="applied"]').waitFor();
  await sourceReview.getByRole("button", { name: "Done", exact: true }).click();
  await waitNodes(3);
  const saved = await model();
  const view = saved.document.views.main;
  assert(view);
  assert.equal(view.sources?.[0]?.name, "Gamma source");
  assert(Object.values(view.nodes).some((node) => node.entityId === "gamma"));
  observations.sourcePreviewAndSave = "passed";
  assert.deepEqual(errors, [], "Queries must work without secure-context-only crypto APIs.");
  for (const name of ["failure.json", "failure.png"])
    await rm(path.join(artifacts, name), { force: true });
  await writeFile(
    path.join(artifacts, "results.json"),
    `${JSON.stringify(observations, null, 2)}\n`,
  );
  console.log("INSECURE_QUERY_UI_SMOKE_OK", JSON.stringify(observations));
} catch (error) {
  console.error("INSECURE_QUERY_PHASE", phase);
  console.error("INSECURE_QUERY_ERRORS", JSON.stringify(errors));
  await writeFile(
    path.join(artifacts, "failure.json"),
    `${JSON.stringify({ phase, errors, observations }, null, 2)}\n`,
  );
  if (page)
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
