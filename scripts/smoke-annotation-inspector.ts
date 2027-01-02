/** Build first; CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-annotation-inspector.ts. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type ElementHandle, type Page } from "playwright-core";
import type { ChangeSet, ModelSnapshot, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a working Chromium executable.");
const artifacts = path.join(repository, ".tmp/annotation-inspector");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "annotation-inspector-"));
const modelId = "annotation-inspector-review";
const original = "## Plan\n\nA **bold** note with _emphasis_.\n\n- Reviewed\n- Next step\n";
const checks: string[] = [],
  errors: string[] = [],
  cspViolations: unknown[] = [];
const posts: ChangeSet[] = [];
let phase = "fixture";
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
const check = (label: string) => {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
};
async function until(predicate: () => Promise<boolean>, message: string, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  do {
    if (await predicate()) return;
    await Bun.sleep(60);
  } while (Date.now() < deadline);
  throw new Error(`${phase}: ${message}`);
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let seeded = await service.createModel({
    id: modelId,
    name: "Annotation Markdown",
    profileId: "universal",
  });
  const annotation = service
    .getModelProfile(seeded.document)
    .nodeTypes.find((type) => type.special === "annotation");
  assert(annotation, "The model profile exposes the annotation node type.");
  const operations: Operation[] = seeded.document.views.main
    ? []
    : [{ kind: "createView", viewId: "main", name: "Notes", viewTypeId: "general" }];
  for (const [id, x, text] of [
    ["a", 0, original],
    ["b", 430, "Second annotation."],
  ] as const) {
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: annotation.id,
          label: `Note ${id.toUpperCase()}`,
          properties: { text },
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        includeRelations: false,
        occurrence: { id, entityId: id, x, y: 0, width: 340, height: 260 },
      },
    );
  }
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
  page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  const ui = page;
  ui.setDefaultTimeout(30_000);
  ui.on("pageerror", (error) => errors.push(`[${phase}] ${error.message}`));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(`[${phase}] ${message.text()}`);
  });
  // Standalone annotation fixtures deliberately have no agent host.
  await ui.route("**/api/agent/config", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ enabled: false }),
    }),
  );
  await observeContentSecurityPolicy(ui, cspViolations);
  await ui.route(`**/api/models/${modelId}/changes`, async (route) => {
    if (route.request().method() === "POST")
      posts.push(route.request().postDataJSON() as ChangeSet);
    return route.continue();
  });
  const model = () => service.getModel(modelId);
  const frames = () =>
    ui.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const saved = async () => {
    await ui.locator('#canvas-wrap:not([aria-busy="true"])').waitFor();
    await ui.locator('#save-state[data-saving="false"]').waitFor({ state: "attached" });
    const revision = (await model()).document.revision;
    await ui.waitForFunction(
      (value) => document.getElementById("revision")?.textContent === `Revision ${value}`,
      revision,
    );
    await frames();
  };
  const editor = () => ui.locator("#inspector-content .inspector-markdown-editor");
  const rich = () => editor().locator('[contenteditable="true"]');
  const source = () => ui.locator("#entity-property-text");
  const expectNote = async (id: string, text: string) => {
    await until(
      async () => (await model()).document.entities[id]?.properties.text === text,
      `Annotation ${id} did not persist its expected Markdown.`,
    );
    await saved();
    await ui.locator('.inspector-form[data-autosave-state="saved"]').waitFor();
  };
  const chooseNode = async (id: string) => {
    await ui.locator("#zoom-fit").click();
    await frames();
    await ui.locator(`#canvas-host [data-node-id="node:${id}"]`).click();
    if ((await ui.locator("#toggle-inspector").getAttribute("aria-expanded")) !== "true")
      await ui.locator("#toggle-inspector").click();
    const label = (await model()).document.entities[id]?.label;
    assert(label);
    await ui.waitForFunction(
      (value) => document.querySelector<HTMLTextAreaElement>("#entity-label")?.value === value,
      label,
    );
    await editor().locator('[data-markdown-mode-button="visual"][aria-selected="true"]').waitFor();
    await rich().waitFor();
  };
  const replaceRichText = async (value: string) => {
    await rich().focus();
    await ui.keyboard.press("Control+a");
    await ui.keyboard.insertText(value);
    // Replacing a document retains its first block type; make this test edit a paragraph.
    await ui.keyboard.press("Control+Alt+0");
    await ui.waitForFunction(
      (text) =>
        document.querySelector<HTMLTextAreaElement>("#entity-property-text")?.value === text,
      value,
    );
  };
  const setRange = async (start: number, end: number) =>
    rich().evaluate(
      (element, selection) => {
        const text = element.querySelector("p")?.firstChild;
        if (!text || text.nodeType !== Node.TEXT_NODE)
          throw new Error("A plain paragraph is required for the caret assertion.");
        const range = document.createRange();
        range.setStart(text, selection.start);
        range.setEnd(text, selection.end);
        const current = window.getSelection();
        current?.removeAllRanges();
        current?.addRange(range);
      },
      { start, end },
    );
  const assertRetained = async (
    handle: ElementHandle<HTMLElement | SVGElement>,
    start: number,
    end: number,
  ) => {
    assert.deepEqual(
      await handle.evaluate((element) => {
        const selection = window.getSelection();
        return {
          connected: element.isConnected,
          focused: document.activeElement === element,
          anchor: selection?.anchorOffset,
          focus: selection?.focusOffset,
          inside: !!selection?.anchorNode && element.contains(selection.anchorNode),
        };
      }),
      { connected: true, focused: true, anchor: start, focus: end, inside: true },
      "Acknowledgement retains the exact rich-editor element and selection.",
    );
  };

  await ui.goto(`${app.url}/?model=${modelId}&view=main`);
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await saved();
  await chooseNode("a");

  phase = "formatted canvas and lossless editor modes";
  const canvasNote = ui.locator('#canvas-host [data-node-id="node:a"] [data-annotation-markdown]');
  assert.equal(await canvasNote.locator("h2").textContent(), "Plan");
  assert.equal(await canvasNote.locator("strong").textContent(), "bold");
  assert.equal(await canvasNote.locator("em").textContent(), "emphasis");
  assert.equal(await canvasNote.locator("li").count(), 2);
  assert.equal(await editor().getAttribute("data-markdown-mode"), "visual");
  assert.equal(await source().inputValue(), original);
  const beforeModes = await model(),
    modePosts = posts.length;
  phase = "responsive Markdown toolbar";
  const toolbar = editor().getByRole("toolbar", { name: "Markdown formatting" });
  const more = toolbar.getByRole("button", { name: "More formatting" });
  const divider = ui.locator("#inspector-resizer");
  for (const key of ["Home", "End"]) {
    await divider.press(key);
    await frames();
    const controls = await editor()
      .locator("button:visible")
      .evaluateAll((buttons) =>
        buttons.map((button) => {
          const rect = button.getBoundingClientRect();
          return {
            label: button.getAttribute("aria-label"),
            iconOnly: !!button.querySelector('svg[aria-hidden="true"]') && !button.textContent,
            title: button.getAttribute("title"),
            center: rect.y + rect.height / 2,
            left: rect.left,
            right: rect.right,
          };
        }),
      );
    const box = await editor().boundingBox();
    assert(box);
    assert(controls.length >= 4);
    assert(
      controls.every((item) => item.iconOnly && item.label && item.title),
      "Named icons only",
    );
    assert.deepEqual(
      controls.slice(-3).map((item) => item.label),
      ["Visual", "Source", "Preview"],
    );
    const [first] = controls;
    assert(first, "Expected annotation toolbar controls");
    let previousRight = box.x;
    for (const item of controls) {
      assert(Math.abs(item.center - first.center) < 2, "One toolbar row");
      assert(item.left >= previousRight);
      previousRight = item.right;
    }
    const inset = box.x + box.width - previousRight;
    assert(inset >= 0 && inset <= 12, "Preview stays at the far right");
    await editor().screenshot({ path: path.join(artifacts, `toolbar-${key}.png`) });
    const bold = toolbar.getByRole("button", { name: "Bold", exact: true });
    await bold.press("ArrowRight");
    assert(
      await toolbar
        .getByRole("button", { name: "Italic" })
        .evaluate((b) => b === document.activeElement),
    );
    if (key === "Home") {
      await ui.keyboard.press("End");
      assert(await more.evaluate((b) => b === document.activeElement));
      await ui.keyboard.press("Enter");
      await toolbar.getByRole("button", { name: "Code block" }).waitFor();
      await editor().screenshot({ path: path.join(artifacts, "toolbar-expanded.png") });
      await ui.keyboard.press("Escape");
      assert(await more.evaluate((b) => b === document.activeElement));
      assert.equal(await more.getAttribute("aria-expanded"), "false");
    } else {
      assert.equal(controls.length, 13);
      assert(!(await more.isVisible()));
      await ui.keyboard.press("Tab");
      assert(
        await editor()
          .getByRole("tab", { name: "Visual" })
          .evaluate((b) => b === document.activeElement),
      );
    }
  }
  check(
    "Icon actions and mode tabs share one row; the narrow toolbar exposes overflow by keyboard",
  );
  phase = "lossless editor modes";
  await editor().getByRole("tab", { name: "Source", exact: true }).click();
  assert.equal(await source().inputValue(), original);
  await editor().getByRole("tab", { name: "Preview", exact: true }).click();
  assert(!(await toolbar.isVisible()), "Preview does not offer editing actions");
  assert.equal(await editor().locator(".studio-markdown-preview h2").textContent(), "Plan");
  await editor().getByRole("tab", { name: "Visual", exact: true }).click();
  await Bun.sleep(500);
  assert.deepEqual(await model(), beforeModes);
  assert.equal(
    posts.length,
    modePosts,
    "Opening Visual, Source and Preview must not create writes.",
  );
  assert.equal(
    await source().inputValue(),
    original,
    "Opening modes must retain exact Markdown syntax and trailing newline.",
  );
  check(
    "Canvas renders Markdown; the inspector starts in Visual and mode changes preserve unedited source without writes",
  );

  phase = "successive rich autosaves retain editor and caret";
  await replaceRichText("Checkpoint A");
  await expectNote("a", "Checkpoint A");
  const mounted = await rich().elementHandle();
  assert(mounted);
  // Separate user edits into distinct ProseMirror history groups.
  await Bun.sleep(600);
  await replaceRichText("Checkpoint B");
  await setRange(3, 8);
  await expectNote("a", "Checkpoint B");
  await assertRetained(mounted, 3, 8);
  await Bun.sleep(600);
  await replaceRichText("Checkpoint A");
  await setRange(2, 7);
  await expectNote("a", "Checkpoint A");
  await assertRetained(mounted, 2, 7);
  check(
    "Two confirmed A → B → A edits persist while retaining the same rich editor and its text selection",
  );

  phase = "rich undo history survives save acknowledgements";
  const undo = editor().getByRole("button", { name: "Undo", exact: true });
  assert(await undo.isEnabled(), "Rich Undo history must survive autosave acknowledgement.");
  await undo.click();
  await expectNote("a", "Checkpoint B");
  assert(
    await mounted.evaluate((element) => element.isConnected),
    "Rich Undo keeps the existing editor mounted.",
  );
  const redo = editor().getByRole("button", { name: "Redo", exact: true });
  assert(await redo.isEnabled());
  await redo.press("Enter");
  await expectNote("a", "Checkpoint A");
  assert(await redo.isDisabled());
  assert.equal(
    await toolbar.locator('button[tabindex="0"]:enabled:visible').count(),
    1,
    "Formatting stays keyboard accessible after the focused history action becomes disabled",
  );
  assert(await mounted.evaluate((element) => element.isConnected));
  check(
    "Rich Undo and Redo retain their history and persist the expected text across save acknowledgements",
  );

  phase = "remote untouched fields merge into a retained editor";
  await rich().focus();
  const beforeRemote = await model();
  const remote = await service.apply(modelId, {
    expectedRevision: beforeRemote.document.revision,
    expectedChecksum: beforeRemote.checksum,
    operations: [{ kind: "updateEntity", entityId: "a", label: "Remote annotation label" }],
  });
  await ui.waitForFunction(
    (revision) => document.getElementById("revision")?.textContent === `Revision ${revision}`,
    remote.document.revision,
  );
  await frames();
  assert(
    await mounted.evaluate((element) => element.isConnected),
    "A remote label update retains the focused Markdown editor.",
  );
  await replaceRichText("Local note after remote label");
  await expectNote("a", "Local note after remote label");
  assert.equal(
    (await model()).document.entities.a?.label,
    "Remote annotation label",
    "Editing the note must not overwrite an untouched remote label with the stale inspector control.",
  );
  await ui.locator("#entity-label").click();
  await ui.waitForFunction(
    () =>
      document.querySelector<HTMLTextAreaElement>("#entity-label")?.value ===
      "Remote annotation label",
  );
  check(
    "A local note edit preserves a concurrent remote label, and leaving the editor reconciles the visible label",
  );

  phase = "selection switch flushes only the outgoing annotation";
  await chooseNode("a");
  await replaceRichText("First annotation before switching");
  await ui.locator('#canvas-host [data-node-id="node:b"]').click();
  await ui.waitForFunction(
    () => document.querySelector<HTMLTextAreaElement>("#entity-label")?.value === "Note B",
  );
  await rich().waitFor();
  assert.equal(await source().inputValue(), "Second annotation.");
  await replaceRichText("Second annotation after switching");
  await expectNote("b", "Second annotation after switching");
  assert.equal(
    (await model()).document.entities.a?.properties.text,
    "First annotation before switching",
  );
  assert.equal(await source().inputValue(), "Second annotation after switching");
  check(
    "Selection changes flush the outgoing annotation and keep the next annotation's draft separate",
  );

  phase = "reload confirms persisted Markdown";
  const completed: ModelSnapshot = await model();
  await ui.reload();
  await ui.locator('#canvas-host [data-node-id="node:b"]').waitFor();
  await saved();
  await chooseNode("b");
  assert.equal(await source().inputValue(), "Second annotation after switching");
  assert.deepEqual(await model(), completed);
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await ui.screenshot({ path: path.join(artifacts, "annotation-inspector.png"), fullPage: true });
  await Promise.all(
    ["failure.json", "failure.png"].map((name) => rm(path.join(artifacts, name), { force: true })),
  );
  await writeFile(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, checks, writes: posts.length, errors, cspViolations }, null, 2),
  );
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
        checks,
        posts,
        errors,
        cspViolations,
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
