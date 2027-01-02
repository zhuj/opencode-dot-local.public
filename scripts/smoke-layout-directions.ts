/** Real-browser four-direction layout checks. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { Bounds, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

type Direction = "right" | "left" | "down" | "up";
const directions: Direction[] = ["right", "left", "down", "up"];
const ids = ["source", "middle", "target"];
const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts =
  process.env.LAYOUT_DIRECTION_ARTIFACTS ?? path.join(repository, ".tmp/layout-directions-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "layout-directions-browser-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};

function hasFlow(bounds: Record<string, Bounds>, direction: Direction, reversed = false): boolean {
  const horizontal = direction === "right" || direction === "left";
  const axis = horizontal ? "x" : "y",
    size = horizontal ? "width" : "height";
  const order = reversed ? [...ids].reverse() : ids;
  return order.every((id, index) => {
    if (!index) return true;
    const previousId = order[index - 1];
    const current = bounds[id],
      previous = previousId && bounds[previousId];
    if (!current || !previous) return false;
    return direction === "left" || direction === "up"
      ? previous[axis] > current[axis] + current[size]
      : current[axis] > previous[axis] + previous[size];
  });
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const base = await app.service.createModel({
    id: "layout-directions",
    name: "Layout directions",
    profileId: "mindmap",
  });
  const sizes = [
    { width: 184, height: 72 },
    { width: 132, height: 96 },
    { width: 176, height: 58 },
  ];
  const operations: Operation[] = ids.flatMap((id, index): Operation[] => {
    const size = sizes[index];
    assert(size);
    return [
      { kind: "createEntity", entity: { id, type: "topic", label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x: 80 + index * 180, y: 120 + index * 100, ...size },
      },
    ];
  });
  for (const [id, sourceId, targetId] of [
    ["first", "source", "middle"],
    ["second", "middle", "target"],
  ] as const) {
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type: "parent", sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
        },
      },
    );
  }
  const seeded = await app.service.apply(base.document.id, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
  const originalRelationships = seeded.document.relationships;
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const ui = page,
    url = app.url;
  ui.setDefaultTimeout(20_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = async (): Promise<ModelSnapshot> =>
    (await ui.request.get(`${url}/api/models/layout-directions`)).json();
  const waitModel = async (predicate: (value: ModelSnapshot) => boolean) => {
    const until = Date.now() + 20_000;
    do {
      const value = await model();
      if (predicate(value)) return value;
      await Bun.sleep(30);
    } while (Date.now() < until);
    throw new Error(`Model condition did not settle: ${phase}`);
  };
  const modal = ui.locator(".layout-dialog[open]");
  const directionControl = modal.getByLabel("Direction", { exact: true });
  const algorithmControl = modal.getByLabel("Algorithm", { exact: true });
  const openLayout = async () => {
    await ui.locator("#layout-view").click();
    await ui.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
    await modal.waitFor();
  };
  const preview = async () => {
    await ui.waitForFunction(() => {
      const dialog = document.querySelector(".layout-dialog[open]");
      return (
        !!dialog?.querySelector('[data-preview-entity="source"]') &&
        dialog.querySelector(".layout-preview")?.getAttribute("aria-busy") !== "true" &&
        !dialog.querySelector(".layout-status")?.textContent?.includes("Calculating")
      );
    });
    assert.equal(
      await modal.locator(".layout-error").count(),
      0,
      "Preview must complete without an error.",
    );
    return modal.locator("[data-preview-entity]").evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((item) => {
          const node = item as SVGGElement,
            bounds = node.getBBox(),
            matrix = node.transform.baseVal.consolidate()?.matrix;
          return [
            node.getAttribute("data-preview-entity"),
            {
              x: (matrix?.e ?? 0) + bounds.x,
              y: (matrix?.f ?? 0) + bounds.y,
              width: bounds.width,
              height: bounds.height,
            },
          ];
        }),
      ),
    ) as Promise<Record<string, Bounds>>;
  };
  const configure = async (
    algorithm: "layered" | "schematic",
    direction: Direction,
    reversed = false,
  ) => {
    await algorithmControl.selectOption(algorithm);
    await directionControl.selectOption(direction);
    if (algorithm === "schematic") {
      await modal.getByLabel("Operation", { exact: true }).selectOption("arrange-route");
      await modal.getByLabel("Arrangement", { exact: true }).selectOption("banded");
      await modal.getByLabel("Routing space", { exact: true }).selectOption("compact");
      await modal.locator(".layout-role-settings > summary").click();
      await modal.getByLabel("Role for Parent of", { exact: true }).selectOption("hierarchy");
      await modal
        .getByLabel("Direction for Parent of", { exact: true })
        .selectOption(reversed ? "reverse" : "forward");
    } else
      await modal
        .getByLabel("Relationship direction", { exact: true })
        .selectOption(reversed ? "reverse" : "forward");
  };
  const applyAndVerify = async (direction: Direction, reversed = false) => {
    const before = await model();
    await modal.getByRole("button", { name: "Apply layout", exact: true }).click();
    await modal.waitFor({ state: "hidden" });
    const saved = await waitModel(
      (value) =>
        value.document.revision > before.document.revision &&
        value.document.views.main?.layout?.direction === direction &&
        hasFlow(value.document.views.main.nodes, direction, reversed),
    );
    assert.deepEqual(
      saved.document.relationships,
      originalRelationships,
      "Layout must never reverse semantic source/target IDs.",
    );
    return saved;
  };

  await ui.goto(`${url}/?model=layout-directions&view=main`);
  await ui.locator('[data-node-id="node:source"]').waitFor();
  phase = "four direction choices and algorithm switches";
  await openLayout();
  assert.deepEqual(
    await directionControl.locator("option").evaluateAll((options) =>
      options.map((item) => ({
        value: (item as HTMLOptionElement).value,
        label: item.textContent,
      })),
    ),
    [
      { value: "right", label: "Left → right" },
      { value: "left", label: "Right → left" },
      { value: "down", label: "Top → bottom" },
      { value: "up", label: "Bottom → top" },
    ],
  );
  await directionControl.selectOption("left");
  await algorithmControl.selectOption("schematic");
  assert.equal(
    await directionControl.inputValue(),
    "left",
    "Switching into Schematic preserves the current direction.",
  );
  assert.equal(await directionControl.isDisabled(), false);
  await modal.getByLabel("Operation", { exact: true }).selectOption("route-only");
  assert(await directionControl.isDisabled());
  await modal.getByLabel("Operation", { exact: true }).selectOption("arrange-route");
  for (const algorithm of ["radial", "grid", "circle"]) {
    await algorithmControl.selectOption(algorithm);
    assert(await directionControl.isDisabled());
    assert.equal(await directionControl.inputValue(), "left");
  }
  await algorithmControl.selectOption("layered");
  assert.equal(await directionControl.isDisabled(), false);
  await modal.getByLabel("Relationship direction", { exact: true }).selectOption("reverse");
  assert.equal(await directionControl.inputValue(), "left");
  await directionControl.selectOption("up");
  assert.equal(
    await modal.getByLabel("Relationship direction", { exact: true }).inputValue(),
    "reverse",
  );
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(
    (await model()).checksum,
    seeded.checksum,
    "Trying directions in the dialog does not persist anything before Apply.",
  );
  observations.controls = {
    fourChoices: true,
    directionSurvivesAlgorithmChanges: true,
    disabledForNondirectionalAlgorithms: true,
    independentRelationshipDirection: true,
  };

  const verified: { algorithm: string; direction: Direction; revision: number }[] = [];
  for (const algorithm of ["layered", "schematic"] as const)
    for (const direction of directions) {
      phase = `${algorithm} ${direction} preview, apply and reload`;
      await openLayout();
      await configure(algorithm, direction);
      assert(
        hasFlow(await preview(), direction),
        `${algorithm} ${direction} preview must follow the selected flow.`,
      );
      const saved = await applyAndVerify(direction);
      await ui.reload();
      await ui.locator('[data-node-id="node:source"]').waitFor();
      await openLayout();
      assert.equal(
        await directionControl.inputValue(),
        direction,
        "Saved direction survives page reload and reopening the dialog.",
      );
      await modal.getByRole("button", { name: "Cancel", exact: true }).click();
      verified.push({ algorithm, direction, revision: saved.document.revision });
    }
  observations.directions = verified;

  phase = "relationship reversal is independent of screen direction";
  for (const algorithm of ["layered", "schematic"] as const) {
    const direction = algorithm === "layered" ? "left" : "up";
    await openLayout();
    await configure(algorithm, direction, true);
    assert(hasFlow(await preview(), direction, true));
    await applyAndVerify(direction, true);
  }
  observations.relationships = {
    layeredReverse: true,
    schematicRoleReverse: true,
    canonicalEndpointsUnchanged: true,
  };

  phase = "layout preview and apply use the pending local geometry";
  await openLayout();
  await configure("layered", "right");
  await preview();
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  const confirmed = await model();
  const pattern = "**/api/models/layout-directions/changes";
  let release!: () => void, received!: () => void, finish!: () => void;
  let intercepted = false,
    released = false;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const seen = new Promise<void>((resolve) => {
    received = resolve;
  });
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const releaseOnce = () => {
    if (!released) {
      released = true;
      release();
    }
  };
  await ui.route(pattern, async (route) => {
    if (intercepted || route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    intercepted = true;
    received();
    await held;
    try {
      await route.continue();
    } finally {
      finish();
    }
  });
  try {
    await ui.locator("#zoom-fit").click();
    await ui.locator('[data-node-id="node:source"] .node-shell').click();
    await ui.locator("#entity-label").fill("Pending source");
    await ui.locator(".node-geometry > summary").click();
    await ui.getByLabel("Node width", { exact: true }).fill("420");
    await ui.locator('#inspector-autosave-status[data-state="saved"]').waitFor();
    let requestTimeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        seen,
        new Promise<never>((_, reject) => {
          requestTimeout = setTimeout(
            () => reject(new Error("Pending resize was not sent.")),
            20_000,
          );
        }),
      ]);
    } finally {
      clearTimeout(requestTimeout);
    }
    assert.equal((await model()).checksum, confirmed.checksum);
    await openLayout();
    await configure("layered", "right");
    const pendingPreview = await preview();
    assert(
      (pendingPreview.source?.width ?? 0) >= 420,
      "The cached preview must not restore the previous confirmed node width.",
    );
    assert.equal(
      await modal.locator('[data-preview-entity="source"] > title').textContent(),
      "Pending source",
    );
    assert(hasFlow(pendingPreview, "right"));
    await modal.getByRole("button", { name: "Apply layout", exact: true }).click();
    await modal.waitFor({ state: "hidden" });
    assert.equal(
      (await model()).document.views.main?.nodes.source?.width,
      confirmed.document.views.main?.nodes.source?.width,
      "The backend request is still held while the editor computes from local geometry.",
    );
    releaseOnce();
  } finally {
    releaseOnce();
    if (intercepted) await finished;
    await ui.unroute(pattern);
  }
  const final = await waitModel(
    (value) =>
      value.document.entities.source?.label === "Pending source" &&
      value.document.views.main?.nodes.source?.width === 420 &&
      value.document.views.main.layout?.direction === "right" &&
      hasFlow(value.document.views.main.nodes, "right"),
  );
  assert.deepEqual(final.document.relationships, originalRelationships);
  observations.pendingGeometry = {
    previewUsesCurrentWidth: true,
    previewUsesCurrentLabel: true,
    applyPreservesResize: true,
  };
  await ui.locator("#zoom-fit").click();
  await ui.screenshot({ path: path.join(artifacts, "layout-directions.png"), fullPage: true });
  assert.deepEqual(errors, [], "The browser must not report errors.");
  assert.deepEqual(cspViolations, [], "No document or layout worker CSP violations");
  const result = {
    status: "passed",
    observations,
    errors,
    cspViolations,
    revision: final.document.revision,
  };
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify({ ...result, artifacts }, null, 2)}\n`);
} catch (error) {
  if (page)
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, cspViolations, observations }, null, 2),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await page?.close();
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
