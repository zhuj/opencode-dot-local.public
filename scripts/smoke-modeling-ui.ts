/** Real create/edit/reload coverage for the five source-backed specialized editors. Build first. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { ModelSnapshot, Operation, Profile } from "#diagram/contracts.js";
import { modelingAddNodeOperations, modelingNodeType } from "#diagram/modeling-operations.js";
import { startServer } from "#diagram/server/api.js";
import {
  createModelingContext,
  type ModelingSystem,
} from "../src/subsystems/data-type/modeling-context.ts";

const root = path.resolve(import.meta.dir, ".."),
  artifacts = path.join(root, ".tmp/modeling-ui-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "modeling-ui-"));
const app = await startServer({
  dataDirectory: directory,
  port: 0,
  publicDirectory: path.join(root, "dist/editor"),
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/tmp/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1520, height: 1100 } });
page.setDefaultTimeout(15000);
const errors: string[] = [],
  checks: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
let modelId = "",
  profile: Profile;
const snapshot = () => app.service.getModel(modelId);
const dialog = page.locator(".modeling-dialog[open]");
async function settled(test: (snapshot: ModelSnapshot) => boolean, label: string) {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const value = await snapshot();
    if (test(value)) return value;
    await Bun.sleep(50);
  }
  throw new Error(
    `The source did not settle: ${label}. ${await dialog.locator(".modeling-form-error").allTextContents()}`,
  );
}
async function add(canonical: string, label: string, ownerId?: string, typeTargetId?: string) {
  await page
    .getByLabel("Node kind", { exact: true })
    .selectOption(modelingNodeType(profile, canonical));
  await page.getByRole("button", { name: "Add node", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill(label);
  if (ownerId)
    await dialog.getByLabel("Canonical owner / scope", { exact: true }).selectOption(ownerId);
  if (typeTargetId)
    await dialog.getByLabel("Shared type", { exact: true }).selectOption(typeTargetId);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  const saved = await settled(
    (value) => Object.values(value.document.entities).some((item) => item.label === label),
    `create ${canonical}`,
  );
  await dialog.waitFor({ state: "hidden" });
  const entity = Object.values(saved.document.entities).find((item) => item.label === label);
  assert(entity);
  assert.equal(createModelingContext(saved.document, profile).canonical(entity), canonical);
  return entity.id;
}
async function rename(id: string, label: string) {
  const object = page.locator(`.modeling-content [data-entity-id="${id}"]`).first();
  const text = object.locator("text.label").first();
  if (await text.count()) await text.dblclick();
  else await object.dblclick();
  await dialog.getByLabel("Name", { exact: true }).fill(label);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await settled((value) => value.document.entities[id]?.label === label, "rename canonical node");
  await dialog.waitFor({ state: "hidden" });
}
try {
  for (const system of ["use-case", "data-type", "class", "sequence", "er"] as ModelingSystem[]) {
    modelId = `modeling-ui-${system}`;
    let value = await app.service.createModel({
      id: modelId,
      name: `${system} editor smoke`,
      profileId: system,
    });
    profile = app.service.getModelProfile(value.document);
    const viewType = profile.viewTypes?.find((view) => view.renderer === system);
    assert(viewType);
    const viewTypeId = viewType.id;
    const seed: Operation[] = [
      { kind: "createView", viewId: "typed", name: "Specialized view", viewTypeId },
    ];
    if (["data-type", "class", "er"].includes(system))
      seed.push(
        ...modelingAddNodeOperations(value.document, profile, {
          id: "shared-text",
          system: "data-type",
          kind: "scalar",
          label: "Shared text",
        }),
      );
    value = await app.service.apply(modelId, {
      expectedRevision: value.document.revision,
      expectedChecksum: value.checksum,
      operations: seed,
    });
    await page.goto(`${app.url}/?model=${modelId}&view=typed`);
    await page.locator(".modeling-editor .modeling-toolbar").first().waitFor();
    const kind = {
      "use-case": "system-boundary",
      "data-type": "record",
      class: "classifier",
      sequence: "interaction",
      er: "entity",
    }[system];
    const owner = await add(`${system}:${kind}`, `${system} root`);
    if (system === "use-case") {
      await add("use-case:actor", "Customer");
      const useCase = await add("use-case:use-case", "Place order", owner);
      await rename(useCase, "Place an order");
      assert.equal(
        createModelingContext((await snapshot()).document, profile).outgoing(
          useCase,
          "use-case:in-scope",
        )[0]?.targetId,
        owner,
      );
    }
    if (system === "data-type" || system === "class") {
      const memberKind = system === "class" ? "property" : "field";
      const first = await add(`${system}:${memberKind}`, "firstName", owner, "shared-text");
      const second = await add(`${system}:${memberKind}`, "lastName", owner, "shared-text");
      assert.equal(
        (await snapshot()).document.entities[second]?.properties.ordinal,
        1,
        "UI appends second member without duplicate ordinal",
      );
      await rename(first, "displayName");
      if (system === "class") {
        const operation = await add("class:operation", "display", owner);
        await add("class:parameter", "locale", operation, "shared-text");
      }
    }
    if (system === "sequence") {
      const sender = await add("sequence:lifeline", "Client role", owner),
        receiver = await add("sequence:lifeline", "Service role", owner);
      await page.getByRole("button", { name: "Message…", exact: true }).click();
      await dialog.getByLabel("Message", { exact: true }).fill("Request");
      await dialog.getByLabel("Sender role", { exact: true }).selectOption(sender);
      await dialog.getByLabel("Receiver role", { exact: true }).selectOption(receiver);
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      const saved = await settled(
        (value) =>
          Object.values(value.document.relationships).some((item) => item.label === "Request"),
        "message plus events",
      );
      await dialog.waitFor({ state: "hidden" });
      const ctx = createModelingContext(saved.document, profile),
        messages = ctx.rels("sequence", "message");
      const message = messages[0];
      assert(message);
      assert.equal(messages.length, 1);
      assert.equal(ctx.of("sequence", "event").length, 2);
      assert.ok(ctx.reference(message, "sendEventRef", ["sequence:event"]));
      await page
        .locator(`.modeling-content [data-relationship-id="${message.id}"] text`)
        .dblclick();
      await dialog.getByLabel("Message", { exact: true }).fill("Request renamed");
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      await settled(
        (value) => value.document.relationships[message.id]?.label === "Request renamed",
        "edit message",
      );
      await dialog.waitFor({ state: "hidden" });
    }
    if (system === "er") {
      const tenant = await add("er:attribute", "tenantId", owner, "shared-text"),
        id = await add("er:attribute", "recordId", owner, "shared-text");
      await page.getByRole("button", { name: "Composite key…", exact: true }).click();
      await dialog.getByLabel("Entity", { exact: true }).selectOption(owner);
      await dialog.getByLabel("Key name", { exact: true }).fill("Identity");
      await dialog.getByLabel("Position 1", { exact: true }).selectOption(tenant);
      await dialog.getByRole("button", { name: "Add key position", exact: true }).click();
      await dialog.getByLabel("Position 2", { exact: true }).selectOption(id);
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      const saved = await settled(
        (value) => Object.values(value.document.entities).some((item) => item.label === "Identity"),
        "ordered composite key",
      );
      await dialog.waitFor({ state: "hidden" });
      const ctx = createModelingContext(saved.document, profile),
        key = ctx.of("er", "key")[0];
      assert(key);
      assert.equal(ctx.children(key.id, "er:has-key-member").length, 2);
      await page.getByRole("button", { name: "Foreign key…", exact: true }).click();
      await dialog.getByLabel("Source entity", { exact: true }).selectOption(owner);
      await dialog.getByLabel("Foreign-key name", { exact: true }).fill("Self link");
      await dialog.getByLabel("Referenced key", { exact: true }).selectOption(key.id);
      await dialog.getByLabel("Source → tenantId", { exact: true }).selectOption(tenant);
      await dialog.getByLabel("Source → recordId", { exact: true }).selectOption(id);
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      const fkSaved = await settled(
        (value) =>
          Object.values(value.document.entities).some((item) => item.label === "Self link"),
        "ordered foreign key",
      );
      await dialog.waitFor({ state: "hidden" });
      assert.equal(
        createModelingContext(fkSaved.document, profile).of("er", "foreign-key-member").length,
        2,
      );
    }
    await rename(owner, `${system} root renamed`);
    await page.reload();
    await page.locator(`.modeling-content [data-entity-id="${owner}"]`).first().waitFor();
    assert.equal((await snapshot()).document.entities[owner]?.label, `${system} root renamed`);
    await page.getByRole("button", { name: "Rows", exact: true }).click();
    await page.locator(".modeling-table").waitFor();
    await page.getByRole("button", { name: "Diagram", exact: true }).click();
    await page.locator(".modeling-content svg").waitFor();
    await page.screenshot({ path: path.join(artifacts, `${system}.png`), fullPage: true });
    checks.push(`${system}: create members, source edit, reload, diagram/rows`);
    process.stdout.write(`PASS ${checks.at(-1)}\n`);
  }
  assert.deepEqual(errors, [], "No browser page errors");
  await writeFile(path.join(artifacts, "result.json"), JSON.stringify({ checks, errors }, null, 2));
} catch (error) {
  await page
    .screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ modelId, errors, checks, error: String(error) }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
