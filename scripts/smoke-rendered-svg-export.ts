/** Build first; CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-rendered-svg-export.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot, Operation, Profile } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const root = path.resolve(import.meta.dir, ".."),
  artifacts = path.join(root, ".tmp/rendered-svg-export");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "rendered-svg-export-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
const checks: string[] = [],
  errors: string[] = [],
  violations: unknown[] = [];
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};
try {
  const testBundle = await Bun.build({
    entrypoints: [
      path.join(root, "src/diagrams/client/svg-export-ui.ts"),
      path.join(root, "src/diagrams/client/rendered-svg-export.ts"),
    ],
    target: "browser",
    format: "esm",
    outdir: path.join(root, "dist/editor/assets"),
    naming: { entry: "smoke-export-[name].[ext]" },
    minify: true,
  });
  assert(testBundle.success, "Browser test helper bundles build.");
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(root, "dist/editor"),
  });
  const service = app.service,
    id = "rendered-svg",
    external = "rendered-svg-target";
  const created = await service.createModel({
    id,
    name: "Rendered SVG evidence",
    profileId: "universal",
  });
  const profile = service.getModelProfile(created.document);
  const type = (system: string, local: string) => {
    const found = profile.nodeTypes.find(
      (item) => item.systemId === system && item.localTypeId === local,
    );
    assert(found, `${system}:${local} exists`);
    return found.id;
  };
  const referenceType = profile.nodeTypes.find((item) => item.special === "view");
  assert(referenceType);
  const annotationEdge = profile.edgeTypes.find((item) => item.universalKind === "annotates");
  assert(annotationEdge, "The composed profile supports universal annotation links.");
  const apply = async (modelId: string, operations: Operation[]) => {
    const base = await service.getModel(modelId);
    return service.apply(modelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  const place = (viewId: string, occurrenceId: string, entityId: string, x: number): Operation => ({
    kind: "addNodeOccurrence",
    viewId,
    includeRelations: false,
    occurrence: { id: occurrenceId, entityId, x, y: 60, width: 440, height: 380 },
  });
  const ext = await service.createModel({
    id: external,
    name: "External preview",
    profileId: "universal",
  });
  await apply(external, [
    ...(!ext.document.views.main
      ? [{ kind: "createView" as const, viewId: "main", name: "External", viewTypeId: "general" }]
      : []),
    {
      kind: "createEntity",
      entity: {
        id: "external-note",
        type: type("universal", "annotation"),
        label: "External target shell",
        properties: { text: "Never expand this Markdown in a target preview." },
      },
    },
    place("main", "external-note", "external-note", 20),
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { "external-note": { viewReferenceDisplay: "embed" } },
    },
  ]);
  await apply(id, [
    ...(!created.document.views.main
      ? [
          {
            kind: "createView" as const,
            viewId: "main",
            name: "Export main",
            viewTypeId: "general",
          },
        ]
      : []),
    { kind: "createView", viewId: "detail", name: "Referenced detail", viewTypeId: "general" },
    {
      kind: "createEntity",
      entity: {
        id: "note",
        type: type("universal", "annotation"),
        label: "Markdown note",
        properties: {
          text: "# Rendered heading\n\nA **bold** value and `code`.\n\n| Name | Value |\n| --- | --- |\n| Export | Complete |\n\n- [x] Done\n- Pending",
        },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "far",
        type: type("universal", "annotation"),
        label: "Offscreen note",
        properties: { text: "# Offscreen content\n\nThis remains in the complete exported view." },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "customer",
        type: type("class", "classifier"),
        label: "Customer attributes",
        properties: {
          classifierKind: "class",
          namespace: "sales",
          description: "**Canonical** details",
        },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "local",
        type: referenceType.id,
        label: "Local view reference",
        properties: { modelId: id, viewId: "detail" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "external",
        type: referenceType.id,
        label: "External view reference",
        properties: { modelId: external, viewId: "main" },
      },
    },
    place("main", "note", "note", 40),
    place("main", "customer", "customer", 540),
    place("main", "local", "local", 1040),
    place("main", "external", "external", 1540),
    place("main", "external-copy", "external", 2040),
    place("main", "far", "far", 6200),
    {
      kind: "createRelationship",
      relationship: {
        id: "evidence-link",
        type: annotationEdge.id,
        sourceId: "note",
        targetId: "customer",
        label: "Evidence <&>",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "evidence-link",
        relationshipId: "evidence-link",
        sourceOccurrenceId: "note",
        targetOccurrenceId: "customer",
        routing: "polyline",
        routeMode: "manual",
        routingPoints: [
          { x: 490, y: 480 },
          { x: 760, y: 480 },
        ],
      },
    },
    place("detail", "detail-note", "note", 20),
    place("detail", "detail-external", "external", 520),
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { caption: "label" },
      nodeHints: Object.fromEntries(
        ["note", "customer", "local", "external", "external-copy", "far"].map((node) => [
          node,
          { viewReferenceDisplay: "embed" as const },
        ]),
      ),
    },
    {
      kind: "updateViewLayout",
      viewId: "detail",
      nodeHints: {
        "detail-note": { viewReferenceDisplay: "embed" },
        "detail-external": { viewReferenceDisplay: "embed" },
      },
    },
  ]);
  const snapshot = await service.getModel(id),
    before = JSON.stringify(snapshot);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(20_000);
  let externalReads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === `/api/models/${external}/view-preview`) externalReads++;
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(page, violations);
  await page.route(`**/api/models/${id}/embedded-content?*`, async (route) => {
    await Bun.sleep(150);
    await route.continue();
  });
  await page.goto(`${app.url}/?model=${id}&view=main`);
  await page.locator('[data-node-id="node:note"]').waitFor();
  // Zoom until part of the graph is culled; export must restore it independently
  // of the current viewport and the overview label simplification.
  for (let i = 0; i < 8; i++) await page.locator("#zoom-in").click();
  await page.waitForFunction(
    () => document.querySelectorAll("svg.sprotty-graph [data-node-id]").length < 6,
  );
  const viewportBefore = await page
    .locator("svg.sprotty-graph > g")
    .first()
    .getAttribute("transform");
  const readsBeforeExport = externalReads;
  await page.locator("#workspace-menu > summary").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#export-svg").click(),
  ]);
  const file = path.join(artifacts, download.suggestedFilename());
  await download.saveAs(file);
  const exported = await readFile(file, "utf8");
  const details = await page.evaluate((svg) => {
    const document = new DOMParser().parseFromString(svg, "image/svg+xml");
    if (document.querySelector("parsererror")) throw new Error("Export is not valid SVG XML.");
    const images = [...document.querySelectorAll("image")];
    const metadata = document.querySelector("#dot-local-export-metadata")?.textContent;
    if (!metadata) throw new Error("Export metadata is missing.");
    return {
      nodes: [...document.querySelectorAll("[data-node-id]")].map((node) =>
        node.getAttribute("data-occurrence-id"),
      ),
      edges: [...document.querySelectorAll("[data-edge-id]")].map((edge) => ({
        id: edge.getAttribute("data-occurrence-id"),
        relationshipId: edge.getAttribute("data-relationship-id"),
        path: edge.querySelector(".link-route")?.getAttribute("d"),
        caption: edge.querySelector(".edge-caption")?.textContent,
      })),
      headings: [...document.querySelectorAll("foreignObject h1")].map((node) => node.textContent),
      facts: [...document.querySelectorAll("foreignObject dl")].map((node) => node.textContent),
      images: images.map((image) => image.getAttribute("href")),
      innerImages: images.map((image) => {
        const href = image.getAttribute("href") ?? "",
          text = decodeURIComponent(href.slice(href.indexOf(",") + 1));
        const inner = new DOMParser().parseFromString(text, "image/svg+xml");
        return {
          images: inner.querySelectorAll("image, foreignObject").length,
          text: inner.documentElement.textContent,
        };
      }),
      chrome: document.querySelectorAll(
        ".sprotty-resize-handle, .connection-candidate, .link-hit, .node-selection-ring",
      ).length,
      viewBox: document.documentElement.getAttribute("viewBox"),
      metadata: JSON.parse(metadata),
    };
  }, exported);
  assert.deepEqual(details.nodes.sort(), [
    "customer",
    "external",
    "external-copy",
    "far",
    "local",
    "note",
  ]);
  assert(details.headings.includes("Rendered heading"));
  assert(details.headings.includes("Offscreen content"));
  assert(details.facts.some((facts) => facts?.includes("sales")));
  assert.equal(details.images.length, 3);
  assert(details.images.every((href) => href?.startsWith("data:image/svg+xml;charset=utf-8,")));
  assert(details.innerImages.every((inner) => inner.images === 0));
  assert(details.innerImages.some((inner) => inner.text?.includes("External target shell")));
  assert.equal(details.chrome, 0);
  assert.equal(details.metadata.counts.nodes, 6);
  assert.equal(details.metadata.counts.edges, 1);
  assert.equal(details.edges.length, 1);
  const exportedEdge = details.edges[0];
  assert(exportedEdge);
  assert.equal(exportedEdge.id, "evidence-link");
  assert.equal(exportedEdge.relationshipId, "evidence-link");
  assert.equal(exportedEdge.caption, "Evidence <&>");
  assert.match(exportedEdge.path ?? "", /490[ ,]+480/);
  assert.match(exportedEdge.path ?? "", /760[ ,]+480/);
  assert.equal(
    externalReads - readsBeforeExport,
    1,
    "Repeated external references share one export read; staging starts no resource requests.",
  );
  assert(Number(details.viewBox?.split(" ")[2]) > 6500);
  assert.equal(
    await page.locator("svg.sprotty-graph > g").first().getAttribute("transform"),
    viewportBefore,
  );
  assert.equal(JSON.stringify(await service.getModel(id)), before);
  check(
    "full logical export preserves styled Markdown, attributes, routed/captioned edges, offscreen nodes and local/cross-model view previews without nested embeddings or canvas changes",
  );

  // Reopen the real standalone XML with no editor CSS or API resources.
  const standalone = await browser.newPage();
  await standalone.route("http://svg-export.test/result.svg", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: exported }),
  );
  await standalone.goto("http://svg-export.test/result.svg");
  await standalone.locator("foreignObject h1").first().waitFor({ state: "attached" });
  const style = await standalone
    .locator("foreignObject h1")
    .first()
    .evaluate((element) => ({
      size: getComputedStyle(element).fontSize,
      weight: getComputedStyle(element).fontWeight,
      namespace: element.namespaceURI,
      rect: element.getBoundingClientRect().toJSON(),
    }));
  assert.equal(style.namespace, "http://www.w3.org/1999/xhtml");
  assert(parseFloat(style.size) > 12);
  assert(style.rect.width > 0 && style.rect.height > 0);
  await standalone.screenshot({ path: path.join(artifacts, "standalone.png"), fullPage: false });
  check("standalone SVG reparses and renders XHTML Markdown with embedded styles");

  const validation = await page.evaluate(
    async ({ fixture, svg }) => {
      const { snapshot, profile } = JSON.parse(fixture) as {
        snapshot: ModelSnapshot;
        profile: Profile;
      };
      const moduleUrl = "/assets/smoke-export-svg-export-ui.js";
      const { downloadSvgExport } = (await import(
        moduleUrl
      )) as typeof import("#diagram/client/svg-export-ui.js");
      const original = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
      const run = async (mode: "large" | "changed" | "nested") => {
        const scene = original.cloneNode(true) as SVGSVGElement;
        if (mode === "large") {
          const content = scene.querySelector("foreignObject div");
          if (!content) throw new Error("Expected exported Markdown.");
          content.textContent = "x".repeat(4_194_304);
        }
        if (mode === "nested") {
          const image = scene.querySelector("image");
          if (!image) throw new Error("Expected exported referenced view.");
          image.setAttribute(
            "href",
            "data:image/svg+xml;charset=utf-8," +
              encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>'),
          );
        }
        try {
          await downloadSvgExport(
            snapshot,
            profile,
            { viewId: "main", limits: { bytes: 4_194_304 } },
            {
              rendered: async () => scene,
              isCurrent: () => mode !== "changed",
            },
          );
          return "unexpected success";
        } catch (error) {
          return String(error);
        }
      };
      return {
        large: await run("large"),
        changed: await run("changed"),
        nested: await run("nested"),
      };
    },
    { fixture: JSON.stringify({ snapshot, profile }), svg: exported },
  );
  assert.match(validation.large, /complete rendered SVG exceeds/);
  assert.match(validation.changed, /diagram changed/);
  assert.match(validation.nested, /nested embedded content/);
  check(
    "oversized content, stale view snapshots and recursive embedded content block the download explicitly",
  );

  await page.locator("#zoom-fit").click();
  await page.waitForFunction(
    () => document.querySelectorAll("svg.sprotty-graph [data-node-id]").length === 6,
  );
  assert.equal(
    await page.locator('[data-edge-id="edge:evidence-link"] .link-route').getAttribute("d"),
    exportedEdge.path,
    "Export retains the exact displayed route independently of zoom.",
  );
  const filtered = await page.evaluate(async () => {
    const moduleUrl = "/assets/smoke-export-rendered-svg-export.js";
    const { captureRenderedSvg } = (await import(
      moduleUrl
    )) as typeof import("#diagram/client/rendered-svg-export.js");
    const source = document.querySelector<SVGSVGElement>("svg.sprotty-graph");
    if (!source) throw new Error("The canvas graph is unavailable.");
    const capture = captureRenderedSvg(source, { nodeIds: ["note"], edgeIds: [] });
    let missing = "";
    try {
      captureRenderedSvg(source, { nodeIds: ["missing"], edgeIds: [] });
    } catch (error) {
      missing = String(error);
    }
    return {
      ids: [...capture.querySelectorAll("[data-node-id]")].map((element) =>
        element.getAttribute("data-occurrence-id"),
      ),
      missing,
    };
  });
  assert.deepEqual(filtered.ids, ["note"]);
  assert.match(filtered.missing, /complete logical view/);
  check(
    "scope capture includes exactly selected logical occurrences and rejects incomplete scenes",
  );

  // The canvas can display live positions which have no matching snapshot
  // metadata yet. A real export action must reject that temporary geometry.
  await page.locator('#save-state[data-saving="false"]').waitFor();
  await page.locator("#layout-view").click();
  await page.locator('#canvas-context-menu [data-action-id="layout-advanced"]').click();
  await page
    .locator(".layout-dialog[open]")
    .getByRole("button", { name: "Start live layout", exact: true })
    .click();
  const livePanel = page.getByRole("region", { name: "Live layout", exact: true });
  await livePanel.waitFor();
  await livePanel.getByRole("checkbox", { name: "Keep settling", exact: true }).check();
  await page.waitForFunction(
    () => Number(document.getElementById("dynamic-layout-panel")?.dataset.ticks) >= 2,
  );
  let transientDownloads = 0;
  const transientDownload = () => {
    transientDownloads++;
  };
  page.on("download", transientDownload);
  const workspaceMenu = page.locator("#workspace-menu");
  if (!(await workspaceMenu.evaluate((element) => (element as HTMLDetailsElement).open)))
    await workspaceMenu.locator("summary").click();
  await page.locator("#export-svg").click();
  await page
    .locator("#toast-message")
    .filter({ hasText: "Finish or cancel the layout preview before exporting SVG." })
    .waitFor();
  assert.equal(
    transientDownloads,
    0,
    "Temporary layout geometry cannot be downloaded with confirmed snapshot metadata.",
  );
  page.off("download", transientDownload);
  await livePanel.getByRole("button", { name: "Stop and keep layout", exact: true }).click();
  await livePanel.waitFor({ state: "hidden" });
  check("export during a real live-layout preview is rejected before download");
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, []);
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify(
      { checks, bytes: Buffer.byteLength(exported), details, style, validation },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
  await Promise.all(
    ["smoke-export-svg-export-ui.js", "smoke-export-rendered-svg-export.js"].map((filename) =>
      rm(path.join(root, "dist/editor/assets", filename), { force: true }),
    ),
  );
}
