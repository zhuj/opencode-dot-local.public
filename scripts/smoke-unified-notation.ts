/** Real-browser notation regression. Build first; set CHROMIUM_PATH to Chromium. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import { ARCHIMATE_TYPES } from "#diagram/archimate-glyphs.js";
import type { NodeType, Operation, Properties } from "#diagram/contracts.js";
import { nodeInk } from "#diagram/node-style.js";
import { projectView } from "#diagram/projections.js";
import { SAFE_TYPES, safeAuthoredLabels } from "#diagram/safe-notation.js";
import { startServer } from "#diagram/server/api.js";
import { renderViewSvg } from "#diagram/svg-preview.js";
import type { TaskKind } from "../src/subsystems/progress/queue/contracts.ts";
import { createTask } from "../src/subsystems/progress/queue/mutations.ts";
import { completeWorkItem } from "../src/subsystems/progress/source.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";
import { planningBrowserSources } from "./planning-browser-fixture.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts =
  process.env.UNIFIED_NOTATION_ARTIFACTS ?? path.join(repository, ".tmp/unified-notation-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "unified-notation-browser-"));
let fixture: Awaited<ReturnType<typeof planningBrowserSources>> | undefined;
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let overrideApp: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "native task fixture";
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [],
  mutations: string[] = [],
  acceptanceIssues: string[] = [];
const observations: Record<string, unknown> = {};
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
const taskKinds: TaskKind[] = [
  "task",
  "epic",
  "feature",
  "story",
  "bug",
  "issue",
  "improvement",
  "chore",
  "spike",
];
const sourceBytes = new Map<string, string>();
const taskSourceIds = new Map<TaskKind, string>();
const expected = new Map<
  string,
  {
    width: number;
    height: number;
    type: NodeType;
    typeLabel: string;
    label: string;
    status?: string | undefined;
  }
>();

const caption = async (node: Locator, part: "title" | "type" | "status") =>
  node
    .locator(`[data-node-caption="${part}"] tspan`)
    .allTextContents()
    .then((parts) => parts.join(" ").replace(/\s+/g, " ").trim());
const paint = async (node: Locator) =>
  node.locator(".node-shell").evaluateAll((elements) =>
    elements.map((element) => ({
      fill: getComputedStyle(element).fill,
      stroke: getComputedStyle(element).stroke,
      strokeWidth: getComputedStyle(element).strokeWidth,
      dash: getComputedStyle(element).strokeDasharray,
    })),
  );
const normalized = (text: string) => text.replace(/\s+/g, "");
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(", ")})`;
function required<T>(value: T | null | undefined, message: string): T {
  assert(value !== null && value !== undefined, message);
  return value;
}

async function nativeMaskIntegrity(ui: Page) {
  const report = await ui.evaluate(() => {
    const ids = [...document.querySelectorAll<SVGElement>('[id^="archimate-"]')].map(
      (element) => element.id,
    );
    const refs = [...document.querySelectorAll<SVGElement>("[mask]")].flatMap((element) => {
      const reference = /^url\(#([^()]+)\)$/.exec(element.getAttribute("mask") ?? "")?.[1];
      return reference ? [reference] : [];
    });
    return {
      count: ids.length,
      duplicateIds: ids.filter((id, index) => ids.indexOf(id) !== index),
      missingReferences: refs.filter((id) => !document.getElementById(id)),
    };
  });
  assert.deepEqual(
    report.duplicateIds,
    [],
    "Native SVG mask IDs must be unique across canvas, palette, and popup.",
  );
  assert.deepEqual(
    report.missingReferences,
    [],
    "Every native glyph mask must refer to a live definition.",
  );
  return report.count;
}

async function geometry(ui: Page, ids: string[]) {
  const measurements = await ui.evaluate(
    ({ ids, expected }) => {
      const records = new Map(expected);
      const box = (element: SVGGraphicsElement) => {
        const b = element.getBBox();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
      };
      const overlap = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
        Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + 0.25 &&
        Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + 0.25;
      return ids.map((id) => {
        const node = document.querySelector<SVGGElement>(
          `#canvas-host [data-occurrence-id="${id}"]`,
        );
        const record = records.get(id);
        if (!node || !record) throw new Error(`Missing browser geometry fixture ${id}`);
        const texts = [...node.querySelectorAll<SVGTextElement>("[data-node-caption]")].map(
          (element) => ({
            part: element.getAttribute("data-node-caption") ?? "",
            box: box(element),
            fontSize: parseFloat(getComputedStyle(element).fontSize),
            fill: getComputedStyle(element).fill,
            text: element.textContent ?? "",
          }),
        );
        const title = texts.find((text) => text.part === "title"),
          type = texts.find((text) => text.part === "type");
        const status = texts.find((text) => text.part === "status");
        const clipped = texts
          .filter(
            (text) =>
              text.box.x < -0.75 ||
              text.box.y < -0.75 ||
              text.box.x + text.box.width > record.width + 0.75 ||
              text.box.y + text.box.height > record.height + 0.75,
          )
          .map((text) => text.part);
        return {
          id,
          width: record.width,
          height: record.height,
          shape: node.getAttribute("data-shape"),
          texts,
          clipped,
          titleTypeOverlap: !!title && !!type && overlap(title.box, type.box),
          typeStatusOverlap: !!type && !!status && overlap(type.box, status.box),
        };
      });
    },
    {
      ids,
      expected: [...expected.entries()].map(
        ([id, data]) => [id, { width: data.width, height: data.height }] as const,
      ),
    },
  );
  const failed = measurements.filter(
    (item) => item.clipped.length || item.titleTypeOverlap || item.typeStatusOverlap,
  );
  observations[phase] = measurements;
  assert.deepEqual(
    failed,
    [],
    `Text ink must remain inside node bounds and titles, type captions, and status must not overlap (${phase}).`,
  );
  return measurements;
}

try {
  fixture = await planningBrowserSources(directory, 0);
  for (const kind of taskKinds) {
    const result = await createTask(fixture.framework, {
      requestId: `notation-${kind}`,
      queueId: "planning-queue",
      name: `notation-${kind}`,
      title:
        kind === "bug"
          ? "Repair delayed order updates"
          : kind === "spike"
            ? "Explore delivery assumptions"
            : `Review ${kind} work`,
      description: "Synthetic native task for browser notation review.",
      kind,
      stages: [{ id: "review", text: "Review the change" }],
      dod: [{ id: "evidence", text: "Record acceptance evidence" }],
    });
    assert(!("deleted" in result.result));
    const source = completeWorkItem(result.result);
    taskSourceIds.set(kind, source.object.id);
    const filename = path.join(fixture.framework.config.root, source.path);
    sourceBytes.set(filename, await readFile(filename, "utf8"));
  }
  app = await startServer({
    ...fixture.host,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service,
    modelId = fixture.modelId;
  let snapshot = await service.getModel(modelId);
  const profile = service.getModelProfile(snapshot.document);
  const type = (system: string, local: string) => {
    const result = profile.nodeTypes.find(
      (candidate) => candidate.systemId === system && candidate.localTypeId === local,
    );
    assert(result, `${system}:${local} is present in the actual composed profile.`);
    return result;
  };
  const operations: Operation[] = snapshot.document.views.main
    ? [
        { kind: "setViewType", viewId: "main", viewTypeId: "general" },
        { kind: "renameView", viewId: "main", name: "One visual language · native notation" },
      ]
    : [
        {
          kind: "createView",
          viewId: "main",
          name: "One visual language · native notation",
          viewTypeId: "general",
        },
      ];
  const safeTypes = profile.nodeTypes.filter(
    (candidate) =>
      candidate.systemId === "safe" && Object.hasOwn(SAFE_TYPES, candidate.localTypeId ?? ""),
  );
  const archimateTypes = profile.nodeTypes.filter(
    (candidate) =>
      candidate.systemId === "archimate4" &&
      Object.hasOwn(ARCHIMATE_TYPES, candidate.localTypeId ?? ""),
  );
  assert.equal(safeTypes.length, 129);
  assert.equal(archimateTypes.length, 44);
  const entities = new Map<string, string>();
  const properties = new Map<string, Properties>();
  function addEntity(nodeType: NodeType, label = `Review ${nodeType.label.toLowerCase()}`) {
    const existing = entities.get(nodeType.id);
    if (existing) return existing;
    const id = `sample-${nodeType.systemId}-${nodeType.localTypeId}`;
    const values: Properties = Object.fromEntries(
      Object.entries(nodeType.properties ?? {}).flatMap(([key, spec]) =>
        spec.default !== undefined
          ? [[key, spec.default]]
          : spec.required
            ? [
                [
                  key,
                  spec.type === "enum"
                    ? required(spec.options?.[0], `Required enum ${key} has an option`)
                    : spec.type === "number"
                      ? 1
                      : spec.type === "boolean"
                        ? false
                        : "Fixture",
                ],
              ]
            : [],
      ),
    );
    if (nodeType.systemId === "safe" && ["art", "agileTeam"].includes(nodeType.localTypeId ?? ""))
      values.operatingModel = "AI-Native";
    if (nodeType.systemId === "safe" && nodeType.localTypeId === "safeRole")
      values.kind = "Enterprise Executives";
    operations.push({
      kind: "createEntity",
      entity: { id, type: nodeType.id, label, properties: values },
    });
    entities.set(nodeType.id, id);
    properties.set(id, values);
    return id;
  }
  function place(
    viewId: string,
    nodeType: NodeType,
    index: number,
    opts: { entityId?: string; label?: string; width?: number; height?: number; id?: string } = {},
  ) {
    const entityId = opts.entityId ?? addEntity(nodeType, opts.label),
      width = opts.width ?? 244,
      height = opts.height ?? 96;
    const id = opts.id ?? `${viewId}-${index}`;
    const entity = snapshot.document.entities[entityId];
    const label = entity?.label ?? opts.label ?? `Review ${nodeType.label.toLowerCase()}`;
    const authoredProperties = properties.get(entityId) ?? entity?.properties ?? {};
    const authored = safeAuthoredLabels(nodeType, authoredProperties);
    const typeLabel = authored.length
      ? `${nodeType.label} · ${authored.join(" · ")}`
      : nodeType.label;
    const rawStatus =
      typeof authoredProperties.status === "string"
        ? authoredProperties.status.trim().replace(/[_-]+/g, " ")
        : undefined;
    const status = rawStatus ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1) : undefined;
    expected.set(id, { width, height, type: nodeType, typeLabel, label, status });
    operations.push({
      kind: "addNodeOccurrence",
      viewId,
      includeRelations: false,
      occurrence: {
        id,
        entityId,
        x: 30 + (index % 4) * 282,
        y: 30 + Math.floor(index / 4) * 120,
        width,
        height,
      },
    });
    return id;
  }
  const batches: { id: string; nodes: string[] }[] = [];
  for (const [name, types] of [
    ["safe", safeTypes],
    ["archimate", archimateTypes],
  ] as const) {
    for (let start = 0; start < types.length; start += 20) {
      const id = `${name}-${Math.floor(start / 20) + 1}`;
      operations.push({
        kind: "createView",
        viewId: id,
        name: `${name === "safe" ? "SAFe" : "ArchiMate 4"} catalog · ${Math.floor(start / 20) + 1}`,
      });
      const nodes = types.slice(start, start + 20).map((item, index) => place(id, item, index));
      batches.push({ id, nodes });
    }
  }
  const galleryTypes = [
    ["safe", "art"],
    ["safe", "portfolioVision"],
    ["safe", "feature"],
    ["safe", "aiAgent"],
    ["safe", "agileTeam"],
    ["safe", "roadmap"],
    ["safe", "curatedData"],
    ["safe", "aiEvaluation"],
    ["archimate4", "businessActor"],
    ["archimate4", "role"],
    ["archimate4", "applicationComponent"],
    ["archimate4", "device"],
    ["archimate4", "process"],
    ["archimate4", "goal"],
    ["archimate4", "artifact"],
    ["archimate4", "deliverable"],
    ["wbs", "project"],
    ["wbs", "work-package"],
    ["planning", "milestone"],
    ["planning", "syncpoint"],
  ] as const;
  const galleryNodes = galleryTypes.map(([system, local], index) =>
    place("main", type(system, local), index),
  );
  const placeTask = (view: string, kind: TaskKind, index: number) => {
    const sourceId = required(taskSourceIds.get(kind), `Native ${kind} fixture exists`);
    const entity = Object.values(snapshot.document.entities).find(
      (candidate) =>
        candidate.properties.sourceType === "work_item" &&
        candidate.properties.sourceId === sourceId,
    );
    assert(entity, `The real native ${kind} task is projected.`);
    const taskType = required(
      profile.nodeTypes.find((candidate) => candidate.id === entity.type),
      `Native task type ${entity.type} exists`,
    );
    const id = place(view, taskType, index, { entityId: entity.id });
    required(expected.get(id), `Occurrence ${id} is registered`).typeLabel =
      kind === "task" ? "Task" : `Task · ${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
    return id;
  };
  for (const [index, kind] of (["task", "bug", "issue", "spike"] as const).entries())
    galleryNodes.push(placeTask("main", kind, galleryTypes.length + index));
  operations.push({
    kind: "createView",
    viewId: "general-types",
    name: "General, WBS and planning",
  });
  const generalTypes = profile.nodeTypes.filter(
    (candidate) =>
      (candidate.systemId === "wbs" || candidate.systemId === "planning") && !candidate.sourceKind,
  );
  generalTypes.push(
    type("universal", "concept"),
    type("mindmap", "topic"),
    type("estimation", "task"),
  );
  const generalNodes = generalTypes.map((item, index) => place("general-types", item, index));
  // The dependencies system is retired. Exercise the projected task in the general view.
  assert(!profile.nodeTypes.some((candidate) => candidate.systemId === "dependencies"));
  generalNodes.push(placeTask("general-types", "task", generalNodes.length));
  batches.push({ id: "general-types", nodes: generalNodes });
  operations.push({
    kind: "createView",
    viewId: "narrow-types",
    name: "Long labels and narrow bounds",
  });
  const narrowNodes: string[] = [];
  for (const [index, [system, local]] of (
    [
      ["safe", "safeRole"],
      ["safe", "continuousDeliveryPipeline"],
      ["safe", "agileTeam"],
      ["archimate4", "applicationComponent"],
      ["archimate4", "requirement"],
      ["planning", "syncpoint"],
    ] as const
  ).entries()) {
    narrowNodes.push(place("narrow-types", type(system, local), index, { width: 200, height: 62 }));
  }
  narrowNodes.push(place("narrow-types", type("safe", "feature"), 6, { width: 112, height: 48 }));
  narrowNodes.push(
    place("narrow-types", type("archimate4", "applicationComponent"), 7, {
      width: 136,
      height: 56,
    }),
  );
  batches.push({ id: "narrow-types", nodes: narrowNodes });
  for (let offset = 0; offset < operations.length; offset += 200) {
    snapshot = await service.apply(modelId, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: operations.slice(offset, offset + 200),
    });
  }
  const baseline = structuredClone(snapshot);
  check(
    "Seeded every canonical SAFe and ArchiMate type, native tasks, WBS, planning, general nodes, and narrow-label cases",
  );

  // Separate synthetic profile versions exercise explicit style overrides through the real server.
  overrideApp = await startServer({
    dataDirectory: path.join(directory, "override-models"),
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const overrideService = overrideApp.service;
  const overrideModels: { id: string; nodes: string[]; colors: Map<string, string> }[] = [];
  for (const [system, version, locals] of [
    ["safe", "1.0.1-smoke", ["feature", "roadmap", "story"]],
    ["archimate4", "4.0.1-smoke", ["applicationComponent", "artifact", "device"]],
  ] as const) {
    const custom = service.registry.get(system);
    custom.version = version;
    for (const [index, local] of locals.entries()) {
      const node = required(
        custom.nodeTypes.find((candidate) => candidate.id === local),
        `Override type ${local} exists`,
      );
      node.fill = required(["#172B4D", "#0000", "#FFF2EA"][index], "Override fill exists");
      node.color = index === 2 ? "#A64B27" : "#52657C";
      if (index === 2) node.icon = "custom-symbol";
    }
    overrideService.registry.register(custom);
    if (system === "archimate4") {
      // This isolated registry needs matching exact pins for the authored ArchiMate variant.
      for (const id of ["use-case", "sequence"]) {
        const dependent = service.registry.get(id);
        overrideService.registry.register({
          ...dependent,
          version,
          dependencies: dependent.dependencies?.map((pin) =>
            pin.id === system || pin.id === "use-case" ? { ...pin, version } : pin,
          ),
        });
      }
    }
    const id = `notation-overrides-${system}`;
    let override = await overrideService.createModel({
      id,
      name: `${system} authored style overrides`,
      profileId: system,
      profileVersion: version,
      sourceScope: "isolated",
    });
    const changed = overrideService.getModelProfile(override.document),
      ops: Operation[] = [];
    const nodes: string[] = [],
      colors = new Map<string, string>();
    for (const [index, local] of locals.entries()) {
      const nodeType = required(
        changed.nodeTypes.find(
          (candidate) => candidate.systemId === system && candidate.localTypeId === local,
        ),
        `Composed override type ${local} exists`,
      );
      const key = `${system}-override-${index}`;
      ops.push({
        kind: "createEntity",
        entity: {
          id: key,
          type: nodeType.id,
          label: required(
            ["Explicit dark fill", "Explicit transparent fill", "Explicit custom icon"][index],
            "Override label exists",
          ),
          properties: {},
        },
      });
      ops.push({
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: key, entityId: key, x: 30 + index * 290, y: 30, width: 252, height: 96 },
      });
      expected.set(key, {
        width: 252,
        height: 96,
        type: nodeType,
        typeLabel: nodeType.label,
        label: local,
      });
      nodes.push(key);
      colors.set(key, required(nodeType.fill, "Override fill is defined"));
    }
    override = await overrideService.apply(id, {
      expectedRevision: override.document.revision,
      expectedChecksum: override.checksum,
      operations: ops,
    });
    overrideModels.push({ id, nodes, colors });
  }

  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
  });
  page = await browser.newPage({ viewport: { width: 1760, height: 1120 } });
  const ui = page,
    serverUrl = app.url;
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
  const open = async (
    viewId: string,
    ids: string[],
    requestedModel = modelId,
    baseUrl = serverUrl,
  ) => {
    await ui.goto(
      `${baseUrl}/?model=${encodeURIComponent(requestedModel)}&view=${encodeURIComponent(viewId)}`,
    );
    await node(required(ids[0], "A reviewed view contains nodes")).waitFor();
    await ui.waitForFunction(
      (count) => document.querySelectorAll("#canvas-host .workspace-node").length === count,
      ids.length,
    );
    await ui.locator("#zoom-fit").click();
    await ui.evaluate(() => document.fonts.ready);
  };
  phase = "representative native canvas";
  await open("main", galleryNodes);
  await geometry(ui, galleryNodes);
  for (const id of galleryNodes) {
    const record = required(expected.get(id), `Occurrence ${id} is registered`);
    assert.equal(
      normalized(await caption(node(id), "type")),
      normalized(record.typeLabel),
      `${id} keeps its full type and authored qualifier.`,
    );
    const displayedStatus = await caption(node(id), "status");
    if (record.status && displayedStatus && displayedStatus !== record.status)
      acceptanceIssues.push(
        `${id}: status ${record.status} is needlessly shortened to ${displayedStatus}.`,
      );
  }
  await ui.screenshot({
    path: path.join(artifacts, "unified-notation-desktop.png"),
    fullPage: true,
  });
  await ui
    .locator("#canvas-host")
    .screenshot({ path: path.join(artifacts, "unified-notation-gallery.png") });
  check(
    "Representative SAFe, ArchiMate, WBS, planning, and native task nodes retain readable titles and full type captions",
  );

  phase = "selection and hover preserve identity";
  for (const id of [0, 2, 10, 13, 17].map((index) =>
    required(galleryNodes[index], "A selection sample exists"),
  )) {
    const before = await paint(node(id));
    await node(id).hover();
    assert.deepEqual(await paint(node(id)), before, "Hover must preserve family fill and outline.");
    await node(id).click({ position: { x: 30, y: 30 } });
    await node(id).locator(".node-selection-ring").first().waitFor();
    assert.deepEqual(
      await paint(node(id)),
      before,
      "Selection must preserve family fill and outline.",
    );
  }
  check("Selection and hover retain actual computed fill and outline on several notation families");

  phase = "find and connection feedback preserve identity";
  const highlighted = required(galleryNodes[2], "The Find sample exists"),
    highlightPaint = await paint(node(highlighted));
  if (!(await ui.locator("#find-query").isVisible())) await ui.keyboard.press("Control+f");
  await ui.locator("#find-query").fill("Review feature");
  await ui.waitForFunction(() => document.getElementById("find-count")?.textContent === "1 match");
  await ui.locator("#find-query").press("Enter");
  await ui.waitForFunction(
    (id) =>
      document
        .querySelector(`#canvas-host [data-occurrence-id="${id}"]`)
        ?.classList.contains("find-highlight"),
    highlighted,
  );
  const findPaint = await paint(node(highlighted));
  observations.findPaint = { before: highlightPaint, after: findPaint };
  if (JSON.stringify(findPaint) !== JSON.stringify(highlightPaint))
    acceptanceIssues.push("Find highlight replaces the native family outline.");
  await ui.locator("#find-clear").click();
  await ui.keyboard.press("Escape");
  await ui.locator("#zoom-fit").click();
  await ui.locator(".auto-edge-tool").click();
  await node(highlighted).click({ position: { x: 30, y: 30 } });
  const connectionPaint = await paint(node(highlighted));
  observations.connectionPaint = {
    before: highlightPaint,
    after: connectionPaint,
    feedback: await node(highlighted).getAttribute("data-connection-feedback"),
  };
  if (JSON.stringify(connectionPaint) !== JSON.stringify(highlightPaint))
    acceptanceIssues.push("Connection feedback replaces the native family outline.");
  await ui.keyboard.press("Escape");
  if (!acceptanceIssues.some((issue) => /outline/.test(issue)))
    check("Find and connection feedback preserve native family outlines");

  phase = "all native catalogs and general types";
  for (const batch of batches) {
    phase = `canvas ${batch.id}`;
    await open(batch.id, batch.nodes);
    await geometry(ui, batch.nodes);
    for (const id of batch.nodes) {
      const record = required(expected.get(id), `Occurrence ${id} is registered`);
      if (record.type.shape !== "junction") {
        assert.equal(
          normalized(await caption(node(id), "type")),
          normalized(record.typeLabel),
          `${id} retains its complete type label.`,
        );
      }
      if (record.type.systemId === "safe")
        assert.equal(await node(id).getAttribute("data-node-notation"), "safe");
      if (record.type.systemId === "archimate4")
        assert.equal(await node(id).getAttribute("data-node-notation"), "archimate");
    }
    await nativeMaskIntegrity(ui);
    if (["safe-1", "archimate-1", "general-types", "narrow-types"].includes(batch.id)) {
      await ui
        .locator("#canvas-host")
        .screenshot({ path: path.join(artifacts, `${batch.id}.png`) });
    }
  }
  check(
    "All 129 SAFe and 44 ArchiMate types render; narrow nodes and general types have no title/type/status overlap or missing mask references",
  );

  phase = "palette and information preview parity";
  await open("main", galleryNodes);
  await ui.locator(".palette-filter-toggle").click();
  for (const [system, count] of [
    ["safe", 129],
    ["archimate4", 44],
  ] as const) {
    await ui.getByLabel("Palette system", { exact: true }).selectOption(system);
    const icons = ui.locator(
      `#palette .palette-tool[data-kind="node"][data-system-id="${system}"] .node-palette-glyph`,
    );
    assert.equal(await icons.count(), count);
    assert.equal(
      await icons.locator('[data-node-caption], [data-node-part="status-chip"]').count(),
      0,
      "Tiny palette symbols must not invent status or squeeze text inside a swatch.",
    );
    await nativeMaskIntegrity(ui);
  }
  for (const [system, local] of [
    ["safe", "continuousDeliveryPipeline"],
    ["safe", "portfolioVision"],
    ["archimate4", "applicationComponent"],
    ["archimate4", "artifact"],
    ["archimate4", "requirement"],
    ["planning", "syncpoint"],
  ] as const) {
    const nodeType = type(system, local);
    await ui.getByLabel("Palette system", { exact: true }).selectOption(system);
    await ui.getByLabel("Search palette", { exact: true }).fill(nodeType.label);
    const row = ui.locator(`#palette .palette-item[data-type-id=${JSON.stringify(nodeType.id)}]`);
    await row.locator(".information-button").click();
    const popup = ui.locator('.information-panel[data-pinned="true"]');
    await popup.locator(".diagram-node-preview").waitFor();
    assert.equal(
      normalized(
        await popup
          .locator('[data-node-caption="type"] tspan')
          .allTextContents()
          .then((parts) => parts.join(" ")),
      ),
      normalized(nodeType.label),
    );
    await nativeMaskIntegrity(ui);
    const overlap = await popup.locator(".diagram-node-preview").evaluate((svg) => {
      const title = svg.querySelector<SVGGraphicsElement>('[data-node-caption="title"]')?.getBBox();
      const type = svg.querySelector<SVGGraphicsElement>('[data-node-caption="type"]')?.getBBox();
      return (
        !!title &&
        !!type &&
        Math.min(title.y + title.height, type.y + type.height) > Math.max(title.y, type.y) + 0.25
      );
    });
    assert.equal(overlap, false, `${system}:${local} popup title and type caption do not overlap.`);
    await popup.screenshot({ path: path.join(artifacts, `popup-${system}-${local}.png`) });
    await popup.getByRole("button", { name: "Close information", exact: true }).click();
  }
  check(
    "Every native palette type has a compact glyph; representative real popup previews preserve complete labels and unique native mask IDs",
  );

  phase = "authored dark, transparent and icon overrides";
  for (const custom of overrideModels) {
    await open("main", custom.nodes, custom.id, overrideApp.url);
    await geometry(ui, custom.nodes);
    for (const id of custom.nodes) {
      const fill = required(custom.colors.get(id), `Override fill ${id} exists`);
      assert.equal(
        (await node(id).locator(".node-shell").first().getAttribute("fill"))?.toUpperCase(),
        fill.toUpperCase(),
      );
      const expectedInk = nodeInk(fill);
      const actualInk = await node(id)
        .locator('[data-node-caption="title"]')
        .evaluate((element) => getComputedStyle(element).fill);
      assert.equal(actualInk, rgb(expectedInk), `${id} has contrasting title ink.`);
    }
    assert.equal(
      await node(required(custom.nodes[2], "The custom-icon sample exists"))
        .locator('[data-node-part="custom-icon"]')
        .count(),
      1,
      "An explicit alternate icon remains authoritative.",
    );
    await nativeMaskIntegrity(ui);
    await ui.locator("#canvas-host").screenshot({ path: path.join(artifacts, `${custom.id}.png`) });
  }
  check(
    "Explicit dark/transparent fills and custom icons survive the real native rendering pipeline with contrasting labels",
  );

  phase = "SVG export consistency and read-only review";
  const current = await service.getModel(modelId),
    currentProfile = service.getModelProfile(current.document);
  for (const viewId of ["main", "safe-1", "archimate-1"]) {
    const exported = renderViewSvg(
      current,
      currentProfile,
      projectView(current.document, currentProfile, viewId),
      1_000_000,
    );
    await writeFile(path.join(artifacts, `${viewId}-export.svg`), exported.svg);
    assert(!/NaN|Infinity|__ink__/.test(exported.svg));
    assert(exported.svg.includes("data-safe-caption") || viewId === "archimate-1");
    const exportPage = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    await exportPage.setContent(exported.svg);
    await nativeMaskIntegrity(exportPage);
    const groups = exportPage.locator("body > svg > g[data-node-notation]");
    const count = await groups.count();
    assert.equal(count, exported.nodes, "Export contains every reported rendered node.");
    const expectedLabels = Object.values(
      required(current.document.views[viewId], `Exported view ${viewId} exists`).nodes,
    )
      .flatMap((occurrence) => {
        const entry = required(
          expected.get(occurrence.id),
          `Exported occurrence ${occurrence.id} is registered`,
        );
        return entry.type.shape === "junction" ? [] : [normalized(entry.typeLabel)];
      })
      .sort();
    const exportedLabels = await groups
      .locator(
        '[data-safe-caption="type"], [data-archimate-caption="type"], [data-general-caption="type"]',
      )
      .allTextContents();
    assert.deepEqual(
      exportedLabels.map(normalized).sort(),
      expectedLabels,
      "SVG preserves the same complete type labels and qualifications as the canvas.",
    );
    observations[`${viewId}-export`] = { bytes: exported.svg.length, nodeGroups: count };
    if (viewId === "main")
      await exportPage
        .locator("body > svg")
        .screenshot({ path: path.join(artifacts, "unified-notation-export.png") });
    await exportPage.close();
  }
  assert.equal(
    current.checksum,
    baseline.checksum,
    "Visual inspection never writes the reviewed model.",
  );
  assert.deepEqual(current.document.views, baseline.document.views);
  for (const [filename, before] of sourceBytes)
    assert.equal(
      await readFile(filename, "utf8"),
      before,
      "Native task sources remain byte-for-byte unchanged.",
    );
  assert.deepEqual(
    mutations,
    [],
    "Selection, hover, palette and preview controls must not submit mutations.",
  );
  assert.deepEqual(errors, [], "The real browser must not report uncaught or console errors.");
  assert.deepEqual(
    cspViolations,
    [],
    "Notation must work under the production content security policy.",
  );
  assert.deepEqual(
    acceptanceIssues,
    [],
    "The visual review must not leave known rendering defects.",
  );
  check(
    "SVG export uses the shared notation and the entire review preserves saved geometry, semantics, and native task sources",
  );
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify(
      { ok: true, checks, observations, errors, cspViolations, acceptanceIssues },
      null,
      2,
    ),
  );
  for (const name of ["failure.json", "failure.png"])
    await rm(path.join(artifacts, name), { force: true });
  process.stdout.write(`${JSON.stringify({ ok: true, artifacts, checks }, null, 2)}\n`);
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
        details:
          error && typeof error === "object" && "details" in error ? error.details : undefined,
        checks,
        observations,
        errors,
        cspViolations,
        acceptanceIssues,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await overrideApp?.close();
  await app?.close();
  await fixture?.framework.close();
  await rm(directory, { recursive: true, force: true });
}
