/** Build first; CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-node-content.ts.
 * --fixture-only checks real repository validation before browser bundles are rebuilt.
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type Request } from "playwright-core";
import type { Entity, ModelSnapshot, Operation, Properties } from "#diagram/contracts.js";
import {
  EMBEDDED_CONTENT_BATCHES,
  embeddedContentRevision,
} from "#diagram/embedded-content/catalog.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const root = path.resolve(import.meta.dir, "..");
const artifacts = path.join(root, ".tmp/node-content");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "node-content-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const id = "node-content-smoke";
const checks: string[] = [],
  errors: string[] = [],
  violations: unknown[] = [];
const reads: { entityId: string; version: string }[] = [];
let maximumActiveReads = 0;
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};
const semantic = (snapshot: ModelSnapshot) =>
  JSON.stringify({
    entities: snapshot.document.entities,
    relationships: snapshot.document.relationships,
    flexCardTypes: snapshot.document.flexCardTypes,
  });

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(root, "dist/editor"),
  });
  const service = app.service;
  const model = () => service.getModel(id);
  const apply = async (operations: Operation[]) => {
    const base = await model();
    return service.apply(id, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  const created = await service.createModel({
    id,
    name: "Embedded node content",
    profileId: "universal",
  });
  const profile = service.getModelProfile(created.document);
  const type = (system: string, local: string) => {
    const result = profile.nodeTypes.find(
      (item) => item.systemId === system && item.localTypeId === local,
    );
    assert(result, `Canonical node type ${system}:${local} is available in the composed profile`);
    return result.id;
  };
  const entity = (
    id: string,
    system: string,
    kind: string,
    label: string,
    properties: Properties = {},
    extra: Partial<Entity> = {},
  ): Operation => ({
    kind: "createEntity",
    entity: { id, type: type(system, kind), label, properties, ...extra },
  });
  const relation = (
    system: string,
    kind: string,
    sourceId: string,
    targetId: string,
    properties: Properties = {},
  ): Operation => {
    const relationType = profile.edgeTypes.find(
      (item) => item.systemId === system && item.localTypeId === kind,
    );
    assert(relationType, `Canonical relationship ${system}:${kind} is available`);
    return {
      kind: "createRelationship",
      relationship: {
        id: `${sourceId}-${kind}-${targetId}`,
        type: relationType.id,
        sourceId,
        targetId,
        properties,
      },
    };
  };
  const place = (
    viewId: string,
    occurrenceId: string,
    entityId: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Operation => ({
    kind: "addNodeOccurrence",
    viewId,
    includeRelations: false,
    occurrence: { id: occurrenceId, entityId, x, y, width, height },
  });
  const embed = (viewId: string, occurrences: string[]): Operation => ({
    kind: "updateViewLayout",
    viewId,
    nodeHints: Object.fromEntries(
      occurrences.map((occurrence) => [occurrence, { viewReferenceDisplay: "embed" }]),
    ),
  });
  await apply([
    ...(!created.document.views.main
      ? [
          {
            kind: "createView" as const,
            viewId: "main",
            name: "Core and canonical members",
            viewTypeId: "general",
          },
        ]
      : []),
    {
      kind: "createView",
      viewId: "delivery",
      name: "Delivery and architecture",
      viewTypeId: "general",
    },
    {
      kind: "createView",
      viewId: "modeling",
      name: "Modeling and containers",
      viewTypeId: "general",
    },
    entity("customer", "class", "classifier", "Customer", {
      classifierKind: "class",
      namespace: "commerce",
      description: "A **canonical** customer.",
    }),
    entity("name-field", "class", "property", "displayName", {
      ordinal: 0,
      visibility: "public",
      lower: 1,
      upper: "1",
      nullable: false,
    }),
    entity("format-operation", "class", "operation", "format", {
      ordinal: 0,
      visibility: "public",
      query: true,
    }),
    entity("locale-parameter", "class", "parameter", "locale", {
      ordinal: 0,
      direction: "in",
      lower: 1,
      upper: "1",
    }),
    entity("return-parameter", "class", "parameter", "result", {
      ordinal: 1,
      direction: "return",
      lower: 1,
      upper: "1",
    }),
    entity("string-type", "data-type", "scalar", "Text", { scalarKind: "string" }),
    relation("class", "owns-property", "customer", "name-field"),
    relation("class", "owns-operation", "customer", "format-operation"),
    relation("class", "has-parameter", "format-operation", "locale-parameter"),
    relation("class", "has-parameter", "format-operation", "return-parameter"),
    relation("class", "property-type", "name-field", "string-type"),
    relation("class", "parameter-type", "locale-parameter", "string-type"),
    relation("class", "parameter-type", "return-parameter", "string-type"),
    entity("annotation", "universal", "annotation", "Shared note", {
      text: "# Shared evidence\n\n**Rendered content** with `code`.\n\n- One\n- Two",
    }),
    entity("empty", "universal", "annotation", "Empty note", { text: "" }),
    entity("low", "mindmap", "topic", "Compact topic"),
    place("main", "customer", "customer", 50, 60, 220, 96),
    place("main", "customer-copy", "customer", 620, 60, 220, 96),
    place("main", "annotation", "annotation", 50, 490, 450, 270),
    place("main", "empty", "empty", 620, 490, 370, 150),
    place("main", "low", "low", 1080, 490, 180, 90),
    embed("main", ["annotation", "empty"]),
  ]);
  await apply([
    entity("scope", "planning", "scope", "Release plan", {
      horizonStart: "2027-01-01",
      horizonFinish: "2027-01-31",
      owner: "Planner",
      description: "**January delivery**",
    }),
    entity("milestone", "planning", "milestone", "Acceptance review", {
      date: "2027-01-15",
      state: "pending",
      evidence: "- Review recorded",
    }),
    entity("gate", "planning", "syncpoint", "Release readiness", {
      date: "2027-01-18",
      policy: "all",
    }),
    relation("planning", "contains", "scope", "milestone", { order: 0 }),
    relation("planning", "contains", "scope", "gate", { order: 1 }),
    relation("planning", "requires", "gate", "milestone", {
      required: true,
      decision: "pending",
      evidence: "Awaiting acceptance",
    }),
    entity("work-package", "wbs", "work-package", "Delivery package", {
      wbsCode: "1.1",
      status: "planned",
      owner: "Delivery team",
      scope: "**Owned scope**",
      completionCriteria: "- Evidence captured",
      plannedWindow: "2027 Q1",
      effortHours: 0,
      budgetAmount: 0,
      budgetCurrency: "EUR",
    }),
    entity("story", "safe", "story", "Find a customer", {
      status: "Ready",
      persona: "Support agent",
      need: "Find the customer",
      benefit: "Resolve requests",
      acceptanceCriteria: "- **Exact** customer found",
      points: 0,
    }),
    {
      kind: "setFlexCardType",
      typeName: "requirement-details",
      definition: {
        name: "Requirement details",
        version: 1,
        nodeTypes: [type("archimate4", "requirement")],
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            statement: { type: "string", title: "Requirement" },
            owner: { type: "string" },
            verified: { type: "boolean" },
          },
        },
      },
    },
    entity(
      "requirement",
      "archimate4",
      "requirement",
      "Keep original identity",
      {},
      {
        flex: [
          {
            type: "requirement-details",
            schemaVersion: 1,
            card: {
              statement: "**Preserve identity** in embedded mode.",
              owner: "Architect",
              verified: false,
            },
          },
        ],
      },
    ),
    entity("estimate-root", "estimation", "root", "Estimate coverage"),
    entity("estimate-zero", "estimation", "estimate", "Known zero", {
      optimistic: 0,
      mostLikely: 0,
      pessimistic: 0,
    }),
    entity("estimate-unknown", "estimation", "estimate", "Unknown estimate"),
    relation("estimation", "parent-of", "estimate-root", "estimate-zero"),
    relation("estimation", "parent-of", "estimate-root", "estimate-unknown"),
    place("delivery", "scope", "scope", 30, 40, 440, 390),
    place("delivery", "milestone", "milestone", 510, 40, 370, 300),
    place("delivery", "gate", "gate", 920, 40, 420, 390),
    place("delivery", "work-package", "work-package", 30, 480, 440, 390),
    place("delivery", "story", "story", 510, 480, 420, 390),
    place("delivery", "requirement", "requirement", 970, 480, 420, 390),
    place("delivery", "estimate-root", "estimate-root", 1430, 40, 430, 390),
    embed("delivery", [
      "scope",
      "milestone",
      "gate",
      "work-package",
      "story",
      "requirement",
      "estimate-root",
    ]),
  ]);
  await apply([
    entity("er-entity", "er", "entity", "Customer record", {
      modelLevel: "logical",
      storageFamily: "relational",
      namespace: "commerce",
      description: "**Customer data**",
    }),
    entity("er-attribute", "er", "attribute", "customerName", {
      ordinal: 0,
      nullable: false,
      storageTypeHint: "varchar(255)",
    }),
    relation("er", "owns-attribute", "er-entity", "er-attribute"),
    relation("er", "attribute-type", "er-attribute", "string-type"),
    entity("dfd-process", "dfd", "process", "Validate customer", {
      reference: "P1",
      purpose: "**Validate** incoming customer details.",
    }),
    entity("process", "bpmn", "process", "Customer handling", {
      purpose: "**Resolve** the request.",
    }),
    entity("pool", "bpmn", "participant", "Support", { processId: "process" }),
    entity("lane", "bpmn", "lane", "Customer support", {
      processId: "process",
      participantId: "pool",
      responsibility: "**Own** customer requests.",
    }),
    entity("task", "bpmn", "task", "Review customer", { laneId: "lane", taskKind: "user" }),
    place("modeling", "er-entity", "er-entity", 40, 40, 440, 350),
    place("modeling", "dfd-process", "dfd-process", 530, 40, 400, 310),
    place("modeling", "process", "process", 40, 450, 440, 350),
    place("modeling", "pool", "pool", 550, 420, 790, 650),
    place("modeling", "lane", "lane", 600, 540, 690, 480),
    place("modeling", "task", "task", 810, 830, 330, 160),
    embed("modeling", ["er-entity", "dfd-process", "process", "task"]),
  ]);
  const initial = await model();
  let expectedSemantics = semantic(initial);
  assert.equal(Object.keys(initial.document.entities).length, 25);
  assert.equal(
    initial.document.views.main?.nodes["name-field"],
    undefined,
    "Joined class members need no occurrence",
  );
  check(
    "real repository validates composed-profile nodes, canonical ownership/type relationships, planning and registered flex details",
  );
  if (process.argv.includes("--fixture-only")) {
    await writeFile(
      path.join(artifacts, "fixture.json"),
      JSON.stringify(
        { checks, entityCount: Object.keys(initial.document.entities).length },
        null,
        2,
      ),
    );
  } else {
    for (const batch of ["core", "modeling", "delivery"])
      assert(
        EMBEDDED_CONTENT_BATCHES.includes(batch),
        `Enable the ${batch} batch before running the browser smoke`,
      );
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    page = await browser.newPage({ viewport: { width: 1700, height: 1150 } });
    const ui = page;
    ui.setDefaultTimeout(20000);
    ui.on("pageerror", (error) => errors.push(error.message));
    await observeContentSecurityPolicy(ui, violations);
    const activeReads = new Set<Request>();
    ui.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname !== `/api/models/${id}/embedded-content`) return;
      reads.push({
        entityId: url.searchParams.get("entityId") ?? "",
        version: url.searchParams.get("version") ?? "",
      });
      activeReads.add(request);
      maximumActiveReads = Math.max(maximumActiveReads, activeReads.size);
    });
    ui.on("requestfinished", (request) => activeReads.delete(request));
    ui.on("requestfailed", (request) => activeReads.delete(request));
    // Keep requests in flight briefly so the four-read canvas limit is exercised.
    await ui.route(`**/api/models/${id}/embedded-content?*`, async (route) => {
      await Bun.sleep(80);
      await route.continue();
    });
    const node = (occurrence: string) => ui.locator(`[data-node-id="node:${occurrence}"]`).first();
    const preview = (occurrence: string) => node(occurrence).locator(".embedded-content-preview");
    const ready = () =>
      ui.waitForFunction(
        () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
      );
    const loaded = async (occurrence: string, state = "ready") => {
      await node(occurrence).locator(`.embedded-content-preview[data-state="${state}"]`).waitFor();
      assert(
        await preview(occurrence).evaluate((element) => {
          const frame = element.closest("foreignObject");
          return (
            Number(frame?.getAttribute("width")) > 0 && Number(frame?.getAttribute("height")) > 0
          );
        }),
        `${occurrence} has a visible content frame after loading`,
      );
    };
    const content = async (occurrence: string) => (await preview(occurrence).textContent()) ?? "";
    const fact = (occurrence: string, label: string) =>
      preview(occurrence).evaluate(
        (element, label) =>
          [...element.querySelectorAll("dt")].find((term) => term.textContent === label)
            ?.nextElementSibling?.textContent,
        label,
      );
    const appearance = (occurrence: string) =>
      node(occurrence).evaluate((element) => {
        const shell = element.querySelector<SVGElement>(".node-shell");
        const glyph = element.querySelector<SVGElement>('[data-node-part^="glyph-"]');
        if (!shell) throw new Error("The original node shell must be visible");
        return {
          shape: element.getAttribute("data-shape"),
          shell: shell.tagName,
          path: shell.getAttribute("d")?.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, "#"),
          radius: shell.getAttribute("rx"),
          fill: shell.style.fill,
          stroke: shell.style.getPropertyValue("--node-shell-stroke"),
          glyph: glyph?.getAttribute("data-node-part"),
          glyphInk: glyph?.getAttribute("stroke"),
          glyphContent: glyph?.innerHTML,
        };
      });
    const point = (occurrence: string, x = 12, y = 16) =>
      node(occurrence).evaluate(
        (element, coordinates) => {
          const matrix = (element as SVGGraphicsElement).getScreenCTM();
          if (!matrix) throw new Error("No node transform");
          const screen = new DOMPoint(coordinates.x, coordinates.y).matrixTransform(matrix);
          return { x: screen.x, y: screen.y };
        },
        { x, y },
      );
    const menu = async (occurrence: string) => {
      await ready();
      const p = await point(occurrence);
      await ui.mouse.click(p.x, p.y, { button: "right" });
      await ui.locator("#canvas-context-menu").waitFor({ state: "visible" });
      return ui.locator("#canvas-context-menu");
    };
    const action = async (occurrence: string, action: string) => {
      await (await menu(occurrence)).locator(`[data-action-id="${action}"]`).click();
    };
    const waitModel = async (predicate: (snapshot: ModelSnapshot) => boolean) => {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const snapshot = await model();
        if (predicate(snapshot)) return snapshot;
        await Bun.sleep(30);
      }
      throw new Error(`Model did not settle during ${phase}`);
    };
    const openView = async (viewId: string) => {
      await ui.locator(`.view-item[data-view-id="${viewId}"]`).click();
      await ui.waitForFunction(
        (viewId) =>
          document
            .querySelector(`.view-item[data-view-id="${viewId}"]`)
            ?.getAttribute("aria-current") === "page",
        viewId,
      );
      await ready();
      await ui.locator("#zoom-fit").click();
    };

    await ui.goto(`${app.url}/?model=${id}&view=main`);
    await node("customer").waitFor();
    await ready();
    await ui.locator("#zoom-fit").click();
    phase = "canonical class and original appearance";
    const originalAppearance = await appearance("customer");
    assert(originalAppearance.glyph, "The classifier has its original icon");
    await action("customer", "embed-reference");
    await loaded("customer");
    assert.equal(await node("customer").getAttribute("data-embedded-kind"), "content");
    assert.match(await content("customer"), /displayName/);
    assert.match(await content("customer"), /format\(locale: Text\) → Text/);
    assert.equal(await preview("customer").locator("table").count(), 2);
    assert.equal(await preview("customer").locator("strong").textContent(), "canonical");
    assert.equal(await preview("customer-copy").count(), 0);
    assert.deepEqual(await appearance("customer"), originalAppearance);
    const title = await node("customer").locator('[data-node-caption="title"]').boundingBox();
    const body = await preview("customer").boundingBox();
    assert(
      title && body && title.y + title.height <= body.y,
      "Title remains above the embedded body",
    );
    assert.equal(
      await preview("customer").evaluate((element) => getComputedStyle(element).backgroundColor),
      "rgba(0, 0, 0, 0)",
    );
    assert.equal(semantic(await model()), expectedSemantics);
    check(
      "class preview joins off-view properties, ordered operation parameters and return types; original shape, fill, icon and upper title survive embedding",
    );

    phase = "shared reads and compact exclusion";
    const previousReads = reads.filter((read) => read.entityId === "customer").length;
    await action("customer-copy", "embed-reference");
    await loaded("customer-copy");
    assert.equal(
      reads.filter((read) => read.entityId === "customer").length,
      previousReads,
      "Repeated occurrences share a source read",
    );
    assert.equal(
      await (await menu("low")).locator('[data-action-id="embed-reference"]').count(),
      0,
    );
    await ui.keyboard.press("Escape");
    await loaded("annotation");
    assert.equal(await preview("annotation").locator("h1").textContent(), "Shared evidence");
    assert.equal(await preview("annotation").locator("li").count(), 2);
    await loaded("empty", "empty");
    assert.match(await content("empty"), /No embedded content is available/);
    check(
      "repeated occurrences share reads; annotations render Markdown, empty notes have an explicit state and low-priority topics keep their compact action menu",
    );

    phase = "joined member refresh";
    const beforeMemberChange = await model();
    const oldVersion = embeddedContentRevision(beforeMemberChange.document);
    const parentBeforeChange = structuredClone(beforeMemberChange.document.entities.customer);
    await apply([{ kind: "updateEntity", entityId: "name-field", label: "preferredName" }]);
    const afterMemberChange = await model();
    expectedSemantics = semantic(afterMemberChange);
    assert.deepEqual(
      afterMemberChange.document.entities.customer,
      parentBeforeChange,
      "Updating a member does not rewrite the classifier",
    );
    await ui.waitForFunction(() =>
      ["customer", "customer-copy"].every((occurrence) => {
        const text = document.querySelector(
          `[data-node-id="node:${occurrence}"] .embedded-content-preview`,
        )?.textContent;
        return text?.includes("preferredName") && !text.includes("displayName");
      }),
    );
    const stale = await ui.request.get(
      `${app.url}/api/models/${id}/embedded-content?entityId=customer&version=${oldVersion}`,
    );
    assert.equal(stale.status(), 409, "Stale member versions cannot return a mixed preview");
    check(
      "canonical member edits refresh both previews without changing the parent; the endpoint rejects stale content versions",
    );

    phase = "reload and independent display mode";
    await action("customer", "card-reference");
    await waitModel(
      (snapshot) =>
        snapshot.document.views.main?.nodeHints?.customer?.viewReferenceDisplay === "card",
    );
    await ready();
    await ui.reload();
    await loaded("customer-copy");
    assert.equal(await preview("customer").count(), 0);
    assert.match(await content("customer-copy"), /preferredName/);
    assert.deepEqual(await appearance("customer"), originalAppearance);
    assert.equal(
      (await model()).document.views.main?.nodeHints?.["customer-copy"]?.viewReferenceDisplay,
      "embed",
    );
    assert.equal(semantic(await model()), expectedSemantics);
    await ui.locator("#zoom-fit").click();
    await ui.screenshot({ path: path.join(artifacts, "core.png"), fullPage: true });
    check(
      "card and embedded modes persist independently on reload and view operations preserve every semantic entity and relationship",
    );

    phase = "delivery and architecture templates";
    await openView("delivery");
    for (const occurrence of [
      "scope",
      "milestone",
      "gate",
      "work-package",
      "story",
      "requirement",
      "estimate-root",
    ])
      await loaded(occurrence);
    assert.equal(await fact("scope", "Start"), "2027-01-15");
    assert.equal(await fact("scope", "Finish"), "2027-01-18");
    assert.equal(await fact("scope", "Coverage"), "2 / 2");
    assert.match(await content("gate"), /Acceptance review/);
    assert.equal(await fact("gate", "Unknown or stale"), "1");
    assert.equal(await fact("work-package", "Budget amount"), "0");
    assert.equal(await fact("work-package", "Budget currency"), "EUR");
    assert.equal(await fact("work-package", "Planned window"), "2027 Q1");
    assert.equal(await fact("story", "Story points"), "0");
    assert.equal(await preview("story").locator("strong").textContent(), "Exact");
    assert.equal(await fact("requirement", "Owner"), "Architect");
    assert.equal(await fact("requirement", "Verified"), "No");
    assert.equal(await preview("requirement").locator("strong").textContent(), "Preserve identity");
    assert.equal(await fact("estimate-root", "State"), "partial");
    assert.equal(await fact("estimate-root", "Weighted"), "0");
    assert.match(await content("estimate-root"), /Known subtotal/);
    assert.equal(semantic(await model()), expectedSemantics);
    await ui.screenshot({ path: path.join(artifacts, "delivery.png"), fullPage: true });
    check(
      "planning dates/readiness, WBS units and free-text windows, SAFe zero points, registered ArchiMate Markdown and partial estimation totals render from actual source fields",
    );

    phase = "modeling templates and visible container children";
    await openView("modeling");
    for (const occurrence of ["er-entity", "dfd-process", "process", "task"])
      await loaded(occurrence);
    assert.match(await content("er-entity"), /customerName/);
    assert.match(await content("er-entity"), /varchar\(255\)/);
    assert.match(await content("er-entity"), /Text/);
    assert.equal(await preview("dfd-process").locator("strong").textContent(), "Validate");
    assert.match(await content("process"), /Review customer/);
    assert.equal(await fact("task", "Task Kind"), "user");
    assert.equal(await fact("task", "Process"), "Customer handling");
    assert.equal(await fact("task", "Lane"), "Customer support");
    const laneBefore = await appearance("lane");
    await action("lane", "embed-reference");
    await loaded("lane");
    assert.deepEqual(await appearance("lane"), laneBefore);
    assert.match(await content("lane"), /Review customer/);
    assert.equal(await preview("lane").locator("strong").textContent(), "Own");
    const child = await point("task", 160, 80);
    assert.equal(
      await ui.evaluate(
        (point) =>
          document
            .elementFromPoint(point.x, point.y)
            ?.closest("[data-node-id]")
            ?.getAttribute("data-node-id"),
        child,
      ),
      "node:task",
      "An embedded container cannot cover its visible child",
    );
    assert.equal(semantic(await model()), expectedSemantics);
    check(
      "ER joins attribute types, DFD renders purpose, BPMN resolves effective scope, and an embedded lane preserves its child task and original appearance",
    );

    phase = "final validation";
    assert(
      maximumActiveReads > 1 && maximumActiveReads <= 4,
      `Canvas source reads are shared and limited to four (observed ${maximumActiveReads})`,
    );
    assert(
      reads.every((read) => read.entityId && read.version),
      "Every read is identified by entity and semantic version",
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(violations, []);
    const final = await model();
    assert.equal(semantic(final), expectedSemantics);
    await ready();
    await ui.keyboard.press("Escape");
    await ui.locator("#zoom-fit").click();
    await ui.waitForFunction(() => {
      const lane = document
        .querySelector('[data-node-id="node:lane"] .node-shell')
        ?.getBoundingClientRect();
      const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
      return lane && canvas && lane.top >= canvas.top && lane.bottom <= canvas.bottom;
    });
    await ui.mouse.move(260, 100);
    await ui.screenshot({ path: path.join(artifacts, "modeling.png"), fullPage: true });
    check(
      "the shared reader respects its four-request limit and all previews remain free of browser errors, CSP violations and semantic writes",
    );
    await writeFile(
      path.join(artifacts, "result.json"),
      JSON.stringify({ checks, reads, maximumActiveReads, errors, violations }, null, 2),
    );
    process.stdout.write(`Node content smoke passed (${checks.length} checks).\n`);
  }
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  if (page)
    await writeFile(path.join(artifacts, "failure.html"), await page.content()).catch(
      () => undefined,
    );
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      { phase, checks, reads, maximumActiveReads, errors, violations, error: String(error) },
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
