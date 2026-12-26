/** Browser regression for explicit subsystem layouts. Build first; set CHROMIUM_PATH. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { Bounds, DiagramView, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { applyOperations } from "#diagram/domain.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.TYPED_LAYOUT_ARTIFACTS ?? path.join(repository, ".tmp/typed-layout-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "typed-layout-browser-"));
const modelId = "typed-layout-ui";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const errors: string[] = [],
  cspViolations: unknown[] = [];
const observations: Record<string, unknown> = {};

interface NodeSpec {
  id: string;
  type: string;
  label: string;
  properties?: Record<string, string>;
}
interface EdgeSpec {
  id: string;
  type: string;
  sourceId: string;
  targetId: string;
  manual?: boolean;
}
interface Scenario {
  id: string;
  name: string;
  type: string;
  layout: string;
  direction: "right" | "down";
  routeEdges: boolean;
  nodes: NodeSpec[];
  edges: EdgeSpec[];
}
const n = (
  id: string,
  type: string,
  label: string,
  properties?: Record<string, string>,
): NodeSpec => ({ id, type, label, ...(properties ? { properties } : {}) });
const e = (
  id: string,
  type: string,
  sourceId: string,
  targetId: string,
  manual = false,
): EdgeSpec => ({ id, type, sourceId, targetId, manual });
const scenarios: Scenario[] = [
  {
    id: "process",
    name: "Order process with performers",
    type: "process",
    layout: "archimate.process-spine",
    direction: "down",
    routeEdges: true,
    nodes: [
      n("p-start", "event", "Order received"),
      n("p-check", "process", "Validate order"),
      n("p-pack", "process", "Pack and dispatch"),
      n("p-reject", "process", "Resolve invalid order"),
      n("p-finish", "event", "Order completed"),
      n("p-actor", "businessActor", "Order operations"),
      n("p-role", "role", "Order reviewer"),
      n("p-record", "businessObject", "Customer order"),
      n("p-service", "service", "Order fulfilment"),
    ],
    edges: [
      e("p-start-check", "triggering", "p-start", "p-check"),
      e("p-check-pack", "triggering", "p-check", "p-pack"),
      e("p-check-reject", "triggering", "p-check", "p-reject"),
      e("p-pack-finish", "triggering", "p-pack", "p-finish"),
      e("p-reject-finish", "triggering", "p-reject", "p-finish"),
      e("p-actor-role", "assignment", "p-actor", "p-role", true),
      e("p-role-check", "assignment", "p-role", "p-check"),
      e("p-check-record", "access", "p-check", "p-record"),
      e("p-pack-service", "realization", "p-pack", "p-service"),
    ],
  },
  {
    id: "deployment",
    name: "Orders application deployment",
    type: "deployment",
    layout: "archimate.deployment",
    direction: "down",
    routeEdges: true,
    nodes: [
      n("d-web", "applicationComponent", "Orders web application"),
      n("d-api", "applicationComponent", "Orders API"),
      n("d-web-build", "artifact", "Web distribution"),
      n("d-api-build", "artifact", "Orders container image"),
      n("d-software", "systemSoftware", "Container runtime"),
      n("d-device", "device", "Compute host"),
      n("d-node", "node", "Production runtime"),
      n("d-network", "communicationNetwork", "Service network"),
    ],
    edges: [
      e("d-realize-web", "realization", "d-web-build", "d-web"),
      e("d-realize-api", "realization", "d-api-build", "d-api"),
      e("d-host-web", "assignment", "d-software", "d-web-build"),
      e("d-host-api", "assignment", "d-software", "d-api-build"),
      e("d-run-software", "assignment", "d-device", "d-software"),
      e("d-compose-device", "composition", "d-node", "d-device"),
      e("d-network-node", "association", "d-network", "d-node"),
    ],
  },
  {
    id: "pi-board",
    name: "Orders PI planning board",
    type: "safe:planning",
    layout: "safe.pi-board",
    direction: "right",
    routeEdges: true,
    nodes: [
      n("s-art", "safe:art", "Orders ART"),
      n("s-team-a", "safe:agileTeam", "Order experience"),
      n("s-team-b", "safe:agileTeam", "Order platform"),
      n("s-pi", "safe:pi", "PI 2026.1", { startDate: "2026-01-05" }),
      n("s-iteration-1", "safe:iteration", "Iteration 1", { startDate: "2026-01-05" }),
      n("s-iteration-2", "safe:iteration", "Iteration 2", { startDate: "2026-01-19" }),
      n("s-a1", "safe:story", "Review the order"),
      n("s-a2", "safe:story", "Send order updates"),
      n("s-b1", "safe:story", "Expose order status"),
      n("s-shared", "safe:story", "Shared reliability work"),
      n("s-unassigned", "safe:story", "Unassigned discovery"),
      n("s-feature", "safe:feature", "Order visibility"),
    ],
    edges: [
      e("s-org-a", "safe:organizes", "s-art", "s-team-a"),
      e("s-org-b", "safe:organizes", "s-art", "s-team-b"),
      e("s-art-pi", "safe:schedules", "s-art", "s-pi"),
      e("s-pi-i1", "safe:schedules", "s-pi", "s-iteration-1"),
      e("s-pi-i2", "safe:schedules", "s-pi", "s-iteration-2"),
      e("s-pi-feature", "safe:plans", "s-pi", "s-feature"),
      e("s-i1-a1", "safe:plans", "s-iteration-1", "s-a1"),
      e("s-i1-b1", "safe:plans", "s-iteration-1", "s-b1"),
      e("s-i2-a2", "safe:plans", "s-iteration-2", "s-a2"),
      e("s-i2-shared", "safe:plans", "s-iteration-2", "s-shared"),
      e("s-a-a1", "safe:delivers", "s-team-a", "s-a1"),
      e("s-a-a2", "safe:delivers", "s-team-a", "s-a2"),
      e("s-b-b1", "safe:delivers", "s-team-b", "s-b1"),
      e("s-a-shared", "safe:delivers", "s-team-a", "s-shared"),
      e("s-b-shared", "safe:delivers", "s-team-b", "s-shared"),
      e("s-dependency", "safe:dependsOn", "s-a2", "s-b1"),
    ],
  },
];

function view(snapshot: ModelSnapshot, id: string): DiagramView {
  const found = snapshot.document.views[id];
  assert(found, `Missing view ${id}`);
  return found;
}
function stableContent(before: ModelSnapshot, after: ModelSnapshot, viewId: string): void {
  assert.deepEqual(
    after.document.entities,
    before.document.entities,
    "Layout must not edit shared objects.",
  );
  assert.deepEqual(
    after.document.relationships,
    before.document.relationships,
    "Layout must not edit relationship meaning or endpoints.",
  );
  assert.deepEqual(
    Object.keys(after.document.views).sort(),
    Object.keys(before.document.views).sort(),
  );
  for (const [id, other] of Object.entries(before.document.views))
    if (id !== viewId)
      assert.deepEqual(after.document.views[id], other, "Other views must retain their geometry.");
  const old = view(before, viewId),
    next = view(after, viewId);
  assert.deepEqual(Object.keys(next.nodes).sort(), Object.keys(old.nodes).sort());
  assert.deepEqual(Object.keys(next.edges).sort(), Object.keys(old.edges).sort());
  for (const [id, node] of Object.entries(old.nodes)) {
    const placed = next.nodes[id];
    assert(placed);
    assert.deepEqual(
      [placed.id, placed.entityId, placed.width, placed.height],
      [node.id, node.entityId, node.width, node.height],
    );
    assert([placed.x, placed.y, placed.width, placed.height].every(Number.isFinite));
  }
  for (const [id, edge] of Object.entries(old.edges)) {
    const routed = next.edges[id];
    assert(routed);
    assert.deepEqual(
      [routed.id, routed.relationshipId, routed.sourceOccurrenceId, routed.targetOccurrenceId],
      [edge.id, edge.relationshipId, edge.sourceOccurrenceId, edge.targetOccurrenceId],
    );
    assert(
      (routed.routingPoints ?? []).every(
        (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
      ),
    );
  }
  assert.deepEqual(next.nodeHints, old.nodeHints);
}
function semanticArrangement(
  scenario: Scenario,
  nodes: Record<string, Pick<Bounds, "x" | "y">>,
  order: "forward" | "reverse",
): void {
  const position = (id: string) => {
    const found = nodes[id];
    assert(found, `Missing placed node ${id}`);
    // Compare in reading order. Reverse presentation turns the entire board by 180 degrees.
    return order === "reverse" ? { x: -found.x, y: -found.y } : found;
  };
  const chain =
    scenario.id === "process"
      ? ["p-start", "p-check", "p-pack", "p-finish"]
      : scenario.id === "deployment"
        ? ["d-web", "d-web-build", "d-software", "d-device", "d-node", "d-network"]
        : [];
  for (const [index, id] of chain.entries()) {
    const previous = chain[index - 1];
    if (previous)
      assert(
        position(id).y > position(previous).y,
        "The selected top-to-bottom semantic ordering must be visible.",
      );
  }
  if (scenario.id === "pi-board") {
    assert(
      position("s-iteration-1").x < position("s-iteration-2").x,
      "Explicit start dates order iteration columns.",
    );
    assert(position("s-a1").x < position("s-a2").x, "Explicit planning links choose work columns.");
    assert(position("s-a1").y < position("s-b1").y, "Explicit teams define separate lanes.");
    assert(
      position("s-shared").y > position("s-b1").y,
      "Work owned by both teams remains in a shared lane.",
    );
    assert(
      position("s-unassigned").x > position("s-a2").x,
      "Unassigned work must not receive an invented iteration.",
    );
  }
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  const url = app.url;
  let seeded = await service.createModel({
    id: modelId,
    name: "Typed layout verification",
    profileId: "archimate4",
  });
  const operations: Operation[] = [];
  for (const scenario of scenarios) {
    operations.push({
      kind: "createView",
      viewId: scenario.id,
      name: scenario.name,
      viewTypeId: scenario.type,
    });
    for (const [index, item] of scenario.nodes.entries()) {
      operations.push({
        kind: "createEntity",
        entity: {
          id: item.id,
          type: item.type,
          label: item.label,
          properties: item.properties ?? {},
        },
      });
      const fixed =
        item.id === "p-actor"
          ? { x: 60, y: 60 }
          : item.id === "p-role"
            ? { x: 380, y: 60 }
            : undefined;
      operations.push({
        kind: "addNodeOccurrence",
        viewId: scenario.id,
        occurrence: {
          id: item.id,
          entityId: item.id,
          x: fixed?.x ?? 80 + ((index * 7) % 4) * 310,
          y: fixed?.y ?? 240 + ((index * 3) % 5) * 170,
          width: 200 + (index % 3) * 20,
          height: 84 + (index % 2) * 10,
        },
      });
    }
    for (const item of scenario.edges) {
      operations.push({
        kind: "createRelationship",
        relationship: {
          id: item.id,
          type: item.type,
          sourceId: item.sourceId,
          targetId: item.targetId,
          properties: {},
        },
      });
      operations.push({
        kind: "addEdgeOccurrence",
        viewId: scenario.id,
        occurrence: {
          id: item.id,
          relationshipId: item.id,
          sourceOccurrenceId: item.sourceId,
          targetOccurrenceId: item.targetId,
          ...(item.manual
            ? {
                routeMode: "manual" as const,
                routing: "polyline" as const,
                routingPoints: [
                  { x: 320, y: 110 },
                  { x: 350, y: 110 },
                ],
              }
            : {}),
        },
      });
    }
  }
  operations.push(
    { kind: "updateViewLayout", viewId: "process", nodeHints: { "p-actor": { pinned: true } } },
    {
      kind: "includeObjects",
      viewId: "main",
      entityIds: ["p-start", "p-check"],
      includeRelations: true,
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodes: { "p-check": { x: 440, y: 260, width: 172, height: 62 } },
      settings: { connectionRouting: "direct", caption: "hidden" },
    },
  );
  seeded = await service.apply(modelId, {
    expectedRevision: seeded.document.revision,
    expectedChecksum: seeded.checksum,
    operations,
  });

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1480, height: 1100 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  const recordError = (message: string) => {
    errors.push(message);
    process.stderr.write(`[${phase}] ${message}\n`);
  };
  ui.on("pageerror", (error) => recordError(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") recordError(message.text());
  });
  // The isolated diagram server has no agent host.
  await ui.route(`${url}/api/agent/config`, (route) => route.fulfill({ json: { enabled: false } }));
  await observeContentSecurityPolicy(ui, cspViolations);
  const model = () => service.getModel(modelId);
  const waitSaved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui
      .locator('#save-state[data-saving="false"]')
      .filter({ hasText: "Saved locally" })
      .waitFor({ state: "attached" });
  };
  const waitModel = async (check: (snapshot: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 30_000;
    do {
      const snapshot = await model();
      if (check(snapshot)) return snapshot;
      await Bun.sleep(25);
    } while (Date.now() < deadline);
    throw new Error(`Model did not reach the expected state in ${phase}`);
  };
  const navigate = async (id: string, firstNode: string) => {
    await ui.goto(`${url}/?model=${modelId}&view=${id}`);
    await ui.locator(`[data-node-id="node:${firstNode}"]`).waitFor();
    await waitSaved();
    await ui.waitForFunction(() =>
      Boolean(document.querySelector<HTMLSelectElement>("#view-type")?.value),
    );
    await ui.locator("#layout-view").waitFor();
  };
  const screenshot = (name: string) =>
    ui.screenshot({ path: path.join(artifacts, `${name}.png`), fullPage: true });
  const openLayout = async () => {
    await waitSaved();
    await ui.locator("#layout-view").click();
    await ui.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
    const dialog = ui.locator(".layout-dialog[open]");
    await dialog.waitFor();
    return dialog;
  };
  const configure = async (dialog: Locator, scenario: Scenario) => {
    await dialog.locator('[data-layout-option="algorithm"]').selectOption(scenario.layout);
    await dialog.locator('[data-layout-option="direction"]').selectOption(scenario.direction);
    await dialog.getByLabel("Layer spacing", { exact: true }).fill("64");
    // The dense planning board needs room for multiple tracks between iterations.
    if (scenario.id === "pi-board")
      await dialog.getByLabel("Edge to edge distance", { exact: true }).fill("8");
    // Smooth connections need not have bends. Exercise the perpendicular router explicitly.
    await dialog.getByLabel("Default edge shape", { exact: true }).selectOption("perpendicular");
    await dialog
      .locator('[data-layout-option="route-connections"]')
      .setChecked(scenario.routeEdges);
  };
  const preview = async (dialog: Locator) => {
    await dialog.locator('.layout-preview[data-layout-state="ready"]').waitFor();
    assert.equal(await dialog.locator(".layout-error").count(), 0);
    return dialog.locator("[data-preview-entity]").evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => {
          const transform = (element as SVGGElement).transform.baseVal.consolidate()?.matrix;
          return [
            element.getAttribute("data-preview-entity"),
            { x: transform?.e ?? 0, y: transform?.f ?? 0 },
          ];
        }),
      ),
    ) as Promise<Record<string, { x: number; y: number }>>;
  };
  const apply = async (dialog: Locator) => {
    await dialog.getByRole("button", { name: "Apply layout", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await waitSaved();
    return model();
  };

  phase = "automatic connection repair under editor CSP";
  await navigate("main", "p-start");
  const repairBase = await model();
  await ui.locator('[data-node-id="node:p-start"]').click();
  await ui.locator('[data-node-id="node:p-start"].selected').waitFor();
  await ui.locator("#layout-view").click();
  await ui.locator('#canvas-context-menu [data-action-id="repair-connections"]').click();
  const repair = ui.getByTestId("confirm-action-dialog");
  await repair.waitFor();
  assert.equal(await repair.locator("[data-preview-entity]").count(), 2);
  assert.equal((await model()).checksum, repairBase.checksum);
  await repair.getByRole("button", { name: "Apply layout", exact: true }).click();
  const repaired = await waitModel((s) => s.document.revision > repairBase.document.revision);
  const repairedView = view(repaired, "main");
  assert.equal(repaired.document.revision, repairBase.document.revision + 1);
  assert.deepEqual(repairedView.nodes, view(repairBase, "main").nodes);
  assert.deepEqual(repairedView.layout, view(repairBase, "main").layout);
  assert.equal(repairedView.edges["p-start-check"]?.routeMode, "auto");
  assert.equal(repairedView.edges["p-start-check"]?.routing, "orthogonal-rounded");
  assert(repairedView.edges["p-start-check"]?.routingPoints?.length);
  await waitSaved();
  await ui.locator("#undo-edit").click();
  const restored = await waitModel((s) => s.document.revision > repaired.document.revision);
  assert.deepEqual(view(restored, "main"), view(repairBase, "main"));
  observations.connectionRepair = { previewReadOnly: true, restored: true };

  for (const scenario of scenarios) {
    phase = `${scenario.id}: discover, preview and cancel`;
    const firstNode = scenario.nodes[0];
    assert(firstNode);
    await navigate(scenario.id, firstNode.id);
    const before = await model();
    await screenshot(`${scenario.id}-before`);
    let dialog = await openLayout();
    assert.equal(
      await dialog.locator('[data-layout-option="algorithm"]').inputValue(),
      "schematic",
      "An unsaved view uses the shared Schematic default; specialized layouts remain an explicit choice.",
    );
    assert.equal(
      await dialog
        .locator(
          `optgroup[label="Specialized for this view type"] option[value="${scenario.layout}"]`,
        )
        .count(),
      1,
    );
    const wrongSystem = scenario.layout.startsWith("safe.") ? "archimate." : "safe.";
    assert.equal(
      await dialog
        .locator(`optgroup[label="Specialized for this view type"] option[value^="${wrongSystem}"]`)
        .count(),
      0,
    );
    for (const algorithm of ["layered", "schematic", "radial", "grid", "circle"])
      assert.equal(await dialog.locator(`option[value="${algorithm}"]`).count(), 1);
    await configure(dialog, scenario);
    const order = scenario.id === "pi-board" ? "reverse" : "forward";
    const orderControl = dialog.getByLabel("Relationship direction", { exact: true });
    assert.equal(await orderControl.inputValue(), order);
    if (scenario.id === "pi-board") {
      const routing = dialog.locator('[data-layout-option="route-connections"]');
      await routing.uncheck();
      await orderControl.selectOption("forward");
      semanticArrangement(scenario, await preview(dialog), "forward");
      await orderControl.selectOption(order);
      await routing.check();
    }
    if (scenario.id === "process") {
      phase = "process: Tidy hierarchy restores routing after an Advanced override";
      const routing = dialog.locator('[data-layout-option="route-connections"]');
      await routing.uncheck();
      await preview(dialog);
      assert.equal(await routing.isChecked(), false);
      assert.equal(
        await dialog.getByTestId("typed-layout-quality").isVisible(),
        false,
        "A position-only preview must not report routed connection quality.",
      );
      await dialog.locator('[data-layout-preset="hierarchy"]').click();
      assert.equal(
        await dialog.locator('[data-layout-option="algorithm"]').inputValue(),
        scenario.layout,
      );
      assert(
        await routing.isChecked(),
        "Reselecting Tidy hierarchy restores the resolved typed routing option.",
      );
      assert.equal(
        await dialog.locator('[data-layout-option="direction"]').inputValue(),
        scenario.direction,
      );
      assert.equal(await dialog.getByLabel("Layer spacing", { exact: true }).inputValue(), "64");
    }
    assert.equal(await dialog.getByTestId("typed-layout-description").isVisible(), true);
    const archimate = scenario.layout.startsWith("archimate.");
    for (const label of [
      "Respect pinned nodes",
      "Preserve manual routes",
      "Preserve groups and swimlanes",
    ])
      assert.equal(await dialog.getByLabel(label, { exact: true }).isChecked(), archimate, label);
    semanticArrangement(scenario, await preview(dialog), order);
    const quality = dialog.getByTestId("typed-layout-quality");
    assert.equal(
      await quality.isVisible(),
      true,
      "Routed typed previews report their verified quality.",
    );
    const previewStatus = (await dialog.locator(".layout-status").textContent()) ?? "";
    assert.match(previewStatus, /\d+ pass(?:es)? · [\d.]+s/);
    if (scenario.id === "process") {
      assert.match(
        previewStatus,
        /[1-9]\d* routes? to update/,
        "The reselected goal runs a routed preview, rather than only changing the checkbox.",
      );
      observations.typedGoalRestoresRouting = {
        layout: scenario.layout,
        positionOnlyPreviewVerified: true,
        routingRestored: true,
        routedPreviewVerified: true,
        directionAndSpacingRetained: true,
      };
    }
    await quality.locator("summary").click();
    assert.match((await quality.textContent()) ?? "", /Overlapping tracks/);
    assert.deepEqual(
      (await model()).document,
      before.document,
      "Preview must not write geometry or metadata.",
    );
    await screenshot(`${scenario.id}-preview`);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(
      (await model()).document,
      before.document,
      "Cancel must preserve the complete model.",
    );

    phase = `${scenario.id}: apply and preserve content`;
    let expected: DiagramView | undefined;
    if (scenario.id === "process") {
      const response: Response = await fetch(`${app.url}/api/models/${modelId}/layout-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          viewId: scenario.id,
          options: {
            algorithm: "typed",
            layoutId: scenario.layout,
            direction: scenario.direction,
            spacing: 64,
            connectionRouting: "perpendicular",
            routeEdges: scenario.routeEdges,
            respectPins: true,
            preserveManualRoutes: true,
          },
        }),
      });
      assert.equal(response.status, 200, await response.clone().text());
      const planned = (await response.json()) as {
        readOnly: boolean;
        changeSet: { operations: Operation[] };
      };
      assert.equal(planned.readOnly, true);
      assert.deepEqual((await model()).document, before.document);
      expected = applyOperations(
        before.document,
        service.getModelProfile(before.document),
        planned.changeSet.operations,
      ).views[scenario.id];
    }
    dialog = await openLayout();
    await configure(dialog, scenario);
    let after = await apply(dialog);
    assert.equal(view(after, scenario.id).layout?.preset, "typed");
    assert.deepEqual(view(after, scenario.id).layout?.typedLayout, {
      id: scenario.layout,
      version: 2,
    });
    assert.equal(view(after, scenario.id).layout?.direction, scenario.direction);
    assert.equal(view(after, scenario.id).layout?.spacing, 64);
    stableContent(before, after, scenario.id);
    assert.equal(view(after, scenario.id).layout?.relationDirection, order);
    semanticArrangement(scenario, view(after, scenario.id).nodes, order);
    if (expected)
      assert.deepEqual(
        view(after, scenario.id),
        expected,
        "Browser apply and read-only API must agree on the same layout options.",
      );
    if (scenario.id === "process") {
      for (const id of ["p-actor", "p-role"])
        assert.deepEqual(
          view(after, scenario.id).nodes[id],
          view(before, scenario.id).nodes[id],
          "Pins and manual-route endpoints retain their placement.",
        );
      assert.deepEqual(
        view(after, scenario.id).edges["p-actor-role"],
        view(before, scenario.id).edges["p-actor-role"],
      );
      phase = "process: undo and reapply";
      const revision = after.document.revision;
      await ui.locator("#undo-edit").click();
      after = await waitModel((snapshot) => snapshot.document.revision > revision);
      await waitSaved();
      assert.deepEqual(
        view(after, scenario.id),
        view(before, scenario.id),
        "Undo must restore exact geometry and prior layout settings.",
      );
      dialog = await openLayout();
      await configure(dialog, scenario);
      after = await apply(dialog);
      assert.deepEqual(view(after, scenario.id), expected);
    }
    if (scenario.routeEdges)
      assert(
        Object.values(view(after, scenario.id).edges).some(
          (edge) => edge.routeMode === "auto" && edge.routingPoints?.length,
        ),
        "The routing checkbox must run actual connection routing.",
      );
    phase = `${scenario.id}: reload remembered choice`;
    await navigate(scenario.id, firstNode.id);
    await ui.locator("#zoom-fit").click();
    await ui.waitForFunction(
      (ids) => {
        const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
        return (
          canvas &&
          ids.every((id) => {
            const node = document
              .querySelector(`[data-node-id="node:${id}"]`)
              ?.getBoundingClientRect();
            return (
              node &&
              node.width > 0 &&
              node.height > 0 &&
              node.left >= canvas.left &&
              node.top >= canvas.top &&
              node.right <= canvas.right &&
              node.bottom <= canvas.bottom
            );
          })
        );
      },
      scenario.nodes.map((node) => node.id),
    );
    await ui.evaluate(async () => {
      const transforms = () =>
        Array.from(document.querySelectorAll("#canvas-host svg g[transform]"))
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
    await screenshot(`${scenario.id}-after`);
    dialog = await openLayout();
    assert.equal(
      await dialog.locator('[data-layout-option="algorithm"]').inputValue(),
      scenario.layout,
    );
    assert.equal(
      await dialog.locator('[data-layout-option="direction"]').inputValue(),
      scenario.direction,
    );
    await configure(dialog, scenario);
    await preview(dialog);
    if (scenario.id === "process") {
      // With group protection enabled, a zero-change preview cannot be submitted.
      assert.equal(
        await dialog.locator(".layout-preview").getAttribute("data-pending-changes"),
        "0",
      );
      assert(await dialog.getByRole("button", { name: "Apply layout", exact: true }).isDisabled());
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      const repeated = await model();
      assert.equal(repeated.checksum, after.checksum);
      assert.deepEqual(
        view(repeated, scenario.id),
        view(after, scenario.id),
        "Repeating the same typed layout must not drift positions or routes.",
      );
    } else {
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
    }
    observations[scenario.id] = {
      layout: scenario.layout,
      nodes: scenario.nodes.length,
      relationships: scenario.edges.length,
      previewReadOnly: true,
      semanticsUnchanged: true,
      direction: scenario.direction,
      routeEdges: scenario.routeEdges,
      previewStatus,
      qualityReported: true,
    };
  }

  phase = "general view fallback";
  await navigate("main", "p-start");
  const beforeGeneric = await model(),
    generic = await openLayout();
  assert.equal(
    await generic.locator('optgroup[label="Specialized for this view type"]').count(),
    0,
  );
  await generic.locator('[data-layout-option="algorithm"]').selectOption("grid");
  await preview(generic);
  await generic.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.deepEqual((await model()).document, beforeGeneric.document);

  phase = "narrow typed layout dialog";
  await navigate("process", "p-start");
  await ui.setViewportSize({ width: 390, height: 844 });
  await ui.getByRole("button", { name: "Automatic layout", exact: true }).waitFor();
  const mobileBefore = await model(),
    mobile = await openLayout();
  const processScenario = scenarios.find((scenario) => scenario.id === "process");
  assert(processScenario);
  await configure(mobile, processScenario);
  await preview(mobile);
  const box = await mobile.boundingBox();
  assert(box && box.x >= 0 && box.x + box.width <= 390);
  assert(
    await mobile.evaluate((element) => element.scrollWidth <= element.clientWidth),
    "The dialog must fit without horizontal scrolling.",
  );
  await screenshot("mobile-typed-layout");
  await ui.keyboard.press("Escape");
  await mobile.waitFor({ state: "hidden" });
  assert.deepEqual((await model()).document, mobileBefore.document);
  assert.deepEqual(errors, [], "Browser must not report uncaught errors.");
  assert.deepEqual(cspViolations, [], "Typed layouts must work under production CSP.");
  for (const file of ["failure.json", "failure.png", "failure-model.json"])
    await rm(path.join(artifacts, file), { force: true });
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ status: "passed", observations, errors, cspViolations }, null, 2),
  );
  process.stdout.write(
    `${JSON.stringify({ status: "passed", artifacts, observations }, null, 2)}\n`,
  );
} catch (error) {
  if (page)
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
  if (app)
    await writeFile(
      path.join(artifacts, "failure-model.json"),
      JSON.stringify(await app.service.getModel(modelId), null, 2),
    ).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), observations, errors, cspViolations }, null, 2),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
