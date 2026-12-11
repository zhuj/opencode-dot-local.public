import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse, stringify } from "yaml";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { ModelService } from "#diagram/service.js";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

const project = (id: string) => ({
  id,
  name: id,
  title: id,
  description: "Native project",
  createdAt: "2026-10-31T12:00:00Z",
  updatedAt: "2026-10-31T12:00:00Z",
  retiredAt: null,
  tags: {},
  metadata: {},
  relations: { partOf: null },
});

async function scopeFixture(options?: Parameters<typeof workflowFixture>[0]) {
  const fixture = await workflowFixture(options);
  const { directory: projectRoot, framework: facade } = fixture;
  const host = await prepareDiagramHost({ projectRoot, config: facade.config, facade });
  const open = () => {
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const service = new ModelService(repository, repository.registry);
    return {
      repository,
      service,
      close: async () => {
        await service.close();
        await repository.close();
      },
    };
  };
  return { fixture, facade, host, open };
}

test("project models share guarded native identity, not view revisions or private source stores", async () => {
  const { fixture, facade, host, open } = await scopeFixture();
  const runtime = open();
  const { repository, service } = runtime;
  try {
    const [primary] = await service.listModels();
    if (!primary) throw new Error("Missing primary");
    const original = await facade.create("project", project("canonical"), "original");
    await repository.reconcile(primary.id);
    const shared = await service.createModel({ id: "shared", name: "Shared" });
    const sibling = await service.createModel({
      id: "sibling",
      name: "Sibling",
      sourceScope: "project",
    });
    const privateModel = await service.createModel({
      id: "private",
      name: "Private",
      sourceScope: "isolated",
    });
    const source = await repository.getSource("shared", "project", original.object.id);
    expect(source).toEqual(await repository.getSource(primary.id, "project", source.id));
    expect(shared.document.entities[source.entityId]?.properties.sourcePath).toBe(source.path);
    expect(sibling.document.entities[source.entityId]?.properties.sourceChecksum).toBe(
      original.checksum,
    );
    expect(privateModel.document.entities).not.toHaveProperty(source.entityId);
    const update = {
      object: source.object,
      body: "through shared",
      expectedChecksum: original.checksum,
    };
    await repository.updateSource("shared", source.type, source.id, update);
    expect((await facade.get(source.type, source.id)).body).toBe("through shared");
    await expect(
      repository.updateSource("sibling", source.type, source.id, update),
    ).rejects.toMatchObject({ status: 409 });
    const rename = { kind: "renameView" as const, viewId: "main", name: "Shared only" };
    await expect(
      service.apply("sibling", {
        expectedChecksum: sibling.checksum,
        expectedRevision: 0,
        operations: [rename],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const fresh = await service.getModel("shared");
    await service.apply("shared", {
      expectedChecksum: fresh.checksum,
      expectedRevision: 0,
      operations: [rename],
    });
    await repository.reconcile("sibling");
    expect((await service.getModel("sibling")).document.views.main?.name).toBe("Main");
    expect((await service.getModel("private")).checksum).toBe(privateModel.checksum);
    const files = await readdir(path.join(host.storageParent, "shared", ".local", ".cache"));
    expect(files).toContain("studio.sqlite");
    expect(files).not.toContain("index.sqlite");
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("restart retains shared, isolated and unmarked models, rejecting foreign project bindings", async () => {
  const { fixture, host, facade, open } = await scopeFixture();
  const manifest = (id: string) => path.join(host.storageParent, id, ".local", ".local.yaml");
  let runtime = open();
  try {
    const [primary] = await runtime.service.listModels();
    if (!primary) throw new Error("Missing primary");
    await runtime.service.createModel({ id: "shared", name: "Shared" });
    await runtime.service.createModel({ id: "private", name: "Private", sourceScope: "isolated" });
    const legacy = "modeler: {id: legacy, name: Legacy, managedBy: glsp-modeler}\n";
    await mkdir(path.dirname(manifest("legacy")), { recursive: true });
    await writeFile(manifest("legacy"), legacy);
    const previous = await runtime.repository.reconcile("legacy");
    await runtime.close();
    const config = parse(await readFile(manifest("shared"), "utf8"));
    expect(config.modeler.sourceScope).toEqual({
      version: 1,
      kind: "project",
      primaryModelId: primary.id,
    });
    config.modeler.id = "foreign";
    config.modeler.sourceScope.primaryModelId = "another-project";
    await mkdir(path.dirname(manifest("foreign")), { recursive: true });
    await writeFile(manifest("foreign"), stringify(config));
    await facade.create("project", project("after-restart"));
    runtime = open();
    const ids = (await runtime.service.listModels()).map(({ id }) => id);
    expect(ids).not.toContain("foreign");
    expect((await runtime.repository.listSources("shared", { type: "project" })).total).toBe(1);
    expect((await runtime.repository.listSources("private", { type: "project" })).total).toBe(0);
    expect((await runtime.repository.listSources("shared", { type: "view" })).total).toBe(1);
    expect((await runtime.service.getModel("legacy")).checksum).toBe(previous.checksum);
    expect(await readFile(manifest("legacy"), "utf8")).toBe(legacy);
    await expect(runtime.repository.listSources("foreign")).rejects.toMatchObject({
      code: "SOURCE_SCOPE_MISMATCH",
    });
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("legacy hosts default to isolated and reject explicit project scope before creating a child", async () => {
  const { fixture } = await scopeFixture();
  const repository = new DotLocalRepository([
    path.join(fixture.directory, "legacy-host", ".local"),
  ]);
  const service = new ModelService(repository, repository.registry);
  try {
    await expect(
      service.createModel({ id: "denied", name: "Denied", sourceScope: "project" }),
    ).rejects.toMatchObject({ code: "PROJECT_SOURCE_UNAVAILABLE" });
    expect(await readdir(path.join(fixture.directory, "legacy-host"))).not.toContain("denied");
    await service.createModel({ id: "standalone", name: "Standalone" });
    const config = parse(
      await readFile(
        path.join(fixture.directory, "legacy-host", "standalone", ".local", ".local.yaml"),
        "utf8",
      ),
    );
    expect(config.modeler).not.toHaveProperty("sourceScope");
  } finally {
    await service.close();
    await repository.close();
    await fixture.close();
  }
});

test("a legacy SAFe copy refuses native sources before allocating its isolated destination", async () => {
  const { fixture, facade, host, open } = await scopeFixture();
  const runtime = open();
  try {
    await facade.create("project", project("canonical"));
    const [primary] = await runtime.service.listModels();
    if (!primary) throw new Error("Missing primary");
    const modeler = {
      id: "legacy-safe",
      name: "Legacy SAFe",
      managedBy: "glsp-modeler",
      profile: { id: "safe-core", version: "1.0.0" },
      sourceScope: { version: 1, kind: "project", primaryModelId: primary.id },
    };
    const root = path.join(host.storageParent, modeler.id, ".local");
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, ".local.yaml"), stringify({ modeler }));
    const source = await runtime.repository.reconcile(modeler.id);
    const record = await runtime.repository.getSource(modeler.id, "project", "canonical");
    expect(source.document.entities[record.entityId]).toBeDefined();
    await expect(
      runtime.service.copyWithUnifiedSafe(modeler.id, {
        id: "unsafe-copy",
        name: "Unsafe copy",
        expectedRevision: source.document.revision,
        expectedChecksum: source.checksum,
      }),
    ).rejects.toMatchObject({ code: "SAFE_COPY_NATIVE_SOURCES" });
    expect(await readdir(host.storageParent)).not.toContain("unsafe-copy");
    expect(await runtime.repository.getSource(modeler.id, "project", "canonical")).toEqual(record);
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("a modeled-only legacy SAFe copy stays isolated without inheriting the primary project", async () => {
  const { fixture, facade, open } = await scopeFixture();
  const runtime = open();
  try {
    await facade.create("project", project("not-shared"));
    const source = await runtime.service.createModel({
      id: "legacy-safe",
      name: "Legacy SAFe",
      profileId: "safe-core",
      sourceScope: "isolated",
    });
    const copy = await runtime.service.copyWithUnifiedSafe(source.document.id, {
      id: "safe-copy",
      name: "Unified SAFe",
      expectedRevision: source.document.revision,
      expectedChecksum: source.checksum,
    });
    expect(copy.snapshot.document.profile.id).toBe("safe");
    expect(copy.snapshot.document.revision).toBe(0);
    expect(
      (await runtime.repository.listSources(copy.snapshot.document.id, { type: "project" })).total,
    ).toBe(0);
    expect(
      (await runtime.repository.listSources(copy.snapshot.document.id, { type: "view" })).total,
    ).toBe(1);
    expect((await runtime.service.getModel(source.document.id)).checksum).toBe(source.checksum);
  } finally {
    await runtime.close();
    await fixture.close();
  }
});

test("closing a project host drains admitted child mutations through Studio publication", async () => {
  const prepared = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  let armed = false;
  const { fixture, facade, open } = await scopeFixture({
    mutationObserver: async (phase) => {
      if (armed && phase === "prepared") {
        prepared.resolve();
        await resume.promise;
      }
    },
  });
  const runtime = open();
  try {
    await facade.create("project", project("pending"));
    await runtime.service.createModel({ id: "child", name: "Child" });
    const source = await runtime.repository.getSource("child", "project", "pending");
    armed = true;
    const write = runtime.repository.updateSource("child", "project", "pending", {
      object: source.object,
      body: "pending write",
      expectedChecksum: source.checksum,
    });
    await Promise.race([
      prepared.promise,
      write.then(() => {
        throw new Error("Expected in-flight mutation");
      }),
    ]);
    const close = runtime.repository.close();
    expect(runtime.repository.close()).toBe(close);
    await expect(runtime.repository.get("child")).rejects.toMatchObject({ code: "NOT_FOUND" });
    resume.resolve();
    const saved = await write;
    if (!saved.snapshot) throw new Error("Expected the saved source to be projected");
    expect(saved.snapshot.persistence).toEqual({ source: "committed", index: "fresh" });
    await close;
    expect((await facade.get("project", "pending")).body).toBe("pending write");
  } finally {
    resume.resolve();
    await runtime.close();
    await fixture.close();
  }
});
