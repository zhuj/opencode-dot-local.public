/** Browser behavior checks for shared identity, statement editing and evidence inspection. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type { ModelDocument, Operation } from "#diagram/contracts.js";
import { startServer } from "#diagram/server/api.js";

const root = path.resolve(import.meta.dir, ".."),
  artifacts = path.join(root, ".tmp/semantic-editor");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "semantic-editor-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/tmp/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(20000);
const errors: string[] = [];
const checks: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let pickerServer: ReturnType<typeof Bun.serve> | undefined;
const check = (message: string) => {
  checks.push(message);
  process.stdout.write(`PASS ${message}\n`);
};
function fixtureView(document: ModelDocument, id = "main") {
  const view = document.views[id];
  assert(view, `Missing fixture view ${id}`);
  return view;
}
function fixtureRelationship(document: ModelDocument) {
  const relationship = document.relationships.r;
  assert(relationship, "Missing fixture relationship r");
  return relationship;
}
async function until(test: () => Promise<boolean>, message: string) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await test()) return;
    await Bun.sleep(50);
  }
  throw new Error(message);
}
async function clickEdge(ui: Page, id = "r1") {
  await ui.locator("#zoom-fit").click();
  const location = await ui
    .locator(`[data-edge-id="edge:${id}"] path.link-hit`)
    .evaluate((element) => {
      const shape = element as SVGPathElement,
        point = shape.getPointAtLength(shape.getTotalLength() * 0.45),
        matrix = shape.getScreenCTM();
      if (!matrix) throw new Error("Missing edge transformation");
      const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix);
      return { x: screen.x, y: screen.y };
    });
  await ui.mouse.click(location.x, location.y);
  if ((await ui.locator("#toggle-inspector").getAttribute("aria-expanded")) !== "true")
    await ui.locator("#toggle-inspector").click();
  await ui.locator("#relationship-source").waitFor();
}

try {
  const entry = path.join(artifacts, "picker.ts");
  await Bun.write(
    entry,
    'export {pickIdentity} from "../../src/diagrams/client/identity-picker.ts";\nexport {identityPage} from "../../src/diagrams/client/identity-picker-model.ts";\nexport {SourceForm} from "../../src/diagrams/client/source-form.ts";\nimport "../../src/diagrams/client/style.css";\n',
  );
  const build = await Bun.build({
    entrypoints: [entry],
    outdir: artifacts,
    target: "browser",
    format: "esm",
  });
  assert(build.success, String(build.logs));
  const html = `<!doctype html><html><head><link rel="stylesheet" href="/picker.css"><link rel="icon" href="data:,"></head><body>
    <dialog id="parent"><button id="choose">Choose</button><form id="source-form"></form></dialog>
    <script type="module">
      import {pickIdentity,identityPage,SourceForm} from '/picker.js';
      const choices=Array.from({length:310},(_,index)=>({id:'id-'+index,label:'Shared label',type:index%2?'Task':'Memory',owner:'Workspace'}));
      window.requests=[]; window.pickerResult=null;
      const provider=async request=>{window.requests.push({query:request.query,offset:request.offset});return identityPage(choices,request.query,request.offset,request.limit);};
      document.getElementById('choose').onclick=async()=>{window.pickerResult=await pickIdentity({title:'Existing object',provider,trigger:document.getElementById('choose')});};
      const schema={type:'object',properties:{relations:{type:'object',properties:{dependencies:{type:'array',items:{type:'string'}}}}},'x-studio':{targets:{'relations.dependencies':{type:'task',cardinality:'many',ids:['id-0'],truncated:true}}}};
      window.sourceForm=new SourceForm(schema,{relations:{dependencies:['legacy-id']}},undefined,false,()=>provider);
      document.getElementById('source-form').append(window.sourceForm.fields,window.sourceForm.advanced);
      document.getElementById('parent').showModal();window.ready=true;
    </script></body></html>`;
  pickerServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/")
        return new Response(html, { headers: { "Content-Type": "text/html" } });
      if (["/picker.js", "/picker.css"].includes(url.pathname))
        return new Response(Bun.file(path.join(artifacts, url.pathname.slice(1))));
      return new Response("Not found", { status: 404 });
    },
  });
  await page.goto(pickerServer.url.href);
  await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
  await page.locator("#choose").click();
  await page.locator(".identity-picker-row").first().waitFor();
  assert.equal(await page.locator(".identity-picker-row").count(), 30);
  assert.match(
    (await page.locator(".identity-picker-row").first().textContent()) ?? "",
    /Shared label.*Memory.*Workspace.*id-0/s,
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector(".identity-picker-pages span")?.textContent === "31–60 of 310",
  );
  await page.getByRole("searchbox", { name: "Search existing object" }).fill("id-309");
  await page.waitForFunction(
    () => document.querySelector(".identity-picker-pages span")?.textContent === "1–1 of 1",
  );
  assert.equal(
    await page.evaluate(() => (window as unknown as { pickerResult: unknown }).pickerResult),
    null,
    "Search must not choose an identity.",
  );
  await page.locator(".identity-picker-row input").check();
  await page.getByRole("button", { name: "Use selection", exact: true }).click();
  assert.equal(
    await page.evaluate(
      () => (window as unknown as { pickerResult: { id: string }[] }).pickerResult[0]?.id,
    ),
    "id-309",
  );
  check(
    "Paginated picker distinguishes identical labels and finds an identity beyond the first 300 records",
  );
  await page.locator("#choose").click();
  await page.keyboard.press("Escape");
  assert.equal(
    await page.locator("#parent").evaluate((element) => (element as HTMLDialogElement).open),
    true,
  );
  assert.equal(
    await page.locator("#choose").evaluate((element) => element === document.activeElement),
    true,
  );
  check("Cancel preserves the parent dialog and restores keyboard focus");
  await page.getByRole("button", { name: "Choose linked objects…" }).click();
  await page.locator(".identity-picker input[type=search]").fill("id-309");
  await page.waitForFunction(
    () => document.querySelector(".identity-picker-pages span")?.textContent === "1–1 of 1",
  );
  await page.locator(".identity-picker-row input").check();
  await page.getByRole("button", { name: "Use selection (2)" }).click();
  assert.deepEqual(
    await page.evaluate(() =>
      (window as unknown as { sourceForm: { parse(): unknown } }).sourceForm.parse(),
    ),
    { relations: { dependencies: ["legacy-id", "id-309"] } },
  );
  check(
    "Truncated source-reference form searches all records and preserves an existing unresolved identity",
  );

  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(root, "dist/editor"),
  });
  const service = app.service,
    modelId = "semantic-editor";
  let base = await service.createModel({
    id: modelId,
    name: "Semantic editor",
    profileId: "archimate4",
  });
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: { id: "a", type: "businessActor", label: "Shared name", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "b", type: "businessActor", label: "Shared name", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "c", type: "businessActor", label: "Other actor", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "r",
        type: "association",
        sourceId: "a",
        targetId: "b",
        label: "Relationship",
        properties: {},
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "a1", entityId: "a", x: 0, y: 0, width: 160, height: 80 },
      includeRelations: false,
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "a2", entityId: "a", x: 0, y: 240, width: 160, height: 80 },
      includeRelations: false,
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "b1", entityId: "b", x: 420, y: 0, width: 160, height: 80 },
      includeRelations: false,
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "c1", entityId: "c", x: 840, y: 0, width: 160, height: 80 },
      includeRelations: false,
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "r1",
        relationshipId: "r",
        sourceOccurrenceId: "a1",
        targetOccurrenceId: "b1",
      },
    },
    { kind: "cloneView", sourceViewId: "main", viewId: "other", name: "Other view" },
  ];
  base = await service.apply(modelId, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
  const originalOtherEdge = Object.values(fixtureView(base.document, "other").edges).find(
    (edge) => edge.relationshipId === "r",
  );
  assert(originalOtherEdge, "Missing copied fixture relationship occurrence");
  const model = () => service.getModel(modelId);
  await page.goto(`${app.url}/?model=${modelId}&view=main`);
  await page.locator('[data-node-id="node:a1"]').waitFor();
  const beforePurpose = await model();
  await page.locator("#new-view").click();
  await page
    .locator("#view-purpose-choices")
    .getByRole("button", { name: "Explore dependencies" })
    .click();
  assert(
    await page.locator("#view-preset").inputValue(),
    "A purpose must select an existing type.",
  );
  await page.locator("#cancel-view").click();
  assert.equal(
    (await model()).checksum,
    beforePurpose.checksum,
    "Choosing or cancelling a purpose must not write a view.",
  );
  await page.locator("#view-menu > summary").click();
  await page.locator("#view-details-settings > summary").click();
  await page.locator("#view-visibility").click();
  const visibility = page.getByRole("dialog", { name: "Why an object is visible" });
  for (const axis of [
    "Membership",
    "View type",
    "Representation",
    "Temporary filter",
    "Notation and detail",
    "Layout",
  ]) {
    assert(await visibility.getByText(axis, { exact: true }).count());
  }
  await visibility.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("#view-menu > summary").click();
  check(
    "Purpose choices reuse registered types without writes, and visibility explains all six independent axes",
  );
  await clickEdge(page);
  assert.deepEqual(
    await page
      .locator("#inspector-content [data-inspector-section]")
      .evaluateAll((elements) =>
        elements.map((element) => (element as HTMLElement).dataset.inspectorSection),
      ),
    ["Statement", "In this view", "Evidence & history"],
  );
  assert.equal(
    await page.locator("#relationship-source option").count(),
    3,
    "Shared endpoint list deduplicates occurrences.",
  );
  const sourceNames = await page.locator("#relationship-source option").allTextContents();
  assert(sourceNames.some((value) => value.includes("Shared name") && /· a$/.test(value)));
  assert(sourceNames.some((value) => value.includes("Shared name") && /· b$/.test(value)));
  await page.getByRole("button", { name: "Attach source to another occurrence…" }).click();
  assert.equal(await page.locator(".identity-picker-row").count(), 2);
  await page.locator('.identity-picker-row input[value="a2"]').check();
  await page.getByRole("button", { name: "Use selection", exact: true }).click();
  await until(
    async () => fixtureView((await model()).document).edges.r1?.sourceOccurrenceId === "a2",
    "Local endpoint attachment was not saved",
  );
  assert.equal(fixtureRelationship((await model()).document).sourceId, "a");
  assert.equal(
    fixtureView((await model()).document, "other").edges[originalOtherEdge.id]?.sourceOccurrenceId,
    originalOtherEdge.sourceOccurrenceId,
  );
  check("Inspector separates shared endpoint identity from view-local occurrence attachment");

  await page.getByRole("button", { name: "Edit conditions & evidence…" }).click();
  const editor = page.locator(".assertion-editor");
  await editor.waitFor();
  await editor.getByLabel("Origin", { exact: true }).selectOption("authored");
  await editor.getByLabel("Review state", { exact: true }).selectOption("proposed");
  await editor.getByLabel("Valid from (date or timestamp)").fill("01.01.2026");
  await editor.getByLabel("Valid until (date or timestamp)").fill("31.12.2026");
  await editor.getByRole("button", { name: "Add condition" }).click();
  await editor.getByLabel("Condition predicate").fill("example:environment");
  await editor.getByLabel("Value", { exact: true }).fill("Production");
  await editor.getByRole("button", { name: "Add evidence source" }).click();
  await editor.getByLabel("Source reference or URL").fill("https://example.test/architecture");
  await editor.getByLabel("Locator (page, passage or section)").fill("Section 3");
  await editor.getByRole("button", { name: "Save statement metadata" }).click();
  await editor.waitFor({ state: "detached" });
  await until(
    async () =>
      fixtureRelationship((await model()).document).assertion?.evidence?.[0]?.locator ===
      "Section 3",
    "Statement metadata was not persisted",
  );
  assert.equal(
    fixtureRelationship((await model()).document).assertion?.qualifiers?.[0]?.value.kind,
    "literal",
  );
  await page.locator("#undo-edit").click();
  await until(
    async () => !fixtureRelationship((await model()).document).assertion,
    "Undo did not remove the annotation",
  );
  await page.locator("#redo-edit").click();
  await until(
    async () => fixtureRelationship((await model()).document).assertion?.reviewState === "proposed",
    "Redo did not restore the annotation",
  );
  check(
    "Typed conditions and evidence persist, and Undo/Redo restores the complete shared annotation",
  );

  await page.locator("#workspace-menu summary").click();
  await page.locator("#semantic-workspace-open").click();
  const workspace = page.locator(".semantic-workspace");
  await workspace.waitFor();
  await workspace.getByRole("searchbox").fill("archimate4:association");
  await workspace.locator(".semantic-row").first().click();
  assert.match((await workspace.locator(".semantic-detail").textContent()) ?? "", /Production/);
  assert.match((await workspace.locator(".semantic-detail").textContent()) ?? "", /Section 3/);
  await workspace.getByRole("button", { name: "Inspect predicate" }).click();
  assert.equal(
    await workspace.getByRole("tab", { name: "Vocabulary" }).getAttribute("aria-selected"),
    "true",
  );
  assert(await workspace.locator(".semantic-row").count());
  assert.match((await workspace.locator(".semantic-detail").textContent()) ?? "", /Subject types/);
  assert.equal(await workspace.locator('.semantic-row[aria-pressed="true"]').count(), 1);
  await page.screenshot({ path: path.join(artifacts, "vocabulary.png") });
  await workspace.getByRole("button", { name: "Close", exact: true }).click();
  check("Statements and vocabulary share stable predicate identity and expose qualifiers/evidence");

  await clickEdge(page);
  const beforeReverse = (await model()).document;
  await page.keyboard.press("Control+r");
  await page.locator(".reversal-preview").waitFor();
  assert.match((await page.locator(".reversal-preview").textContent()) ?? "", /Before:.*After:/s);
  await page.locator(".reversal-preview").getByRole("button", { name: "Cancel" }).click();
  assert.equal(
    fixtureRelationship((await model()).document).sourceId,
    fixtureRelationship(beforeReverse).sourceId,
  );
  await clickEdge(page);
  await page.keyboard.press("Control+r");
  await page
    .locator(".reversal-preview")
    .getByRole("button", { name: "Reverse shared relationships", exact: true })
    .click();
  await until(
    async () => fixtureRelationship((await model()).document).sourceId === "b",
    "Reversal did not persist",
  );
  const other = fixtureView((await model()).document, "other");
  const reversedOtherEdge = other.edges[originalOtherEdge.id];
  assert(reversedOtherEdge, "Missing reversed fixture relationship occurrence");
  assert.equal(other.nodes[reversedOtherEdge.sourceOccurrenceId]?.entityId, "b");
  check(
    "Semantic reversal requires review, cancellation is inert and confirmation updates every view",
  );

  await page.locator("#zoom-fit").click();
  await page.locator('[data-node-id="node:c1"]').click();
  const beforePaste = (await model()).document;
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await until(
    async () =>
      Object.keys(fixtureView((await model()).document).nodes).length >
      Object.keys(fixtureView(beforePaste).nodes).length,
    "Paste did not add an occurrence",
  );
  assert.deepEqual(
    Object.keys((await model()).document.entities),
    Object.keys(beforePaste.entities),
  );
  check("Keyboard Copy/Paste adds a shared placement without creating another object");
  await page.screenshot({ path: path.join(artifacts, "scoped-inspector.png") });
  await page.route(`**/api/models/${modelId}/validate`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([
        {
          code: "review_fixture",
          severity: "warning",
          message: "Review the selected actor.",
          elementIds: ["b"],
        },
      ]),
    }),
  );
  await page.locator("#workspace-menu summary").click();
  await page.locator("#validate").click();
  await page
    .locator("#diagnostics")
    .getByRole("button", { name: "Locate Shared name", exact: true })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-inspector-section="Object"] .inspector-identity')
        ?.textContent === "b",
  );
  check("Problems locates the canonical object named by validation, even when labels collide");
  assert.deepEqual(errors, [], "No browser exceptions");
  await Promise.all(
    ["failure.png", "failure.txt"].map((name) => rm(path.join(artifacts, name), { force: true })),
  );
  await Bun.write(
    path.join(artifacts, "observations.json"),
    JSON.stringify({ ok: true, checks, errors }, null, 2),
  );
} catch (error) {
  await page.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  await Bun.write(path.join(artifacts, "failure.txt"), String(error));
  throw error;
} finally {
  await browser.close();
  pickerServer?.stop(true);
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
