/** CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-annotation-markdown.ts */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dir, "..");
const artifacts = path.join(root, ".tmp/annotation-markdown");
await mkdir(artifacts, { recursive: true });
const modulePath = (name: string) => JSON.stringify(path.join(root, "src/diagrams/client", name));
const entry = path.join(artifacts, "fixture.ts");
await writeFile(
  entry,
  `
import 'reflect-metadata';
import {GGraph, svg} from '@eclipse-glsp/client';
import {init, attributesModule, classModule, propsModule, styleModule} from 'snabbdom';
import {WorkspaceNode, WorkspaceNodeView} from ${modulePath("profile-views.ts")};
import {markdownEditor} from ${modulePath("markdown-ui.ts")};
import {captureRenderedSvg} from ${modulePath("rendered-svg-export.ts")};
const patch = init([attributesModule, classModule, propsModule, styleModule]);
const graph = new GGraph(); graph.id = 'graph'; graph.zoom = 1;
const node = new WorkspaceNode(); node.id = 'node:annotation'; node.type = 'node:annotation'; graph.add(node);
const view = new WorkspaceNodeView();
let vnode = document.getElementById('canvas');
let renders = 0;
const render = (body, width = 440, height = 280, label = 'Shared note') => {
  node.size = {width, height};
  node.args = {label, annotationText: body, special: 'annotation', shape: 'document',
    fill: '#fff6d8', color: '#8d6b22', entityId: 'annotation', occurrenceId: 'annotation'};
  vnode = patch(vnode, svg('svg', {id: 'canvas', width: 520, height: 330},
    svg('g', {}, view.render(node, {renderChildren: () => []}))));
  renders++;
};
render('# Evidence\\n\\n**Bold** and *italic* with \`code\`.\\n\\n- One\\n- Two\\n\\n- [x] Verified');
const source = document.createElement('textarea');
const initial = 'Heading\\n=======\\n\\nA __bold__ paragraph.\\n\\n';
source.value = initial;
const editor = markdownEditor(source, 'Annotation note');
const form = document.getElementById('editor'); form.append(editor.element);
let inputs = 0; form.addEventListener('input', () => inputs++);
Object.assign(window, {annotationTest: {render, initial, source: () => source.value, inputs: () => inputs,
  replaceSource(value) {source.value = value; editor.refresh();},
  capture() {return new XMLSerializer().serializeToString(captureRenderedSvg(document.querySelector('svg'), {nodeIds: ['annotation'], edgeIds: []}));},
  destroy() {editor.destroy();}, renders: () => renders}});
`,
);
const build = await Bun.build({
  entrypoints: [entry],
  outdir: artifacts,
  target: "browser",
  plugins: [
    {
      name: "glsp-status-overlay-css",
      setup(build) {
        build.onLoad(
          { filter: /@eclipse-glsp[\\/]client[\\/]css[\\/]status-overlay\.css$/ },
          async ({ path: filename }) => ({
            // Match the production build's fix for GLSP's invalid empty var().
            contents: (await readFile(filename, "utf8")).replace(/color:\s*var\(\);/, ""),
            loader: "css",
          }),
        );
      },
    },
  ],
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const html =
  '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"></head>' +
  '<body style="font-family:system-ui;display:flex;gap:20px"><div id="canvas"></div><form id="editor" style="width:360px"></form>' +
  '<script type="module" src="/fixture.js"></script></body></html>';
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (pathname === "/fixture.js" || pathname === "/fixture.css")
      return new Response(Bun.file(path.join(artifacts, pathname.slice(1))));
    return new Response("Not found", { status: 404 });
  },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
const errors: string[] = [];
const requests: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (request) => {
  if (new URL(request.url()).origin !== server.url.origin) requests.push(request.url());
});
type Fixture = {
  render(body: string, width?: number, height?: number, label?: string): void;
  initial: string;
  source(): string;
  inputs(): number;
  replaceSource(value: string): void;
  capture(): string;
  destroy(): void;
};
const check = (message: string) => process.stdout.write(`PASS ${message}\n`);
try {
  await page.goto(server.url.href);
  const note = page.locator("[data-annotation-markdown]");
  await note.locator("h1").waitFor();
  assert.equal(await note.locator("h1").textContent(), "Evidence");
  assert.equal(await note.locator("strong").textContent(), "Bold");
  assert.equal(await note.locator("em").textContent(), "italic");
  assert.equal(await note.locator("code").textContent(), "code");
  assert.equal(await note.locator("li").count(), 3);
  assert.equal(await note.locator("input").isDisabled(), true);
  assert.equal(await note.getAttribute("pointer-events"), "none");
  check("default annotation cards render headings, emphasis, code, lists and tasks as Markdown");

  await page.evaluate(() => {
    const test = (window as unknown as { annotationTest: Fixture }).annotationTest;
    const body =
      "# Evidence\n\n**Bold** and *italic* with `code`.\n\n- One\n- Two\n\n- [x] Verified";
    const first = document.querySelector("[data-annotation-markdown] .studio-markdown");
    test.render(body, 300, 120);
    if (first !== document.querySelector("[data-annotation-markdown] .studio-markdown"))
      throw new Error("Resizing reparsed unchanged Markdown");
  });
  const geometry = await note.evaluate((element) => {
    const bounds = (element as unknown as SVGGraphicsElement).getBBox();
    return {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      overflow: getComputedStyle(element).overflow,
    };
  });
  assert(
    geometry.x >= 0 &&
      geometry.y >= 0 &&
      geometry.x + geometry.width <= 300 &&
      geometry.y + geometry.height <= 120,
  );
  assert.equal(geometry.overflow, "hidden");
  check("resizing reflows the existing Markdown within node bounds without reparsing it");

  await page.evaluate(() =>
    (window as unknown as { annotationTest: Fixture }).annotationTest.render(
      "# Changed\n\n<script>window.annotationExecuted = true</script>\n\n[Unsafe](javascript:alert(1)) [Safe](https://example.com)\n\n![Remote](https://example.com/tracker.png)\n\n- [ ] Pending",
    ),
  );
  assert.equal(await note.locator("h1").textContent(), "Changed");
  assert.equal(await note.locator("script, img, iframe").count(), 0);
  assert.equal(await note.locator('a[href^="javascript:"]').count(), 0);
  assert.equal(await note.locator('a:not([tabindex="-1"]), input:not([tabindex="-1"])').count(), 0);
  assert.equal(await page.evaluate(() => "annotationExecuted" in window), false);
  assert.deepEqual(requests, []);
  check("content updates are sanitized, load no remote images, and add no canvas tab stops");

  const exported = await page.evaluate(() =>
    (window as unknown as { annotationTest: Fixture }).annotationTest.capture(),
  );
  assert.match(exported, /foreignObject/);
  assert.match(exported, /Changed/);
  assert.match(exported, /http:\/\/www\.w3\.org\/1999\/xhtml/);
  const unsafeExport = await page.evaluate((value) => {
    const document = new DOMParser().parseFromString(value, "image/svg+xml");
    return !!document.querySelector('parsererror, script, img, iframe, a[href^="javascript:"]');
  }, exported);
  assert.equal(unsafeExport, false);
  check("rendered SVG export retains formatted, styled and sanitized annotation content");

  await page.evaluate(() =>
    (window as unknown as { annotationTest: Fixture }).annotationTest.render(
      "",
      200,
      100,
      "Empty note",
    ),
  );
  assert.equal(await note.count(), 0);
  assert.equal(await page.locator("#canvas .node-caption").textContent(), "Empty note");
  await page.evaluate(() =>
    (window as unknown as { annotationTest: Fixture }).annotationTest.render(
      "## Restored\n\nA **new** note",
    ),
  );
  assert.equal(await note.locator("h2").textContent(), "Restored");
  assert.equal(await note.locator("strong").textContent(), "new");
  check("clearing and restoring note text preserves the title and replaces stale rendered content");

  const visual = page.locator(".studio-markdown-visual .tiptap");
  await visual.waitFor({ state: "visible" });
  const unchanged = await page.evaluate(() => {
    const test = (window as unknown as { annotationTest: Fixture }).annotationTest;
    return { source: test.source(), original: test.initial, inputs: test.inputs() };
  });
  assert.equal(unchanged.source, unchanged.original);
  assert.equal(unchanged.inputs, 0);
  await page.getByRole("tab", { name: "Preview", exact: true }).click();
  await page.getByRole("tab", { name: "Source", exact: true }).click();
  assert.equal(await page.locator("textarea").inputValue(), unchanged.original);
  await page.getByRole("tab", { name: "Visual", exact: true }).click();
  await page.waitForFunction(() => document.activeElement?.classList.contains("tiptap"));
  await visual.press("ControlOrMeta+A");
  await page.keyboard.insertText("Rewritten annotation");
  const edited = await page.evaluate(() =>
    (window as unknown as { annotationTest: Fixture }).annotationTest.source(),
  );
  assert.match(edited, /^(?:# )?Rewritten annotation$/);
  assert(
    (await page.evaluate(() =>
      (window as unknown as { annotationTest: Fixture }).annotationTest.inputs(),
    )) > 0,
  );
  check(
    "visual annotation editing preserves untouched source and emits Markdown input for autosave",
  );

  const format = page.getByRole("toolbar", { name: "Markdown formatting" });
  await visual.press("ControlOrMeta+A");
  const bold = format.getByRole("button", { name: "Bold", exact: true });
  await bold.click();
  assert.equal(await bold.getAttribute("aria-pressed"), "true");
  assert.equal(await visual.locator("strong").textContent(), "Rewritten annotation");
  await page.getByRole("tab", { name: "Source", exact: true }).click();
  const source = page.locator("textarea");
  assert.match(await source.inputValue(), /\*\*Rewritten annotation\*\*/);
  await page.locator("#editor").evaluate((form) => {
    form.style.width = "190px";
  });
  await source.selectText();
  const more = format.getByRole("button", { name: "More formatting" });
  await more.click();
  const quote = format.getByRole("button", { name: "Block quote", exact: true });
  assert(await format.getByRole("button", { name: "Undo" }).isDisabled());
  await quote.click();
  assert.match(await source.inputValue(), /^\n> (?:# )?\*\*Rewritten annotation\*\*\n$/);
  assert(await source.evaluate((target) => target === document.activeElement));
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  check("Visual and overflow formatting preserve selections and return focus to the editor");
  await page.locator("#editor").evaluate((form) => {
    form.style.width = "360px";
  });

  const unsupported = "<!-- keep this authored comment -->\n\n# Exact source";
  await page.evaluate(
    (value) =>
      (window as unknown as { annotationTest: Fixture }).annotationTest.replaceSource(value),
    unsupported,
  );
  assert.equal(await page.getByRole("tab", { name: "Visual", exact: true }).isDisabled(), true);
  assert.equal(await page.locator("textarea").inputValue(), unsupported);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(artifacts, "annotation-markdown.png"), fullPage: true });
  check("unsupported Markdown stays intact in Source mode without browser errors");
} finally {
  await page
    .evaluate(() => (window as unknown as { annotationTest?: Fixture }).annotationTest?.destroy())
    .catch(() => undefined);
  await browser.close();
  server.stop(true);
}
