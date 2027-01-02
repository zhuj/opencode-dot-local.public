/** Build first; CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-memory-embed.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { embeddedContentRevision } from "#diagram/embedded-content/catalog.js";
import { nodeLuminance } from "#diagram/node-style.js";
import { startServer } from "#diagram/server/api.js";
import { viewReferenceId } from "#diagram/view-references.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import { memoryObject } from "../test/helpers/memory-fixture.ts";
import { workflowFixture } from "../test/helpers/workflow-fixture.ts";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

function mainNode(snapshot: ModelSnapshot, occurrenceId: string) {
  const view = snapshot.document.views.main;
  assert(view, "The main view is present");
  const node = view.nodes[occurrenceId];
  assert(node, `The ${occurrenceId} fixture occurrence is present`);
  return node;
}

const root = path.resolve(import.meta.dir, "..");
const artifacts = path.join(root, ".tmp/memory-embed");
await mkdir(artifacts, { recursive: true });
const native = await workflowFixture();
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "fixture";
const checks: string[] = [],
  errors: string[] = [],
  violations: unknown[] = [];
const previewDiagnostics: unknown[] = [];
function changedPaths(before: unknown, after: unknown, prefix = ""): string[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (before && after && typeof before === "object" && typeof after === "object") {
    const previous = before as Record<string, unknown>,
      next = after as Record<string, unknown>;
    return [...new Set([...Object.keys(previous), ...Object.keys(next)])].flatMap((key) =>
      changedPaths(previous[key], next[key], `${prefix}/${key}`),
    );
  }
  return [prefix];
}
interface CspViolation {
  effectiveDirective: string;
  blockedURI: string;
  disposition: string;
  sourceFile: string;
  lineNumber: number;
}
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};
const markdown = [
  "# Memory evidence",
  "",
  "A **rendered** paragraph with `inline code`.",
  "",
  "- First item",
  "- Second item",
  "",
  "```ts",
  "const answer = 42;",
  "```",
  "",
  "| Fact | Value |",
  "| --- | --- |",
  "| Evidence | Present |",
  "",
  "[Unsafe](javascript:window.__memoryEmbedExecuted=true)",
  "![Remote image](https://memory-embed.invalid/remote.png)",
  "<script>window.__memoryEmbedExecuted = true</script>",
].join("\n");

try {
  const stored = await native.framework.create(
    "memory",
    memoryObject({ id: "embed-memory" }),
    markdown,
  );
  await native.framework.create(
    "memory",
    memoryObject({ id: "empty-memory", title: "Empty memory" }),
    "",
  );
  const filename = path.join(native.directory, "objects", stored.path);
  const sourceBytes = await readFile(filename, "utf8");
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: native.framework.config,
    facade: native.framework,
  });
  app = await startServer({ ...host, port: 0, publicDirectory: path.join(root, "dist/editor") });
  const service = app.service,
    repository = service.repository;
  assert(repository instanceof DotLocalRepository);
  const [storage] = await service.listModels();
  assert(storage);
  const model = () => service.getModel(storage.id);
  const initial = await model();
  const memory = Object.values(initial.document.entities).find(
    (entity) =>
      entity.properties.sourceType === "memory" && entity.properties.sourceId === "embed-memory",
  );
  const empty = Object.values(initial.document.entities).find(
    (entity) =>
      entity.properties.sourceType === "memory" && entity.properties.sourceId === "empty-memory",
  );
  assert(memory && empty, "Both native memories have source-backed diagram identities");
  const viewType = service
    .getModelProfile(initial.document)
    .nodeTypes.find((type) => type.special === "view");
  assert(viewType, "View references are available in the composed source profile");
  const referenceId = viewReferenceId(storage.id, "detail");
  const cycleId = viewReferenceId(storage.id, "main");
  const apply = async (operations: Operation[]) => {
    const base = await model();
    return service.apply(storage.id, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  await apply([
    ...(!initial.document.views.main
      ? [
          {
            kind: "createView" as const,
            viewId: "main",
            name: "Memory board",
            viewTypeId: "general",
          },
        ]
      : []),
    { kind: "createView", viewId: "detail", name: "Referenced detail", viewTypeId: "general" },
    ...[
      [referenceId, "detail", "Detail view"],
      [cycleId, "main", "Current view"],
    ].map(
      ([id, viewId, label]): Operation => ({
        kind: "createEntity",
        entity: {
          id: String(id),
          type: viewType.id,
          label: String(label),
          properties: { modelId: storage.id, viewId: String(viewId) },
        },
      }),
    ),
    {
      kind: "addNodeOccurrence",
      viewId: "detail",
      includeRelations: false,
      occurrence: {
        id: "detail-memory",
        entityId: memory.id,
        x: 40,
        y: 40,
        width: 220,
        height: 96,
      },
    },
    ...[
      ["reference", referenceId, 40],
      ["cycle", cycleId, 600],
    ].map(
      ([id, entityId, x]): Operation => ({
        kind: "addNodeOccurrence",
        viewId: "main",
        includeRelations: false,
        occurrence: {
          id: String(id),
          entityId: String(entityId),
          x: Number(x),
          y: 590,
          width: 220,
          height: 96,
        },
      }),
    ),
    ...[
      ["first", memory.id, 40],
      ["second", memory.id, 600],
      ["empty", empty.id, 1100],
    ].map(
      ([id, entityId, x]): Operation => ({
        kind: "addNodeOccurrence",
        viewId: "main",
        includeRelations: false,
        occurrence: {
          id: String(id),
          entityId: String(entityId),
          x: Number(x),
          y: 80,
          width: 220,
          height: 96,
        },
      }),
    ),
  ]);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  page = await browser.newPage({ viewport: { width: 1700, height: 1100 } });
  const ui = page;
  ui.setDefaultTimeout(20000);
  ui.on("pageerror", (error) => errors.push(error.message));
  await observeContentSecurityPolicy(ui, violations);
  await ui.addInitScript(() => {
    const records: CspViolation[] = [];
    Object.defineProperty(globalThis, "__memoryEmbedCsp", { value: records });
    window.addEventListener("securitypolicyviolation", (event) =>
      records.push({
        effectiveDirective: event.effectiveDirective,
        blockedURI: event.blockedURI,
        disposition: event.disposition,
        sourceFile: event.sourceFile,
        lineNumber: event.lineNumber,
      }),
    );
  });
  const sourceReads: string[] = [],
    remoteRequests: string[] = [];
  ui.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.pathname === `/api/models/${storage.id}/embedded-content` &&
      url.searchParams.get("entityId") === memory.id
    )
      sourceReads.push(request.url());
    if (url.hostname === "memory-embed.invalid") remoteRequests.push(request.url());
  });
  const node = (id: string) => ui.locator(`[data-node-id="node:${id}"]`).first();
  const appearance = (id: string) =>
    node(id).evaluate((element) => {
      const shell = element.querySelector<SVGElement>(".node-shell");
      const glyph = element.querySelector<SVGElement>('[data-node-part^="glyph-"]');
      if (!shell || !glyph) throw new Error("Node shell and icon must be visible");
      return {
        shape: element.getAttribute("data-shape"),
        shell: shell.tagName,
        path: shell.getAttribute("d")?.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, "#"),
        radius: shell.getAttribute("rx"),
        fill: shell.style.fill,
        stroke: shell.style.getPropertyValue("--node-shell-stroke"),
        glyph: glyph.getAttribute("data-node-part"),
        glyphInk: glyph.getAttribute("stroke"),
        glyphContent: glyph.innerHTML,
      };
    });
  const preview = (id: string) => node(id).locator(".embedded-memory-preview");
  const panel = (id: string) => node(id).locator("rect[data-embed-panel]");
  const panelMatchesCanvas = async (id: string) => {
    assert.equal(await panel(id).count(), 1, `${id} has one visible content panel`);
    const style = await panel(id).evaluate((element) => {
      const owner = element.closest("[data-node-id]");
      const shell = owner?.querySelector(".node-shell")?.getBoundingClientRect();
      const title = owner?.querySelector('[data-node-caption="title"]')?.getBoundingClientRect();
      const canvas = document.querySelector("#canvas-wrap");
      const bounds = element.getBoundingClientRect();
      if (!shell || !title || !canvas)
        throw new Error("Panel, shell, title and working area must be present");
      return {
        fill: getComputedStyle(element).fill,
        canvas: getComputedStyle(canvas).backgroundColor,
        radius: Number(element.getAttribute("rx")),
        insideShell:
          bounds.width > 0 &&
          bounds.height > 0 &&
          bounds.x >= shell.x - 0.1 &&
          bounds.y >= shell.y - 0.1 &&
          bounds.right <= shell.right + 0.1 &&
          bounds.bottom <= shell.bottom + 0.1,
        belowTitle: bounds.y >= title.bottom - 0.1,
      };
    });
    assert.equal(style.fill, style.canvas, `${id} uses the current working-area background`);
    assert(style.radius > 0, `${id} has rounded content corners`);
    assert(
      style.insideShell && style.belowTitle,
      `${id} keeps its panel inside the original shell below the title`,
    );
    return style.fill;
  };
  const ready = () =>
    ui.waitForFunction(
      () => document.querySelector<HTMLElement>("#save-state")?.dataset.saving === "false",
    );
  const waitModel = async (predicate: (snapshot: ModelSnapshot) => boolean) => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const current = await model();
      if (predicate(current)) return current;
      await Bun.sleep(30);
    }
    throw new Error(`Model did not settle during ${phase}`);
  };
  const point = async (id: string, x: number, y: number) =>
    node(id).evaluate(
      (element, p) => {
        const matrix = (element as SVGGraphicsElement).getScreenCTM();
        if (!matrix) throw new Error("No node transform");
        const transformed = new DOMPoint(p.x, p.y).matrixTransform(matrix);
        return { x: transformed.x, y: transformed.y };
      },
      { x, y },
    );
  const action = async (id: string, actionId: string) => {
    await ready();
    const p = await point(id, 12, 16);
    await ui.mouse.click(p.x, p.y, { button: "right" });
    const menu = ui.locator("#canvas-context-menu");
    await menu.waitFor({ state: "visible" });
    await menu.locator(`[data-action-id="${actionId}"]`).click();
  };

  await ui.goto(`${app.url}/?model=${storage.id}&view=main`);
  await node("first").waitFor();
  await ready();
  await ui.locator("#zoom-fit").click();
  phase = "memory toggle and rendering";
  assert.equal(await node("first").locator("foreignObject").count(), 0);
  const cardAppearance = await appearance("first");
  await action("first", "embed-reference");
  await preview("first").locator("h1").waitFor();
  assert.equal(await node("first").getAttribute("data-embedded-kind"), "memory");
  assert.equal(await preview("first").getAttribute("data-state"), "ready");
  assert.equal(await preview("first").locator("h1").textContent(), "Memory evidence");
  assert.equal(await preview("first").locator("ul li").count(), 2);
  assert.match(
    (await preview("first").locator("pre code").textContent()) ?? "",
    /const answer = 42/,
  );
  assert.equal(await preview("first").locator("table tbody tr").count(), 1);
  assert.equal(await node("second").locator("foreignObject").count(), 0);
  assert.deepEqual(await appearance("first"), cardAppearance);
  const heading = await node("first").locator('[data-node-caption="title"]').boundingBox();
  const content = await preview("first").boundingBox();
  assert(
    heading && content && heading.y + heading.height <= content.y,
    "The original title stays in the upper header above embedded content",
  );
  const panelFill = await panelMatchesCanvas("first");
  const bodyInk = await preview("first").evaluate((element) => getComputedStyle(element).color);
  const panelLuminance = nodeLuminance(panelFill),
    textLuminance = nodeLuminance(bodyInk);
  assert(panelLuminance !== undefined && textLuminance !== undefined);
  assert(
    (Math.max(panelLuminance, textLuminance) + 0.05) /
      (Math.min(panelLuminance, textLuminance) + 0.05) >=
      4.5,
    "The memory body keeps readable contrast against its working-area panel",
  );
  assert.equal(await readFile(filename, "utf8"), sourceBytes);
  check(
    "memory toggle preserves shape, color, icon and upper title around a readable rounded working-area panel, preserving source bytes",
  );

  phase = "safe read-only content";
  await waitModel(
    (snapshot) => snapshot.document.views.main?.nodeHints?.first?.viewReferenceDisplay === "embed",
  );
  await ready();
  assert.equal(
    await preview("first")
      .locator("script, img, iframe, [contenteditable=true], a[href^='javascript:']")
      .count(),
    0,
  );
  assert.equal(
    await ui.evaluate(
      () =>
        (globalThis as typeof globalThis & { __memoryEmbedExecuted?: boolean })
          .__memoryEmbedExecuted,
    ),
    undefined,
  );
  assert.deepEqual(remoteRequests, []);
  const beforeClick = await model(),
    inside = await point("first", 150, 100);
  await ui.mouse.click(inside.x, inside.y);
  await ui.waitForFunction(() =>
    document.querySelector('[data-node-id="node:first"]')?.classList.contains("selected"),
  );
  const afterClick = await model();
  previewDiagnostics.push({
    phase,
    beforeRevision: beforeClick.document.revision,
    afterRevision: afterClick.document.revision,
    changedDocument: changedPaths(beforeClick.document, afterClick.document),
  });
  assert.equal(afterClick.checksum, beforeClick.checksum);
  check(
    "embedded HTML stays sanitized and noninteractive; clicks select only the outer node and remote images never load",
  );

  phase = "move and resize";
  const beforeMove = await model(),
    readsBeforeMove = sourceReads.length;
  const handle = await point("first", 12, 16);
  await ui.mouse.move(handle.x, handle.y);
  await ui.mouse.down();
  await ui.mouse.move(handle.x + 45, handle.y + 30, { steps: 8 });
  await ui.mouse.up();
  await waitModel((snapshot) => mainNode(snapshot, "first").x !== mainNode(beforeMove, "first").x);
  await ready();
  const beforeResize = await model();
  const resize = await node("first").locator('[data-kind="bottom-right"]').boundingBox();
  assert(resize);
  await ui.mouse.move(resize.x + resize.width / 2, resize.y + resize.height / 2);
  await ui.mouse.down();
  await ui.mouse.move(resize.x + resize.width / 2 + 60, resize.y + resize.height / 2 + 45, {
    steps: 8,
  });
  await ui.mouse.up();
  await waitModel(
    (snapshot) => mainNode(snapshot, "first").width > mainNode(beforeResize, "first").width,
  );
  await preview("first").locator("h1").waitFor();
  await panelMatchesCanvas("first");
  assert.equal(
    sourceReads.length,
    readsBeforeMove,
    "Geometry changes reuse the loaded Markdown body",
  );
  assert.equal(await readFile(filename, "utf8"), sourceBytes);
  check(
    "embedded memory moves and resizes through normal canvas gestures without duplicate source reads or source mutations",
  );

  phase = "reload and independent repeated occurrence";
  await ready();
  await ui.reload();
  await preview("first").locator("h1").waitFor();
  await ready();
  assert.equal(
    (await model()).document.views.main?.nodeHints?.first?.viewReferenceDisplay,
    "embed",
  );
  assert.equal(await node("second").locator("foreignObject").count(), 0);
  const readsBeforeRepeat = sourceReads.length;
  const beforeRepeat = await model();
  const retainedSurface = await preview("first").elementHandle();
  await action("second", "embed-reference");
  await preview("second").locator("h1").waitFor();
  await panelMatchesCanvas("second");
  const afterRepeat = await model();
  previewDiagnostics.push({
    phase,
    beforeVersion: embeddedContentRevision(beforeRepeat.document),
    afterVersion: embeddedContentRevision(afterRepeat.document),
    changedEntities: changedPaths(beforeRepeat.document.entities, afterRepeat.document.entities),
    changedRelationships: changedPaths(
      beforeRepeat.document.relationships,
      afterRepeat.document.relationships,
    ),
    changedFlexTypes: changedPaths(
      beforeRepeat.document.flexCardTypes,
      afterRepeat.document.flexCardTypes,
    ),
    retainedSurface: await retainedSurface?.evaluate((element) => element.isConnected),
    reads: sourceReads.map((read) => new URL(read).searchParams.get("version")),
  });
  assert.equal(
    embeddedContentRevision(afterRepeat.document),
    embeddedContentRevision(beforeRepeat.document),
    "A repeated occurrence display toggle leaves the semantic content version unchanged",
  );
  assert.deepEqual(afterRepeat.document.entities, beforeRepeat.document.entities);
  assert.deepEqual(afterRepeat.document.relationships, beforeRepeat.document.relationships);
  assert.equal(
    sourceReads.length,
    readsBeforeRepeat,
    "Repeated occurrences share the same source-body cache",
  );
  await action("first", "card-reference");
  await waitModel(
    (snapshot) => snapshot.document.views.main?.nodeHints?.first?.viewReferenceDisplay === "card",
  );
  await ui.waitForFunction(
    () => document.querySelector('[data-node-id="node:first"] foreignObject') === null,
  );
  assert.equal(await panel("first").count(), 0, "Collapsing a memory removes its content panel");
  await preview("second").locator("h1").waitFor();
  assert.deepEqual(await appearance("first"), cardAppearance);
  assert.equal(await readFile(filename, "utf8"), sourceBytes);
  check(
    "reload persists display mode; repeated references independently switch between embedded content and compact cards",
  );

  phase = "empty body";
  await action("empty", "embed-reference");
  await node("empty").locator('.embedded-memory-preview[data-state="ready"]').waitFor();
  assert.match((await preview("empty").textContent()) ?? "", /This memory has no Markdown content/);
  await panelMatchesCanvas("empty");
  check("an empty memory body keeps its rounded content panel and explicit empty preview state");

  phase = "view-reference panels and live working-area color";
  const referenceAppearance = await appearance("reference");
  assert.equal(
    await node("reference").locator('[data-node-caption="type"]').textContent(),
    "Opens Referenced detail",
    "A valid local view reference has its resolved destination caption in card mode",
  );
  const referenceBefore = structuredClone((await model()).document.entities[referenceId]);
  const readsBeforeReference = sourceReads.length;
  await action("reference", "embed-reference");
  await node("reference").locator("image").waitFor();
  assert.equal(
    await node("reference").locator('[data-node-caption="type"]').textContent(),
    "Opens Referenced detail",
    "The resolved view caption remains correct in embedded mode",
  );
  assert.doesNotMatch((await node("reference").textContent()) ?? "", /View unavailable/);
  await panelMatchesCanvas("reference");
  assert.deepEqual(await appearance("reference"), referenceAppearance);
  assert.equal(await node("reference").getAttribute("data-embedded-kind"), "view");
  await action("cycle", "embed-reference");
  await panel("cycle").waitFor();
  await panelMatchesCanvas("cycle");
  assert.equal(await node("cycle").locator("image").count(), 0);
  assert.match((await node("cycle").textContent()) ?? "", /This view references itself/);
  const previousCanvasToken = await ui.evaluate(() => {
    const previous = document.documentElement.style.getPropertyValue("--canvas-background");
    document.documentElement.style.setProperty("--canvas-background", "#e7edf5");
    return previous;
  });
  try {
    for (const id of ["second", "empty", "reference", "cycle"]) {
      assert.equal(
        await panelMatchesCanvas(id),
        "rgb(231, 237, 245)",
        "Existing panels react to the live canvas color token",
      );
    }
  } finally {
    await ui.evaluate((previous) => {
      if (previous) document.documentElement.style.setProperty("--canvas-background", previous);
      else document.documentElement.style.removeProperty("--canvas-background");
    }, previousCanvasToken);
  }
  await action("reference", "card-reference");
  await ui.waitForFunction(
    () => document.querySelector('[data-node-id="node:reference"] [data-embed-panel]') === null,
  );
  assert.equal(await node("reference").locator("image").count(), 0);
  assert.deepEqual(await appearance("reference"), referenceAppearance);
  assert.deepEqual((await model()).document.entities[referenceId], referenceBefore);
  assert.equal(
    sourceReads.length,
    readsBeforeReference,
    "View panels and live color changes reuse the existing memory read",
  );
  assert.equal(await readFile(filename, "utf8"), sourceBytes);
  check(
    "valid view references retain their resolved caption; previews and fallback states use rounded working-area panels, react to canvas colors and collapse without memory rereads or source writes",
  );

  phase = "source refresh";
  const source = await repository.getSource(storage.id, "memory", "embed-memory");
  await repository.updateSource(storage.id, "memory", "embed-memory", {
    object: source.object,
    expectedChecksum: source.checksum,
    body: markdown.replace("Memory evidence", "Updated evidence"),
  });
  await ui.waitForFunction(
    () =>
      document.querySelector('[data-node-id="node:second"] .studio-markdown h1')?.textContent ===
      "Updated evidence",
  );
  assert.notEqual(
    (await repository.getSource(storage.id, "memory", "embed-memory")).checksum,
    source.checksum,
  );
  check(
    "source checksum changes refresh the rendered content without toggling or reloading the view",
  );

  // The normal preview must be CSP-clean. Exercise a hostile raw HTML attribute
  // separately: Chromium may block its compilation while DOMPurify parses a
  // detached document, before the attribute is stripped from the returned DOM.
  assert.deepEqual(violations, []);
  phase = "hostile raw HTML";
  const updatedSource = await repository.getSource(storage.id, "memory", "embed-memory");
  await repository.updateSource(storage.id, "memory", "embed-memory", {
    object: updatedSource.object,
    expectedChecksum: updatedSource.checksum,
    body: `${markdown.replace("Memory evidence", "Sanitized evidence")}\n<img src="https://memory-embed.invalid/raw.png" onerror="window.__memoryEmbedExecuted=true">`,
  });
  await ui.waitForFunction(
    () =>
      document.querySelector('[data-node-id="node:second"] .studio-markdown h1')?.textContent ===
      "Sanitized evidence",
  );
  await ui.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))),
      ),
  );
  const hostileViolations = await ui.evaluate(
    () => (globalThis as typeof globalThis & { __memoryEmbedCsp: CspViolation[] }).__memoryEmbedCsp,
  );
  for (const violation of hostileViolations) {
    assert.equal(violation.effectiveDirective, "script-src-attr");
    assert.equal(violation.blockedURI, "inline");
    assert.equal(violation.disposition, "enforce");
    assert.equal(violation.sourceFile, `${app.url}/assets/main.js`);
  }
  for (const violation of violations as Array<{
    realm: string;
    directive: string;
    blockedURI: string;
  }>) {
    assert.equal(violation.realm, "document");
    assert.equal(violation.directive, "script-src-attr");
    assert.equal(violation.blockedURI, "inline");
  }
  assert.equal(
    await preview("second")
      .locator("script, img, iframe, [onerror], [onclick], a[href^='javascript:']")
      .count(),
    0,
  );
  assert.equal(
    await ui.evaluate(
      () =>
        (globalThis as typeof globalThis & { __memoryEmbedExecuted?: boolean })
          .__memoryEmbedExecuted,
    ),
    undefined,
  );
  assert.deepEqual(remoteRequests, []);
  check(
    "normal content stays CSP-clean; hostile raw HTML is removed, with only enforced inline-handler blocks during detached parsing and no execution or requests",
  );

  phase = "cleanup";
  await ready();
  const readsBeforeFinalPreview = sourceReads.length;
  await action("reference", "embed-reference");
  await node("reference").locator("image").waitFor();
  await panelMatchesCanvas("reference");
  assert.equal(sourceReads.length, readsBeforeFinalPreview);
  await ui.keyboard.press("Escape");
  await ui.locator("#zoom-fit").click();
  await ui.waitForFunction(() => {
    const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
    return (
      canvas &&
      ["first", "second", "empty", "reference", "cycle"].every((id) => {
        const bounds = document
          .querySelector(`[data-node-id="node:${id}"] .node-shell`)
          ?.getBoundingClientRect();
        return (
          bounds &&
          bounds.x >= canvas.x &&
          bounds.y >= canvas.y &&
          bounds.right <= canvas.right &&
          bounds.bottom <= canvas.bottom
        );
      })
    );
  });
  await ui.mouse.move(260, 100);
  await ui.screenshot({ path: path.join(artifacts, "memory-embed.png"), fullPage: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(remoteRequests, []);
  await writeFile(
    path.join(artifacts, "result.json"),
    JSON.stringify(
      {
        checks,
        sourceReads: sourceReads.length,
        errors,
        violations,
        hostileViolations,
        previewDiagnostics,
      },
      null,
      2,
    ),
  );
  process.stdout.write(`Memory embed smoke passed (${checks.length} checks).\n`);
} catch (error) {
  if (page) {
    await page
      .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
      .catch(() => undefined);
    await writeFile(path.join(artifacts, "failure.html"), await page.content()).catch(
      () => undefined,
    );
  }
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      { phase, checks, errors, violations, previewDiagnostics, error: String(error) },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await native.close();
}
