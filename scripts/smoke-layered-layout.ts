/** Real Chromium comparison of classic Layered, Layered enhanced, and specialized layouts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import { measureViewEdgeLengths } from "#diagram/client/layout-metrics.js";
import type {
  Bounds,
  ChangeSet,
  DiagramView,
  ModelSnapshot,
  Operation,
} from "#diagram/contracts.js";
import { nodePortLayoutBounds } from "#diagram/port-geometry.js";
import { portsForView } from "#diagram/port-placement.js";
import { projectView } from "#diagram/projections.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.LAYERED_LAYOUT_ARTIFACTS ?? path.join(repository, ".tmp/layered-layout-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "layered-layout-browser-"));
const modelId = "layered-layout-ui";
const display = { mode: "structree-with-slots" } as const;
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};
const ids = Array.from(
  { length: 18 },
  (_, index) => `department-${String(index).padStart(2, "0")}`,
);

function required<T>(value: T | undefined, label: string): T {
  assert(value !== undefined, label);
  return value;
}
function sameLength(actual: number | undefined, expected: number) {
  assert(
    actual !== undefined && Math.abs(actual - expected) < 0.000001,
    `Preview length ${actual} must match saved geometry length ${expected} within floating-point evaluation precision.`,
  );
}
function view(snapshot: ModelSnapshot, id: string): DiagramView {
  return required(snapshot.document.views[id], `Missing ${id} view`);
}
function extent(nodes: readonly Bounds[]) {
  return {
    width:
      Math.max(...nodes.map((node) => node.x + node.width)) -
      Math.min(...nodes.map((node) => node.x)),
    height:
      Math.max(...nodes.map((node) => node.y + node.height)) -
      Math.min(...nodes.map((node) => node.y)),
  };
}
function stableObjects(before: ModelSnapshot, after: ModelSnapshot, viewId: string) {
  assert.deepEqual(after.document.entities, before.document.entities);
  assert.deepEqual(after.document.relationships, before.document.relationships);
  const old = view(before, viewId),
    next = view(after, viewId);
  assert.deepEqual(Object.keys(next.nodes).sort(), Object.keys(old.nodes).sort());
  assert.deepEqual(Object.keys(next.edges).sort(), Object.keys(old.edges).sort());
  for (const [id, node] of Object.entries(old.nodes)) {
    const placed = required(next.nodes[id], `Missing ${id}`);
    assert.deepEqual(
      [placed.entityId, placed.width, placed.height],
      [node.entityId, node.width, node.height],
    );
    assert([placed.x, placed.y].every(Number.isFinite));
  }
  for (const [id, edge] of Object.entries(old.edges)) {
    const nextEdge = required(next.edges[id], `Missing ${id}`);
    assert.deepEqual(
      [nextEdge.relationshipId, nextEdge.sourceOccurrenceId, nextEdge.targetOccurrenceId],
      [edge.relationshipId, edge.sourceOccurrenceId, edge.targetOccurrenceId],
    );
  }
  assert.deepEqual(next.nodeHints, old.nodeHints);
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service,
    url = app.url;
  let seeded = await service.createModel({
    id: modelId,
    name: "Wide organizational layers",
    profileId: "archimate4",
  });
  const operations: Operation[] = [
    { kind: "setViewType", viewId: "main", viewTypeId: "organization" },
    {
      kind: "createView",
      viewId: "typed",
      name: "Specialized organization layout",
      viewTypeId: "business",
    },
  ];
  const items = [
    { id: "company", label: "Customer operations", type: "businessActor" },
    ...ids.map((id, index) => ({
      id,
      label: `${
        [
          "Customer support",
          "Order assurance",
          "Billing services",
          "Regional operations",
          "Delivery partnerships",
          "Data stewardship",
        ][index % 6]
      } ${index + 1}`,
      type: "businessActor",
    })),
    ...Array.from({ length: 4 }, (_, index) => ({
      id: `role-${index}`,
      label:
        ["Escalation lead", "Service reviewer", "Quality owner", "Change coordinator"][index] ??
        "Role",
      type: "role",
    })),
  ];
  for (const [index, item] of items.entries()) {
    operations.push({
      kind: "createEntity",
      entity: {
        ...item,
        properties: {},
        ...(item.id === "company"
          ? {
              ports: [
                {
                  id: "departments",
                  label: "Departments",
                  direction: "out" as const,
                  side: "right" as const,
                  edgeTypes: ["composition"],
                },
              ],
            }
          : {}),
      },
    });
    for (const viewId of ["main", "typed"])
      operations.push({
        kind: "addNodeOccurrence",
        viewId,
        occurrence: {
          id: item.id,
          entityId: item.id,
          x: 100 + (index % 6) * 380,
          y: 100 + Math.floor(index / 6) * 190,
          width: index === 9 ? 390 : 150 + (index % 4) * 35,
          height: 68 + (index % 3) * 20,
        },
      });
  }
  const links = [
    ...ids.map((id) => ({
      id: `owns-${id}`,
      type: "composition",
      sourceId: "company",
      targetId: id,
      sourcePortId: "departments",
    })),
    ...Array.from({ length: 4 }, (_, index) => ({
      id: `assigns-${index}`,
      type: "assignment",
      sourceId: required(ids[index * 5], "Expected assigned department"),
      targetId: `role-${index}`,
    })),
  ];
  for (const link of links) {
    operations.push({ kind: "createRelationship", relationship: { ...link, properties: {} } });
    for (const viewId of ["main", "typed"])
      operations.push({
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id: link.id,
          relationshipId: link.id,
          sourceOccurrenceId: link.sourceId,
          targetOccurrenceId: link.targetId,
        },
      });
  }
  for (const viewId of ["main", "typed"])
    operations.push({
      kind: "updateViewLayout",
      viewId,
      nodeHints: { company: { pinned: true, ports: { departments: { side: "bottom" } } } },
    });
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });
  const profile = service.getProfile("archimate4");
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1480, height: 1100 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  const record = (message: string) => {
    errors.push(message);
    process.stderr.write(`[${phase}] ${message}\n`);
  };
  ui.on("pageerror", (error) => record(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") record(message.text());
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = () => service.getModel(modelId);
  const waitSaved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: "Saved locally" })
      .waitFor({ state: "attached" });
  };
  const waitModel = async (predicate: (snapshot: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 30_000;
    do {
      const snapshot = await model();
      if (predicate(snapshot)) return snapshot;
      await Bun.sleep(25);
    } while (Date.now() < deadline);
    throw new Error(`Model did not reach expected state in ${phase}`);
  };
  const navigate = async (viewId: string) => {
    await ui.goto(`${url}/?model=${modelId}&view=${viewId}`);
    await ui.locator('[data-node-id="node:company"]').waitFor();
    await waitSaved();
    if (!(await ui.locator("#presentation-mode").isVisible()))
      await ui.locator("#view-menu > summary").click();
    if (!(await ui.locator("#presentation-mode").isVisible()))
      await ui.locator("#view-display-settings > summary").click();
    await ui.locator("#presentation-mode").selectOption(display.mode);
    if (await ui.locator("#view-menu").evaluate((element) => (element as HTMLDetailsElement).open))
      await ui.locator("#view-menu > summary").click();
    await ui.locator("#layout-view").waitFor();
  };
  const open = async () => {
    await waitSaved();
    await ui.locator("#layout-view").click();
    await ui.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
    const dialog = ui.locator(".layout-dialog[open]");
    await dialog.waitFor();
    return dialog;
  };
  const configure = async (
    dialog: Locator,
    algorithm: "layered-enhanced" | "archimate.organization",
    wrapping: boolean,
  ) => {
    await dialog.locator('[data-layout-option="algorithm"]').selectOption(algorithm);
    await dialog.locator('[data-layout-option="direction"]').selectOption("down");
    await dialog.locator('[data-layout-option="layer-spacing"]').fill("64");
    await dialog.locator('[data-layout-option="respect-pinned-nodes"]').check();
    await dialog.locator('[data-layout-option="preserve-manual-routes"]').check();
    await dialog.locator('[data-layout-option="wrap-wide-layers"]').setChecked(wrapping);
    await dialog.locator(".layout-layer-settings").evaluate((element) => {
      (element as HTMLDetailsElement).open = true;
    });
    if (wrapping) await dialog.locator('[data-layout-option="target-layer-span"]').fill("720");
    await dialog
      .locator('[data-layout-option="connection-length-priority"]')
      .selectOption("longest-first");
    if (algorithm === "archimate.organization")
      await dialog.locator('[data-layout-option="route-connections"]').uncheck();
  };
  const preview = async (dialog: Locator) => {
    await dialog.locator('.layout-preview[data-layout-state="ready"]').waitFor();
    assert.equal(await dialog.locator(".layout-error").count(), 0);
    const points = (await dialog.locator("[data-preview-entity]").evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => {
          const matrix = (element as SVGGElement).transform.baseVal.consolidate()?.matrix;
          return [
            element.getAttribute("data-preview-entity"),
            { x: matrix?.e ?? 0, y: matrix?.f ?? 0 },
          ];
        }),
      ),
    )) as Record<string, { x: number; y: number }>;
    const measurements = (await dialog
      .getByTestId("layout-edge-lengths")
      .locator("[data-length-metric]")
      .evaluateAll((elements) =>
        Object.fromEntries(
          elements.map((element) => {
            const row = element as HTMLElement;
            return [
              row.dataset.lengthMetric,
              { before: Number(row.dataset.before), after: Number(row.dataset.after) },
            ];
          }),
        ),
      )) as Record<string, { before: number; after: number }>;
    assert.equal(Object.keys(points).length, items.length);
    return { points, measurements };
  };
  const apply = async (dialog: Locator) => {
    const before = await model();
    await dialog.getByRole("button", { name: "Apply layout", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    const next = await waitModel((value) => value.document.revision > before.document.revision);
    await waitSaved();
    return next;
  };
  const capture = async (name: string) => {
    await ui.locator("#zoom-fit").click();
    await ui.waitForFunction(() => {
      const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
      return (
        canvas &&
        [...document.querySelectorAll("#canvas-host [data-node-id]")].every((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            bounds.left >= canvas.left - 2 &&
            bounds.right <= canvas.right + 2 &&
            bounds.top >= canvas.top - 2 &&
            bounds.bottom <= canvas.bottom + 2
          );
        })
      );
    });
    await ui.evaluate(async () => {
      const transforms = () =>
        [...document.querySelectorAll("#canvas-host svg g[transform]")]
          .map((element) => element.getAttribute("transform"))
          .join("|");
      const deadline = performance.now() + 5_000;
      let previous = transforms(),
        stableFrames = 0;
      while (stableFrames < 4) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const current = transforms();
        stableFrames = current === previous ? stableFrames + 1 : 0;
        previous = current;
        if (performance.now() > deadline) throw new Error("Fit viewport did not settle.");
      }
    });
    await ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  };
  const clearEnvelopes = (snapshot: ModelSnapshot, viewId: string) => {
    const projected = projectView(snapshot.document, profile, viewId),
      ports = portsForView(snapshot.document, profile, projected, display);
    const bounds = Object.values(projected.nodes).map((node) => ({
      id: node.id,
      ...nodePortLayoutBounds(node, ports.get(node.id)),
    }));
    for (const [index, first] of bounds.entries())
      for (const second of bounds.slice(index + 1))
        assert(
          !(
            first.x < second.x + second.width - 0.001 &&
            first.x + first.width > second.x + 0.001 &&
            first.y < second.y + second.height - 0.001 &&
            first.y + first.height > second.y + 0.001
          ),
          `${first.id}/${second.id} node or port envelopes overlap`,
        );
  };

  for (const [viewId, algorithm] of [
    ["main", "layered-enhanced"],
    ["typed", "archimate.organization"],
  ] as const) {
    phase = `${viewId}: unwrapped baseline`;
    await navigate(viewId);
    let dialog = await open();
    await configure(dialog, algorithm, false);
    await preview(dialog);
    const baseline = await apply(dialog);
    clearEnvelopes(baseline, viewId);
    await capture(`${viewId}-before`);
    const baselineSize = extent(Object.values(view(baseline, viewId).nodes));
    const baselineLengths = measureViewEdgeLengths(
      baseline.document,
      profile,
      viewId,
      display,
    ).summary;
    phase = `${viewId}: wrapped read-only preview`;
    dialog = await open();
    await configure(dialog, algorithm, true);
    const reviewed = await preview(dialog);
    assert.equal(
      (await model()).checksum,
      baseline.checksum,
      "Preview must not write geometry or preferences.",
    );
    assert(
      new Set(ids.map((id) => required(reviewed.points[id], id).y)).size > 1,
      "One semantic layer wraps into several rows.",
    );
    sameLength(reviewed.measurements.maxLength?.before, baselineLengths.maxLength);
    sameLength(reviewed.measurements.totalLength?.before, baselineLengths.totalLength);
    await dialog.locator(".layout-incident-lengths > summary").click();
    assert.equal(await dialog.locator("[data-incident-node]").count(), 8);
    await dialog
      .locator('[aria-label="Order incident connection lengths"]')
      .selectOption("totalLength");
    assert.equal(
      await dialog.locator('.layout-preview[data-layout-state="ready"]').count(),
      1,
      "Sorting measurements must not rerun layout.",
    );
    await dialog.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await ui.screenshot({
      path: path.join(artifacts, `${viewId}-preview-metrics.png`),
      fullPage: true,
    });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(
      (await model()).checksum,
      baseline.checksum,
      "Cancel must leave the baseline unchanged.",
    );

    phase = `${viewId}: apply wrapping and verify exact metrics`;
    dialog = await open();
    await configure(dialog, algorithm, true);
    // A setting change invalidates the preceding preview before the next one is accepted.
    await preview(dialog);
    await dialog.locator('[data-layout-option="target-layer-span"]').fill("800");
    assert.equal(await dialog.getByTestId("layout-edge-lengths").isVisible(), false);
    await dialog.locator('[data-layout-option="target-layer-span"]').fill("720");
    const ready = await preview(dialog),
      wrapped = await apply(dialog);
    stableObjects(baseline, wrapped, viewId);
    clearEnvelopes(wrapped, viewId);
    const wrappedView = view(wrapped, viewId),
      wrappedSize = extent(Object.values(wrappedView.nodes));
    assert.deepEqual(
      wrappedView.nodes.company,
      view(seeded, viewId).nodes.company,
      "A pinned root keeps its exact geometry across both layouts.",
    );
    assert(
      wrappedSize.width < baselineSize.width * 0.65,
      "Wrapping materially reduces the same graph's cross-axis width.",
    );
    const wrappedLengths = measureViewEdgeLengths(
      wrapped.document,
      profile,
      viewId,
      display,
    ).summary;
    assert(
      wrappedLengths.maxLength < baselineLengths.maxLength,
      "The wide fixture's longest connection becomes shorter.",
    );
    sameLength(ready.measurements.maxLength?.after, wrappedLengths.maxLength);
    sameLength(ready.measurements.totalLength?.after, wrappedLengths.totalLength);
    assert.equal(wrappedView.layout?.layerWrapping, true);
    assert.equal(wrappedView.layout?.maxLayerSpan, 720);
    assert.equal(wrappedView.layout?.edgeLengthPriority, "longest-first");
    await capture(`${viewId}-after`);
    observations[viewId] = {
      baseline: {
        ...baselineSize,
        maxLength: baselineLengths.maxLength,
        totalLength: baselineLengths.totalLength,
      },
      wrapped: {
        ...wrappedSize,
        maxLength: wrappedLengths.maxLength,
        totalLength: wrappedLengths.totalLength,
      },
      readOnlyPreview: true,
      endpointClosure: true,
      nodePortClearance: true,
      pinnedRootPreserved: true,
    };

    phase = `${viewId}: undo, redo and remembered settings`;
    await ui.locator("#undo-edit").click();
    const undone = await waitModel((value) => value.document.revision > wrapped.document.revision);
    await waitSaved();
    assert.deepEqual(view(undone, viewId), view(baseline, viewId));
    await ui.locator("#redo-edit").click();
    const redone = await waitModel((value) => value.document.revision > undone.document.revision);
    await waitSaved();
    assert.deepEqual(view(redone, viewId), wrappedView);
    await navigate(viewId);
    dialog = await open();
    assert.equal(await dialog.locator('[data-layout-option="algorithm"]').inputValue(), algorithm);
    assert.equal(await dialog.locator('[data-layout-option="wrap-wide-layers"]').isChecked(), true);
    await dialog.locator(".layout-layer-settings").evaluate((element) => {
      (element as HTMLDetailsElement).open = true;
    });
    assert.equal(
      await dialog.locator('[data-layout-option="target-layer-span"]').inputValue(),
      "720",
    );
    assert.equal(
      await dialog.locator('[data-layout-option="connection-length-priority"]').inputValue(),
      "longest-first",
    );
    if (algorithm === "archimate.organization")
      await dialog.locator('[data-layout-option="route-connections"]').uncheck();
    await dialog.locator('[data-layout-option="direction"]').selectOption("right");
    const horizontal = await preview(dialog);
    assert(
      new Set(ids.map((id) => required(horizontal.points[id], id).x)).size > 1,
      "Horizontal layers wrap into columns.",
    );
    await dialog
      .locator('[data-layout-option="connection-length-priority"]')
      .selectOption("total-first");
    await preview(dialog);
    if (viewId === "main") {
      await ui.setViewportSize({ width: 390, height: 844 });
      await dialog.evaluate((element) => {
        element.scrollTop = 0;
      });
      assert(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
      assert(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await ui.screenshot({ path: path.join(artifacts, "controls-mobile.png"), fullPage: true });
      await ui.setViewportSize({ width: 1480, height: 1100 });
    } else {
      await dialog
        .locator('[data-layout-option="algorithm"]')
        .selectOption("archimate.process-spine");
      assert.equal(
        await dialog.locator('[data-layout-option="wrap-wide-layers"]').isVisible(),
        false,
        "Semantic matrix layouts do not offer layer wrapping.",
      );
      assert.equal(
        await dialog.locator('[data-layout-option="target-layer-span"]').isVisible(),
        false,
      );
      assert.equal(
        await dialog.locator('[data-layout-option="connection-length-priority"]').isVisible(),
        true,
      );
    }
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal((await model()).checksum, redone.checksum);

    if (algorithm === "layered-enhanced") {
      phase = "classic Layered controls, strip, and saved default";
      dialog = await open();
      const mode = dialog.locator('[data-layout-option="algorithm"]');
      assert.equal(await mode.locator('option[value="layered"]').textContent(), "Layered");
      assert.equal(
        await mode.locator('option[value="layered-enhanced"]').textContent(),
        "Layered enhanced",
      );
      for (const option of ["wrap-wide-layers", "respect-pinned-nodes", "preserve-manual-routes"])
        assert(await dialog.locator(`[data-layout-option="${option}"]`).isVisible());
      await mode.selectOption("layered");
      assert.equal(
        await dialog.locator('[data-layout-option="wrap-wide-layers"]').isVisible(),
        false,
      );
      for (const option of ["respect-pinned-nodes", "preserve-manual-routes"])
        assert(await dialog.locator(`[data-layout-option="${option}"]`).isVisible());
      assert.equal(await dialog.locator(".layout-layer-settings").isVisible(), false);
      assert(await dialog.locator('[data-layout-option="reset-edge-routes"]').isEnabled());
      await dialog.locator('[data-layout-option="direction"]').selectOption("down");
      const relationDirection = dialog.getByLabel("Relationship direction", { exact: true });
      assert.equal(await relationDirection.inputValue(), "reverse");
      // This strip fixture is company → departments → roles. In reverse order,
      // departments with assigned roles occupy a different rank from leaf departments.
      await relationDirection.selectOption("forward");
      const classic = await preview(dialog);
      const rows = ids.map((id) => ({
        top: required(classic.points[id], id).y,
        height: required(wrappedView.nodes[id], id).height,
      }));
      assert(
        Math.max(...rows.map(({ top }) => top)) <
          Math.min(...rows.map(({ top, height }) => top + height)),
        "One horizontal line passes through all department nodes in the classic strip.",
      );
      assert.deepEqual(classic.measurements, {});
      assert.equal(await dialog.getByTestId("layout-edge-lengths").isVisible(), false);
      const classicSaved = await apply(dialog);
      assert.equal(view(classicSaved, viewId).layout?.preset, undefined);
      dialog = await open();
      assert.equal(
        await dialog.locator('[data-layout-option="algorithm"]').inputValue(),
        "layered",
      );
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await ui.locator("#undo-edit").click();
      const restored = await waitModel(
        (value) => value.document.revision > classicSaved.document.revision,
      );
      await waitSaved();
      assert.deepEqual(view(restored, viewId), wrappedView);
    }
  }

  phase = "public Layered enhanced planner and stale apply guard";
  const snapshot = await model();
  const response = await fetch(`${url}/api/models/${modelId}/layout-plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
    body: JSON.stringify({
      viewId: "main",
      options: {
        algorithm: "layered-enhanced",
        direction: "left",
        spacing: 64,
        layerWrapping: true,
        maxLayerSpan: 720,
        edgeLengthPriority: "total-first",
        display,
      },
    }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const planned = (await response.json()) as {
    readOnly: boolean;
    checksum: string;
    changeSet: ChangeSet;
  };
  assert.equal(planned.readOnly, true);
  assert.equal(planned.checksum, snapshot.checksum);
  assert.equal((await model()).checksum, snapshot.checksum);
  const currentNode = required(view(snapshot, "main").nodes.company, "Company occurrence");
  await service.apply(modelId, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: [
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "company",
        bounds: {
          x: currentNode.x + 13,
          y: currentNode.y,
          width: currentNode.width,
          height: currentNode.height,
        },
      },
    ],
  });
  const stale = await fetch(`${url}/api/models/${modelId}/changes`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
    body: JSON.stringify(planned.changeSet),
  });
  assert.equal(stale.status, 409, "A public preview cannot overwrite newer geometry.");
  observations.publicPlanner = { sameLayeredEngine: true, readOnly: true, staleRejected: true };
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(`${JSON.stringify({ ok: true, artifacts, observations }, null, 2)}\n`);
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => {});
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: error instanceof Error ? error.stack : String(error),
        errors,
        cspViolations,
        observations,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
