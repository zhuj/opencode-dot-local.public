import "reflect-metadata";
import { expect, spyOn, test } from "bun:test";
import { mkdir, readdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { startServer } from "#diagram/server/api.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { lazyDiagramService, prepareDiagramHost } from "../app/diagram-host.ts";
import { mutateObjectLifecycle } from "../subsystems/workflows/mutations.ts";

test("the primary GLSP store shares the native source writer and owns only its diagram cache", async () => {
  const fixture = await workflowFixture();
  const { directory: projectRoot, framework: facade } = fixture;
  const object = fieldsObject("project", { id: "glsp-shared" });
  const stored = await facade.create("project", object, "Native Markdown");
  const host = await prepareDiagramHost({ projectRoot, config: facade.config, facade });
  const extra = lazyDiagramService({ projectRoot, config: facade.config, facade });
  const app = await startServer({ ...host, port: 0 });
  const writes = spyOn(facade, "mutate");
  try {
    const [model] = await app.service.listModels();
    if (!model) throw new Error("Expected the primary model.");
    const primary = path.join(projectRoot, ".local", "models", model.id);
    expect(host.storagePaths).toEqual([await realpath(primary)]);
    expect(await readdir(primary)).toContain("model.yaml");
    const base = `${app.url}/api/storages/${model.id}`;
    const source = `${base}/sources/project/${stored.object.id}`;
    expect(await (await fetch(source)).json()).toMatchObject({
      checksum: stored.checksum,
      body: "Native Markdown",
    });
    const replace = (expectedChecksum = stored.checksum, body = "Native Markdown") =>
      fetch(source, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          object: { ...object, title: "Edited through GLSP" },
          body,
          expectedChecksum,
        }),
      });
    const changed = await replace();
    expect(changed.status).toBe(200);
    const committed = await facade.get("project", stored.object.id);
    expect(await changed.json()).toMatchObject({ source: { checksum: committed.checksum } });
    const stale = await replace();
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: { code: "CHECKSUM_CONFLICT" } });
    expect(await facade.get("project", stored.object.id)).toMatchObject({
      checksum: committed.checksum,
      object: { title: "Edited through GLSP" },
    });
    // The source adapter rejects the stale patch before invoking the native writer.
    expect(writes).toHaveBeenCalledTimes(1);
    const fresh = (await (await fetch(source)).json()) as { checksum: string };
    expect(fresh.checksum).toBe(committed.checksum);
    const retry = await replace(fresh.checksum, "Saved after reloading the source");
    expect(retry.status).toBe(200);
    const retried = await facade.get("project", stored.object.id);
    expect(retried.body).toBe("Saved after reloading the source");
    expect(retried.checksum).not.toBe(committed.checksum);
    expect(await retry.json()).toMatchObject({ source: { checksum: retried.checksum } });
    expect(writes).toHaveBeenCalledTimes(2);
    const patched = await fetch(source, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({
        patch: { metadata: { structree: { review: "shared" } } },
        expectedChecksum: retried.checksum,
      }),
    });
    expect(patched.status).toBe(200);
    expect(await patched.json()).toMatchObject({
      source: {
        object: { title: "Edited through GLSP", metadata: { structree: { review: "shared" } } },
        body: "Saved after reloading the source",
      },
    });
    expect(writes).toHaveBeenCalledTimes(3);
    const indexed = await fetch(`${base}/index/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({ table: "studio_source_project", columns: ["title"] }),
    });
    expect(indexed.status).toBe(200);
    expect(await indexed.json()).toMatchObject({ rows: [{ title: "Edited through GLSP" }] });
    const db = path.join(primary, ".cache", "studio.sqlite");
    expect((await readFile(db)).subarray(0, 6).toString()).toBe("SQLite");
    const second = await extra.get();
    expect((await second.getModel(model.id)).checksum).toBe(
      (await app.service.getModel(model.id)).checksum,
    );
    await extra.close();
    await expect(second.getModel(model.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await facade.get("project", stored.object.id)).object.title).toBe(
      "Edited through GLSP",
    );
  } finally {
    writes.mockRestore();
    await Promise.allSettled([extra.close(), app.close()]);
    await fixture.close();
  }
});

test("an old GLSP mount is not implicitly reinitialized as this project's diagram", async () => {
  const fixture = await workflowFixture();
  try {
    const local = path.join(fixture.directory, ".local");
    await mkdir(local, { recursive: true });
    const legacy = path.join(local, ".local.yaml");
    await writeFile(legacy, "modeler: legacy\n");
    await expect(
      prepareDiagramHost({ projectRoot: fixture.directory, config: fixture.framework.config }),
    ).rejects.toThrow(/legacy GLSP mount/);
    expect(await readFile(legacy, "utf8")).toBe("modeler: legacy\n");
    expect(await Bun.file(path.join(local, ".diagram", ".local.yaml")).exists()).toBe(false);
  } finally {
    await fixture.close();
  }
});

test("model creation refuses redirected descendants of the managed parent without touching the destination", async () => {
  const fixture = await workflowFixture();
  const { directory: projectRoot, framework: facade } = fixture;
  const host = await prepareDiagramHost({ projectRoot, config: facade.config, facade });
  const redirected = path.join(projectRoot, "separate-directory");
  await mkdir(redirected);
  await symlink(redirected, path.join(host.storageParent, "redirected"), "dir");
  const runtime = lazyDiagramService({ projectRoot, config: facade.config, facade });
  try {
    const diagrams = await runtime.get();
    await expect(
      diagrams.createModel({ id: "redirected", name: "Redirected" }),
    ).rejects.toMatchObject({
      code: "INVALID_STORAGE_PATH",
    });
    expect(await readdir(redirected)).toEqual([]);
    expect((await diagrams.listModels()).map((model) => model.id)).not.toContain("redirected");
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("automatic model discovery ignores runtime settings supplied by model data", async () => {
  const fixture = await workflowFixture();
  const { directory: projectRoot, framework: facade } = fixture;
  const host = await prepareDiagramHost({ projectRoot, config: facade.config, facade });
  const primary = new DotLocalRepository(host.storagePaths, undefined, host);
  await primary.listStorages();
  await primary.close();
  const child = path.join(host.storageParent, "discovered");
  await mkdir(child, { recursive: true });
  await writeFile(
    path.join(child, "model.yaml"),
    [
      "modeler: {id: discovered, name: Discovered, managedBy: glsp-modeler, sourceScope: {version: 1, kind: isolated}}",
      "root: objects",
      "sqlite: {extensionPath: not-a-real-extension}",
      "embeddings: {provider: unknown-provider}",
      "git: {commit: {enabled: true}, push: {enabled: true}}",
    ].join("\n"),
  );
  const runtime = lazyDiagramService({ projectRoot, config: facade.config, facade });
  try {
    const diagrams = await runtime.get();
    expect((await diagrams.listModels()).map((model) => model.id)).toContain("discovered");
    expect(await readdir(child)).toContain("objects");
    expect(await readdir(child)).not.toContain(".local");
    const model = await diagrams.getModel("discovered");
    await diagrams.apply("discovered", {
      expectedRevision: model.document.revision,
      expectedChecksum: model.checksum,
      operations: [{ kind: "createView", viewId: "new-view", name: "New view" }],
    });
    const saved = await readFile(path.join(child, "model.yaml"), "utf8");
    expect(saved).toContain("root: objects");
    expect(saved).toContain("extensionPath: not-a-real-extension");
    expect(saved).toContain("provider: unknown-provider");
    expect(saved).toContain("revision: 1");
    expect((await diagrams.getModel("discovered")).document.revision).toBe(1);
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("Studio refuses its path when it names the configured native coordination database", async () => {
  const fixture = await workflowFixture();
  const { directory: projectRoot, framework: facade } = fixture;
  const host = await prepareDiagramHost({ projectRoot, config: facade.config, facade });
  const [primary] = host.storagePaths;
  if (!primary) throw new Error("Missing primary storage");
  const studio = path.join(primary, ".cache", "studio.sqlite");
  const config = { ...facade.config, sqlite: { ...facade.config.sqlite, lockPath: studio } };
  const runtime = lazyDiagramService({ projectRoot, config, facade });
  try {
    await expect(runtime.get()).rejects.toMatchObject({ code: "INVALID_STORAGE_CONFIG" });
    expect(await Bun.file(studio).exists()).toBe(false);
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("editing a projected view cannot discard placements hidden by a reversible archive", async () => {
  const fixture = await workflowFixture();
  const { directory: projectRoot, framework: facade } = fixture;
  const archived = await facade.create("project", fieldsObject("project", { id: "archivable" }));
  await facade.create("project", fieldsObject("project", { id: "second-visible" }));
  const runtime = lazyDiagramService({ projectRoot, config: facade.config, facade });
  try {
    const diagrams = await runtime.get();
    const [model] = await diagrams.listModels();
    if (!model) throw new Error("Expected the primary model.");
    const initial = await diagrams.getModel(model.id);
    if (!(diagrams.repository instanceof DotLocalRepository))
      throw new Error("Expected the filesystem-backed repository");
    const placed = Object.values(initial.document.entities).find(
      (entity) => entity.properties.sourceId === "archivable",
    );
    const visible = Object.values(initial.document.entities).find(
      (entity) => entity.properties.sourceId === "second-visible",
    );
    if (!placed || !visible) throw new Error("Expected the source-derived nodes.");
    const bounds = { x: 10, y: 30, width: 180, height: 40 };
    await diagrams.apply(model.id, {
      expectedRevision: initial.document.revision,
      expectedChecksum: initial.checksum,
      operations: [
        { kind: "createView", viewId: "placements", name: "Placements" },
        {
          kind: "createRelationship",
          relationship: {
            id: "retained-edge",
            type: "relates",
            sourceId: placed.id,
            targetId: visible.id,
            properties: {},
          },
        },
        {
          kind: "addNodeOccurrence",
          viewId: "placements",
          occurrence: { id: "placed", entityId: placed.id, ...bounds },
        },
        { kind: "updateNodeOccurrence", viewId: "@all", occurrenceId: placed.id, bounds },
      ],
    });
    const hidden = await mutateObjectLifecycle(facade, {
      type: "project",
      id: "archivable",
      action: "archive",
      expectedChecksum: archived.checksum,
    });
    await diagrams.repository.reconcile(model.id);
    const filtered = await diagrams.getModel(model.id);
    expect(filtered.document.views.placements?.nodes).not.toHaveProperty("placed");
    const token = {
      expectedRevision: filtered.document.revision,
      expectedChecksum: filtered.checksum,
    };
    await expect(
      diagrams.apply(model.id, {
        ...token,
        operations: [
          {
            kind: "createRelationship",
            relationship: {
              id: "retained-edge",
              type: "relates",
              sourceId: visible.id,
              targetId: visible.id,
              properties: {},
            },
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "SOURCE_ID_COLLISION" });
    await expect(
      diagrams.apply(model.id, {
        ...token,
        operations: [{ kind: "renameView", viewId: "placements", name: "Unrelated rename" }],
      }),
    ).rejects.toMatchObject({ code: "VIEW_HAS_HIDDEN_SOURCES" });
    const visibleBounds = { ...bounds, x: 250 };
    const moved = await diagrams.apply(model.id, {
      ...token,
      operations: [
        {
          kind: "updateNodeOccurrence",
          viewId: "@all",
          occurrenceId: visible.id,
          bounds: visibleBounds,
        },
      ],
    });
    expect(moved.document.allLayout?.nodes[visible.id]).toMatchObject(visibleBounds);
    await mutateObjectLifecycle(facade, {
      type: "project",
      id: "archivable",
      action: "unarchive",
      expectedChecksum: hidden.checksum,
    });
    await diagrams.repository.reconcile(model.id);
    const restored = await diagrams.getModel(model.id);
    expect(restored.document.views.placements?.nodes.placed).toMatchObject(bounds);
    expect(restored.document.allLayout?.nodes[placed.id]).toMatchObject(bounds);
    expect(restored.document.allLayout?.nodes[visible.id]).toMatchObject(visibleBounds);
    expect(restored.document.relationships["retained-edge"]).toMatchObject({
      sourceId: placed.id,
      targetId: visible.id,
    });
  } finally {
    await runtime.close();
    await fixture.close();
  }
});
