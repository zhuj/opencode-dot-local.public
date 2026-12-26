/** Native Structree notation regression. Build first; set CHROMIUM_PATH to Chromium. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import type { Entity, ModelSnapshot, Operation, PresentationMode } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceObject } from "#diagram/dot-local/storage-contracts.js";
import { startServer } from "#diagram/server/api.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.STRUCTREE_NOTATION_ARTIFACTS ??
  path.join(repository, ".tmp/structree-notation-smoke");
await mkdir(artifacts, { recursive: true });
const native = await workflowFixture();
const modelId = "structree-notation-ui";
const recordedAt = "2026-11-28T12:00:00.000Z";

// Independent acceptance matrix: actual source IDs, approved visual family, and a distinct identity mark.
const types = [
  ["project", "Project", "project", "#E8EDF4", "group", "mark-folder", "Order platform"],
  [
    "project_goal",
    "Project goal",
    "intent",
    "#FFF0CB",
    "ellipse",
    "mark-target-outer",
    "Reliable decisions",
  ],
  ["prr", "PRR", "intent", "#FFF0CB", "document", "mark-requirement-page", "Agreed order scope"],
  ["feature", "Feature", "delivery", "#E4EEFC", "rounded", "mark-layers", "Review an order"],
  ["scenario", "Scenario", "delivery", "#E4EEFC", "rect", "mark-step-1", "Explain missing details"],
  [
    "scenario_acceptance_criteria",
    "Scenario acceptance criteria",
    "intent",
    "#FFF0CB",
    "rounded",
    "mark-criterion-1",
    "Explain each missing field",
  ],
  ["adr", "ADR", "decisions", "#F0E7F8", "document", "mark-adr", "Keep review decisions"],
  [
    "contract",
    "Contract",
    "decisions",
    "#F0E7F8",
    "rect",
    "mark-contract",
    "Review service contract",
  ],
  [
    "interface",
    "Interface",
    "structure",
    "#DEF1EF",
    "component",
    "mark-connector",
    "Review service interface",
  ],
  ["entity", "Entity", "structure", "#DEF1EF", "rect", "mark-attributes", "Order review record"],
  [
    "experiment",
    "Experiment",
    "experiments",
    "#FBE8DC",
    "hexagon",
    "mark-flask",
    "Investigate review delay",
  ],
  [
    "experiment_run",
    "Experiment run",
    "experiments",
    "#FBE8DC",
    "document",
    "mark-run-report",
    "Observed slow response",
  ],
  [
    "unit_test",
    "Unit test",
    "verification",
    "#E5F0DF",
    "hexagon",
    "mark-test-u",
    "Review record specification",
  ],
  [
    "scenario_test",
    "Scenario test",
    "verification",
    "#E5F0DF",
    "hexagon",
    "mark-test-s",
    "Review behavior specification",
  ],
  [
    "acceptance_test",
    "Acceptance test",
    "verification",
    "#E5F0DF",
    "hexagon",
    "mark-test-a",
    "Review acceptance specification",
  ],
] as const;
type Kind = (typeof types)[number][0];
const sourceId = (kind: Kind) => `notation-${kind.replaceAll("_", "-")}`;
const occurrenceId = (kind: Kind) => `sample-${kind}`;
const expectedStatuses: Partial<Record<Kind, string>> = {
  prr: "Accepted",
  adr: "Proposed",
  experiment_run: "Failed",
};
const sourceRecords: { type: Kind; id: string }[] = [];
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [],
  mutations: string[] = [];
const observations: Record<string, unknown> = {};
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};

async function sourceBytes() {
  return Object.fromEntries(
    await Promise.all(
      sourceRecords.map(async ({ type, id }) => {
        const source = await native.framework.get(type, id);
        assert(!source.partial, `${type}/${id} must remain a fully valid native record.`);
        return [
          `${type}/${id}`,
          await readFile(path.join(native.framework.config.root, source.path), "utf8"),
        ];
      }),
    ),
  );
}

async function caption(node: Locator, part: "title" | "type" | "status") {
  return node
    .locator(`[data-structree-caption="${part}"] tspan`)
    .allTextContents()
    .then((parts) => parts.join(" ").replace(/\s+/g, " ").trim());
}

async function shell(node: Locator) {
  return node.locator(".node-shell[data-structree-part]").evaluateAll((elements) =>
    elements.map((element) => ({
      part: element.getAttribute("data-structree-part"),
      tag: element.tagName,
      geometry: Object.fromEntries(
        ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "d", "points"].map((name) => [
          name,
          element.getAttribute(name),
        ]),
      ),
      fill: getComputedStyle(element).fill,
      stroke: getComputedStyle(element).stroke,
      strokeWidth: getComputedStyle(element).strokeWidth,
      strokeDasharray: getComputedStyle(element).strokeDasharray,
    })),
  );
}

try {
  const project = sourceId("project"),
    goal = sourceId("project_goal"),
    requirement = sourceId("prr");
  const feature = sourceId("feature"),
    scenario = sourceId("scenario"),
    criterion = sourceId("scenario_acceptance_criteria");
  const adr = sourceId("adr"),
    contract = sourceId("contract"),
    iface = sourceId("interface");
  const procedure = {
    setup: "Synthetic browser fixture; no production observations.",
    protocol: ["Record the synthetic response time."],
    acceptanceCriteria: [
      { id: "latency", text: "The synthetic response is within the stated limit." },
    ],
  };
  const fields: Record<Kind, Record<string, unknown>> = {
    project: { relations: { partOf: null } },
    project_goal: { relations: { project, partOf: null } },
    prr: {
      requirements: {
        scope: "Order review",
        status: "accepted",
        acceptedAt: recordedAt,
        source: { root: "project", path: "reviews/order-scope.md" },
      },
      relations: { project, partOf: null, dependsOn: [], commitment: { goals: [goal] } },
    },
    feature: { relations: { project, commitment: { goals: [goal], requirements: [requirement] } } },
    scenario: {
      relations: {
        project,
        partOf: null,
        dependsOn: [],
        commitment: { features: [feature], requirements: [requirement] },
      },
    },
    scenario_acceptance_criteria: {
      relations: { scenario, dependsOn: [], requirements: [requirement] },
    },
    adr: {
      decision: { status: "proposed" },
      relations: { partOf: null, dependsOn: [], commitment: { scenarios: [scenario] } },
    },
    contract: { relations: { partOf: null, dependsOn: [], commitsTo: [adr] } },
    interface: { relations: { partOf: null, dependsOn: [], usedBy: [contract], commitsTo: [adr] } },
    entity: {
      relations: {
        partOf: null,
        dependsOn: [],
        usedBy: [contract],
        usedIn: [iface],
        commitsTo: [adr],
      },
    },
    experiment: { relations: { project, goals: [goal] }, procedure },
    experiment_run: {
      relations: { experiment: sourceId("experiment") },
      procedure,
      runAt: recordedAt,
      report: "Synthetic fixture: the response exceeded the chosen limit.",
      verdict: "failed",
      criterionResults: [{ criterionId: "latency", status: "failed" }],
    },
    unit_test: {
      relations: { partOf: null, dependsOn: [], relatesTo: [], commitsTo: [sourceId("entity")] },
    },
    scenario_test: {
      relations: { partOf: null, dependsOn: [], relatesTo: [], commitsTo: [iface] },
    },
    acceptance_test: { relations: { partOf: null, dependsOn: [], commitsTo: [criterion] } },
  };
  for (const [kind, , , , , , title] of types) {
    const id = sourceId(kind);
    await native.framework.create(
      kind,
      {
        id,
        name: id,
        title,
        description: "Synthetic native notation regression fixture.",
        createdAt: new Date(recordedAt),
        updatedAt: new Date(recordedAt),
        retiredAt: null,
        tags: {},
        metadata: {},
        ...fields[kind],
      },
      `# ${title}\n\nSynthetic browser fixture for ${kind}.\n`,
    );
    sourceRecords.push({ type: kind, id });
  }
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
  const service = app.service,
    backend = service.repository;
  assert(backend instanceof DotLocalRepository);
  let snapshot: ModelSnapshot = await service.createModel({
    id: modelId,
    name: "Structree shapes and colors",
    profileId: "structree",
  });
  assert.deepEqual(snapshot.document.profile, { id: "structree", version: "2.0.0" });
  const profile = service.getModelProfile(snapshot.document);
  const nativeIds = new Map<Kind, string>();
  const typeIds = new Map<Kind, string>();
  for (const [kind] of types) {
    const source: SourceObject = await backend.getSource(modelId, kind, sourceId(kind));
    const entity: Entity | undefined = snapshot.document.entities[source.entityId];
    assert(entity, `The real ${kind} record must project into the model.`);
    const type = profile.nodeTypes.find((candidate) => candidate.id === entity.type);
    assert(type);
    assert.equal(type.sourceKind, "dot-local");
    assert.equal(type.systemId, "structree");
    assert.equal(type.localTypeId, kind);
    assert.equal(entity.properties.sourceType, kind);
    assert.equal(entity.properties.sourceId, sourceId(kind));
    nativeIds.set(kind, entity.id);
    typeIds.set(kind, type.id);
  }
  const criteriaEntity = nativeIds.get("scenario_acceptance_criteria");
  assert(criteriaEntity);
  const operations: Operation[] = [
    { kind: "setViewType", viewId: "main", viewTypeId: "general" },
    ...types.map(([kind], index): Operation => {
      const entityId = nativeIds.get(kind);
      assert(entityId);
      return {
        kind: "addNodeOccurrence",
        viewId: "main",
        includeRelations: false,
        occurrence: {
          id: occurrenceId(kind),
          entityId,
          x: 40 + (index % 3) * 264,
          y: 40 + Math.floor(index / 3) * 124,
          width: 224,
          height: 96,
        },
      };
    }),
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      includeRelations: false,
      occurrence: {
        id: "compact-criteria",
        entityId: criteriaEntity,
        x: 40,
        y: 684,
        width: 156,
        height: 56,
      },
    },
  ];
  snapshot = await service.apply(modelId, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations,
  });
  const baseline = structuredClone(snapshot),
    filesBefore = await sourceBytes();
  observations.identities = Object.fromEntries(
    types.map(([kind]) => [kind, { entityId: nativeIds.get(kind), typeId: typeIds.get(kind) }]),
  );
  check(
    "All 15 samples come from real native source records and canonical Structree type identities",
  );

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  ui.on("pageerror", (error) => errors.push(`[${phase}] ${error.message}`));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(`[${phase}] ${message.text()}`);
  });
  ui.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(request.method()) &&
      pathname.startsWith("/api/") &&
      !pathname.endsWith("/activity")
    )
      mutations.push(`${request.method()} ${pathname}`);
  });
  await ui.route("**/api/agent/config", (route) => route.fulfill({ json: { enabled: false } }));
  await observeContentSecurityPolicy(ui, cspViolations);
  const node = (id: string) =>
    ui.locator(`#canvas-host .workspace-node[data-occurrence-id=${JSON.stringify(id)}]`);
  const sample = (kind: Kind) => node(occurrenceId(kind));
  const menu = ui.locator("#view-menu"),
    legend = ui.locator("#structree-legend");
  const openMenu = async () => {
    if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open)))
      await menu.locator(":scope > summary").click();
  };
  const closeMenu = async () => {
    if (await menu.evaluate((element) => (element as HTMLDetailsElement).open))
      await menu.locator(":scope > summary").click();
  };
  const mode = async (value: PresentationMode) => {
    await openMenu();
    if (!(await ui.locator("#presentation-mode").isVisible()))
      await ui.locator("#view-display-settings > summary").click();
    await ui.locator("#presentation-mode").selectOption(value);
    await ui.waitForFunction(
      (mode) =>
        [...document.querySelectorAll("#canvas-host .workspace-node")].every(
          (node) => node.getAttribute("data-presentation-mode") === mode,
        ),
      value,
    );
    await closeMenu();
  };
  const assertUnchanged = async () => {
    const current = await service.getModel(modelId);
    assert.equal(
      current.checksum,
      baseline.checksum,
      "Presentation, selection and legend controls must not save the model.",
    );
    assert.deepEqual(
      current.document.views.main?.nodes,
      baseline.document.views.main?.nodes,
      "Existing positions and sizes must be preserved.",
    );
    assert.deepEqual(current.document.entities, baseline.document.entities);
    assert.deepEqual(current.document.relationships, baseline.document.relationships);
    assert.deepEqual(
      await sourceBytes(),
      filesBefore,
      "Native source files must remain byte-for-byte unchanged.",
    );
    assert.deepEqual(mutations, [], "Notation controls must not submit model/source mutations.");
  };
  await ui.goto(`${app.url}/?model=${encodeURIComponent(modelId)}&view=main`);
  await sample("project").waitFor();
  await ui.waitForFunction(
    () => !document.querySelector<HTMLSelectElement>("#presentation-mode")?.disabled,
  );
  assert.equal(await ui.locator("#presentation-mode").inputValue(), "subsystem");
  await ui.locator("#zoom-fit").click();

  phase = "native canvas notation and real statuses";
  const initialShells = new Map<Kind, Awaited<ReturnType<typeof shell>>>();
  for (const [kind, label, family, fill, shape, glyph] of types) {
    const item = sample(kind);
    assert.equal(await item.getAttribute("data-structree-type"), kind);
    assert.equal(await item.getAttribute("data-structree-family"), family);
    assert.equal(await item.getAttribute("data-shape"), shape);
    assert.equal(
      (await caption(item, "type")).replace(/\s/g, ""),
      label.replace(/\s/g, ""),
      `${kind} retains its complete type label.`,
    );
    assert.equal(await item.locator(`[data-structree-part=${JSON.stringify(glyph)}]`).count(), 1);
    assert.equal(
      (await item.locator(".node-shell").first().getAttribute("fill"))?.toUpperCase(),
      fill,
    );
    const status = expectedStatuses[kind];
    assert.equal(
      await caption(item, "status"),
      status ?? "",
      `${kind} must show only its actual authored status.`,
    );
    assert.equal(await item.locator('[data-structree-part="status-chip"]').count(), status ? 1 : 0);
    if (status) {
      assert.equal(
        await item.locator('[data-structree-part="status-chip"]').getAttribute("fill"),
        "#FFFFFF",
        "Status uses a neutral labeled badge, separate from family color.",
      );
      assert.match((await item.getAttribute("aria-label")) ?? "", new RegExp(`Status: ${status}`));
    }
    initialShells.set(kind, await shell(item));
  }
  assert.equal(await ui.locator('#canvas-host [data-structree-part="status-chip"]').count(), 3);
  assert.equal(
    (await caption(node("compact-criteria"), "type")).replace(/\s/g, ""),
    "Scenarioacceptancecriteria",
  );
  assert.equal(
    initialShells.get("project")?.[0]?.strokeDasharray,
    "none",
    "Project folders have a solid border, not the generic dashed group outline.",
  );
  observations.statuses = expectedStatuses;
  check(
    "Canvas renders 15 distinct native types across seven families, complete compact labels, and exactly three authored neutral status badges",
  );

  phase = "palette glyphs";
  await ui.locator(".palette-filter-toggle").click();
  await ui.getByLabel("Palette system", { exact: true }).selectOption("structree");
  for (const [kind, , family, fill, , glyph] of types) {
    const swatch = ui.locator(
      `#palette .palette-tool[data-kind="node"][data-type-id=${JSON.stringify(typeIds.get(kind))}] .structree-palette-glyph`,
    );
    assert.equal(await swatch.count(), 1);
    assert.equal(await swatch.getAttribute("data-structree-type"), kind);
    assert.equal(await swatch.getAttribute("data-structree-family"), family);
    assert.equal(
      (await swatch.locator("[data-preview-shell]").first().getAttribute("fill"))?.toUpperCase(),
      fill,
    );
    assert.equal(await swatch.locator(`[data-structree-part=${JSON.stringify(glyph)}]`).count(), 1);
    assert.equal(await swatch.locator('[data-structree-part="status-chip"]').count(), 0);
  }
  check(
    "Every native palette tool has its family-colored silhouette and identity glyph without fabricated status marks",
  );

  phase = "selection preserves type fill";
  for (const kind of ["feature", "project"] as const) {
    await sample(kind).click({ position: { x: 35, y: 35 } });
    await sample(kind).locator(".structree-selection-ring").first().waitFor();
    assert.equal(await sample(kind).locator(".structree-selection-ring").count(), 2);
    assert.deepEqual(
      await shell(sample(kind)),
      initialShells.get(kind),
      "Selection must leave actual computed family fill, stroke and silhouette unchanged.",
    );
  }
  await assertUnchanged();
  await ui.locator("#zoom-fit").click();
  await ui.screenshot({
    path: path.join(artifacts, "native-notation-desktop.png"),
    fullPage: true,
  });
  check(
    "Selection adds an outer ring without changing the native fill, border, bounds or source records",
  );

  phase = "presentation parity";
  for (const value of ["structree", "structree-with-slots", "subsystem"] as const) {
    await mode(value);
    for (const [kind, label] of types) {
      const item = sample(kind);
      assert.equal(await item.getAttribute("data-structree-type"), kind);
      assert.deepEqual(
        await shell(item),
        initialShells.get(kind),
        `${kind} keeps its silhouette and colors in ${value}.`,
      );
      assert.equal((await caption(item, "type")).replace(/\s/g, ""), label.replace(/\s/g, ""));
      assert.equal(await caption(item, "status"), expectedStatuses[kind] ?? "");
    }
    await assertUnchanged();
  }
  check(
    "Subsystem, Structree and Structree-with-slots presentations preserve native notation, authored statuses and all saved geometry",
  );

  phase = "optional legend and narrow layout";
  await openMenu();
  await legend.waitFor();
  assert.equal(
    await legend.evaluate((element) => (element as HTMLDetailsElement).open),
    false,
    "The notation legend starts collapsed.",
  );
  const summary = legend.locator(":scope > summary");
  await summary.focus();
  await summary.press("Enter");
  assert(await legend.evaluate((element) => (element as HTMLDetailsElement).open));
  assert.equal(
    await legend
      .locator("[data-structree-family]")
      .filter({ has: ui.locator("strong") })
      .count(),
    7,
  );
  const legendCopy = await legend.textContent();
  for (const [, label] of types) assert(legendCopy?.includes(label));
  assert(legendCopy?.includes("selection uses an outer ring"));
  await ui.setViewportSize({ width: 390, height: 844 });
  await summary.scrollIntoViewIfNeeded();
  assert(await summary.isVisible());
  assert(
    await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "The legend must not create horizontal page overflow.",
  );
  assert(
    await legend
      .locator(".structree-legend-list")
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    "Family names and type labels must wrap inside the narrow legend.",
  );
  const lastFamily = legend.locator("li[data-structree-family]").last();
  await lastFamily.scrollIntoViewIfNeeded();
  assert(
    await lastFamily.evaluate((element) => {
      const popup = element.closest(".view-menu-content");
      if (!popup) return false;
      const row = element.getBoundingClientRect(),
        bounds = popup.getBoundingClientRect();
      return row.top >= bounds.top - 1 && row.bottom <= Math.min(bounds.bottom, innerHeight) + 1;
    }),
    "The last legend family must remain reachable within the scrolling narrow popup.",
  );
  await legend.scrollIntoViewIfNeeded();
  observations.legend = { familyCount: 7, narrowViewport: 390, lastFamilyReachable: true };
  await ui.screenshot({
    path: path.join(artifacts, "native-notation-legend-narrow.png"),
    fullPage: true,
  });
  await summary.press("Enter");
  assert.equal(await legend.evaluate((element) => (element as HTMLDetailsElement).open), false);
  await assertUnchanged();
  check(
    "The optional seven-family legend starts collapsed, supports keyboard disclosure, and fits a narrow viewport without writes",
  );

  assert.deepEqual(errors, [], "The real browser must not report uncaught or console errors.");
  assert.deepEqual(
    cspViolations,
    [],
    "Notation and palette glyphs must work under the production CSP.",
  );
  for (const file of ["failure.png", "failure.json", "failure-body.txt"])
    await rm(path.join(artifacts, file), { force: true });
  const result = {
    status: "passed",
    checks,
    observations,
    artifacts,
    errors,
    cspViolations,
    mutations,
  };
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} catch (error) {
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
    JSON.stringify(
      { phase, error: String(error), checks, observations, errors, cspViolations, mutations },
      null,
      2,
    ),
  );
  throw new Error(`${phase}: ${String(error)}`, { cause: error });
} finally {
  await browser?.close();
  await app?.close();
  await native.close();
}
