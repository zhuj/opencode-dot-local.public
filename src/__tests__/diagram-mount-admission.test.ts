import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDocument } from "#diagram/domain.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { SourceFiles } from "#diagram/dot-local/source-files.js";
import { ModelService } from "#diagram/service.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { createMcpRuntime } from "../app/mcp-runtime.ts";
import { runEditor } from "../editor-cli.ts";
import { defineConfig } from "../lib/config.ts";

async function withProject(run: (projectRoot: string) => Promise<void>) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "diagram-mount-admission-"));
  try {
    await run(projectRoot);
  } finally {
    await rm(projectRoot, { recursive: true, force: true });
  }
}

const modeler = (id: string) => `modeler: {id: ${id}, name: ${id}, managedBy: glsp-modeler}\n`;
const configFor = (root: string) => defineConfig({ embeddings: { provider: "disabled" } }, root);

async function addManifest(storage: string, manifest: string) {
  await mkdir(storage, { recursive: true });
  await writeFile(path.join(storage, "model.yaml"), manifest);
}

async function prepareFirstManifest(storage: string, manifest: string) {
  const interrupted = new Error("Interrupted after journal preparation");
  const files = new SourceFiles(storage, {
    onPhase: async (phase) => {
      if (phase === "prepared") throw interrupted;
    },
  });
  await expect(
    files.withLock(() =>
      files.commit([{ path: "model.yaml", expectedChecksum: null, contents: manifest }]),
    ),
  ).rejects.toBe(interrupted);
  return files;
}

for (const host of ["editor", "mcp"]) {
  test(`${host} first access prepares only enabled source vaults`, async () => {
    await withProject(async (projectRoot) => {
      const state = path.join(projectRoot, ".local");
      await mkdir(state);
      const config = {
        ...configFor(projectRoot),
        progressFiles: { enabled: false },
        memoryFiles: { enabled: true, root: ".local/notes" },
      };
      if (host === "editor") await prepareDiagramHost({ projectRoot, config });
      else await (await createMcpRuntime({ projectRoot, config })).close();
      expect(await readdir(path.join(state, "objects/projects"))).toEqual([]);
      expect(await readdir(path.join(state, "notes"))).toEqual([]);
      const entries = await readdir(state);
      expect(entries).not.toContain(".progress");
      expect(entries).not.toContain(".memory");
    });
  });
}

test("project startup rejects a legacy mount before creating the native layout", async () => {
  await withProject(async (projectRoot) => {
    const storage = path.join(projectRoot, ".local");
    const manifest = modeler("legacy");
    await mkdir(storage, { recursive: true });
    await writeFile(path.join(storage, ".local.yaml"), manifest);

    await expect(runEditor(["--project", projectRoot])).rejects.toThrow("--storage");

    expect(await readdir(storage)).toEqual([".local.yaml"]);
    expect(await readFile(path.join(storage, ".local.yaml"), "utf8")).toBe(manifest);
  });
});

test("CLI rejects an absent explicit mount without initializing earlier mounts or creating the missing path", async () => {
  await withProject(async (projectRoot) => {
    const existing = path.join(projectRoot, "existing");
    const absent = path.join(projectRoot, "absent");
    const invalid = path.join(projectRoot, "invalid");
    await addManifest(existing, modeler("legacy"));
    // The malformed final storage also keeps the unfixed CLI from starting a listener.
    await addManifest(invalid, "[");

    await expect(
      runEditor(["--storage", existing, "--storage", absent, "--storage", invalid]),
    ).rejects.toMatchObject({ code: "MISSING_STORAGE_CONFIG" });

    expect((await readdir(projectRoot)).sort()).toEqual(["existing", "invalid"]);
    expect(await readdir(existing)).toEqual(["model.yaml"]);
  });
});

test("trusted explicit mounts require a manifest even when their directory exists", async () => {
  await withProject(async (projectRoot) => {
    const repository = new DotLocalRepository([projectRoot], undefined, {
      storageParent: projectRoot,
      trustLegacyStorage: true,
    });
    try {
      await expect(repository.list()).rejects.toMatchObject({ code: "MISSING_STORAGE_CONFIG" });
      expect(await readdir(projectRoot)).toEqual([]);
    } finally {
      await repository.close();
    }
  });
});

test("automatically discovered isolated custom roots are refused without substituting a new root", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    const storage = path.join(host.storageParent, "legacy");
    const manifest = `root: authored-vault\n${modeler("legacy")}`;
    await addManifest(storage, manifest);
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    try {
      expect((await repository.list()).map(({ id }) => id)).not.toContain("legacy");
      expect(repository.getIssues()).toContainEqual({
        code: "EXPLICIT_STORAGE_REQUIRED",
        message: expect.stringContaining("--storage"),
        severity: "error",
        elementIds: ["legacy"],
      });
      expect(await readdir(storage)).toEqual(["model.yaml"]);
      expect(await readFile(path.join(storage, "model.yaml"), "utf8")).toBe(manifest);
    } finally {
      await repository.close();
    }
  });
});

test("a trusted explicit mount uses its authored source root without migrating it", async () => {
  await withProject(async (projectRoot) => {
    const manifest = `root: authored-vault\n${modeler("legacy")}`;
    await addManifest(projectRoot, manifest);
    const repository = new DotLocalRepository([projectRoot], undefined, {
      storageParent: projectRoot,
      trustLegacyStorage: true,
    });
    try {
      expect((await repository.list()).map(({ id }) => id)).toEqual(["legacy"]);
      const entries = await readdir(projectRoot);
      expect(entries).toContain("authored-vault");
      expect(entries).not.toContain("objects");
      expect(await readFile(path.join(projectRoot, "model.yaml"), "utf8")).toBe(manifest);
    } finally {
      await repository.close();
    }
  });
});

test("a mounted isolated child retains its last valid read while refusing live custom-root changes on reconciliation and writes", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    const storage = path.join(host.storageParent, "legacy");
    await addManifest(storage, modeler("legacy"));
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const service = new ModelService(repository, repository.registry);
    try {
      const before = await service.getModel("legacy");
      const changed = `root: authored-vault\n${modeler("legacy")}`;
      const manifest = path.join(storage, "model.yaml");
      await writeFile(manifest, changed);

      expect(await service.getModel("legacy")).toEqual(before);
      await expect(repository.reconcile("legacy")).rejects.toMatchObject({
        code: "EXPLICIT_STORAGE_REQUIRED",
      });
      expect(await service.getModel("legacy")).toEqual(before);
      await expect(
        service.apply("legacy", {
          expectedRevision: before.document.revision,
          expectedChecksum: before.checksum,
          operations: [
            { kind: "createView", viewId: "unauthorized-view", name: "Unauthorized view" },
          ],
        }),
      ).rejects.toMatchObject({ code: "EXPLICIT_STORAGE_REQUIRED" });
      await expect(
        repository.createSource("legacy", {
          type: "project",
          object: fieldsObject("project", { id: "must-not-write", name: "Must not write" }),
        }),
      ).rejects.toMatchObject({ code: "EXPLICIT_STORAGE_REQUIRED" });

      expect(await readFile(manifest, "utf8")).toBe(changed);
      expect(await readdir(storage)).not.toContain("views");
      await writeFile(manifest, modeler("legacy"));
      await expect(repository.reconcile("legacy")).rejects.toMatchObject({
        code: "STORAGE_RESTART_REQUIRED",
      });
      expect(await service.getModel("legacy")).toEqual(before);
      await expect(
        service.apply("legacy", {
          expectedRevision: before.document.revision,
          expectedChecksum: before.checksum,
          operations: [
            { kind: "createView", viewId: "still-unauthorized", name: "Still unauthorized" },
          ],
        }),
      ).rejects.toMatchObject({ code: "STORAGE_RESTART_REQUIRED" });
      expect(await readdir(storage)).not.toContain("views");
    } finally {
      await service.close();
      await repository.close();
    }
  });
});

test("a project-bound child continues to ignore a live authored root change", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const service = new ModelService(repository, repository.registry);
    try {
      const before = await service.createModel({ id: "shared", name: "Shared" });
      const storage = path.join(host.storageParent, "shared");
      const manifest = path.join(storage, "model.yaml");
      const authored = (await readFile(manifest, "utf8")).replace(
        "root: objects",
        "root: authored-vault",
      );
      expect(authored).toContain("root: authored-vault");
      await writeFile(manifest, authored);

      const refreshed = await repository.reconcile("shared");
      expect(refreshed.document.id).toBe("shared");
      expect(refreshed.checksum).not.toBe(before.checksum);
      expect((await service.getModel("shared")).checksum).toBe(refreshed.checksum);
      expect(await readdir(storage)).not.toContain("authored-vault");
      expect(await readFile(manifest, "utf8")).toBe(authored);
    } finally {
      await service.close();
      await repository.close();
    }
  });
});

test("an oversized shared projection rejects creation before allocating a model slot", async () => {
  const fixture = await workflowFixture();
  const { framework, directory: projectRoot } = fixture;
  const host = await prepareDiagramHost({
    projectRoot,
    config: framework.config,
    facade: framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    projectionLimits: { entities: 1 },
  });
  const service = new ModelService(repository, repository.registry);
  const project = (id: string) =>
    fieldsObject("project", { id, name: id, title: id, relations: { partOf: null } });
  try {
    await service.listModels();
    await framework.create("project", project("first"));
    const second = await framework.create("project", project("second"));
    const input = { id: "over-limit", name: "Over limit" };

    await expect(service.createModel(input)).rejects.toMatchObject({
      code: "PROJECTION_CAPACITY",
      status: 413,
    });

    expect(await readdir(host.storageParent)).not.toContain(input.id);
    expect((await framework.get("project", "second")).checksum).toBe(second.checksum);
    await framework.delete("project", "second", second.checksum);

    const initial = createDocument(input, service.getProfile("universal"));
    initial.entities.topic = { id: "topic", type: "concept", label: "Topic", properties: {} };
    await expect(repository.create(initial)).rejects.toMatchObject({
      code: "PROJECTION_CAPACITY",
      status: 413,
    });
    expect(await readdir(host.storageParent)).not.toContain(input.id);
    expect((await service.createModel(input)).document.id).toBe(input.id);
  } finally {
    await service.close();
    await repository.close();
    await fixture.close();
  }
});

test("a Studio setup failure reports a durable created model without discarding it", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    const storage = path.join(host.storageParent, "durable");
    await mkdir(path.join(storage, ".cache", "studio.sqlite"), { recursive: true });
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const service = new ModelService(repository, repository.registry);
    try {
      await expect(service.createModel({ id: "durable", name: "Durable" })).rejects.toMatchObject({
        code: "MODEL_CREATED_PROJECTION_UNAVAILABLE",
        modelId: "durable",
      });
      expect(await readFile(path.join(storage, "model.yaml"), "utf8")).toContain("id: durable");
      await expect(service.createModel({ id: "durable", name: "Durable" })).rejects.toMatchObject({
        code: "ALREADY_EXISTS",
      });
    } finally {
      await service.close();
      await repository.close();
    }
  });
});

test("model creation fails closed when a sibling manifest cannot be inventoried", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    await addManifest(path.join(host.storageParent, "unreadable"), "[");
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const service = new ModelService(repository, repository.registry);
    try {
      await expect(
        service.createModel({ id: "candidate", name: "Candidate" }),
      ).rejects.toMatchObject({
        code: "STORAGE_DISCOVERY_FAILED",
      });
      expect(await readdir(host.storageParent)).not.toContain("candidate");
    } finally {
      await service.close();
      await repository.close();
    }
  });
});

test("a prepared first manifest reserves its model ID without implicit recovery", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    const target = path.join(host.storageParent, "reserved");
    const files = await prepareFirstManifest(target, modeler("reserved"));
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const service = new ModelService(repository, repository.registry);
    try {
      await expect(service.createModel({ id: "reserved", name: "Reserved" })).rejects.toMatchObject(
        {
          code: "SOURCE_RECOVERY_REQUIRED",
        },
      );
      expect(await files.read("model.yaml")).toBeUndefined();
      expect(await files.hasPendingTransaction()).toBe(true);
    } finally {
      await service.close();
      await repository.close();
    }
  });
});

test("the primary, persisted children and reservations share the quota across admission and restart", async () => {
  await withProject(async (projectRoot) => {
    const host = await prepareDiagramHost({ projectRoot, config: configFor(projectRoot) });
    const open = () => new DotLocalRepository(host.storagePaths, undefined, host);
    let repository = open();
    let competing: DotLocalRepository | undefined;
    try {
      const [primary] = await repository.list();
      if (!primary) throw new Error("Missing primary model");
      competing = open();
      await competing.list();
      const binding = `, sourceScope: {version: 1, kind: project, primaryModelId: ${primary.id}}`;
      for (let index = 0; index < 125; index++) {
        const id = `model-${index.toString().padStart(3, "0")}`;
        await addManifest(
          path.join(host.storageParent, id),
          modeler(id).replace("}", `${binding}}`),
        );
      }
      const reserved = await prepareFirstManifest(
        path.join(host.storageParent, "reserved"),
        modeler("reserved").replace("}", `${binding}}`),
      );
      await mkdir(path.join(host.storageParent, "unrelated"), { recursive: true });
      const first = new ModelService(repository, repository.registry);
      const second = new ModelService(competing, competing.registry);

      let acceptedId: string;
      try {
        const results = await Promise.allSettled([
          first.createModel({ id: "zz-final-a", name: "Final A" }),
          second.createModel({ id: "zz-final-b", name: "Final B" }),
        ]);
        expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
        const accepted = results.find(({ status }) => status === "fulfilled");
        if (accepted?.status !== "fulfilled") throw new Error("Missing final admitted model");
        acceptedId = accepted.value.document.id;
        const denied = results.find(({ status }) => status === "rejected");
        expect(denied).toMatchObject({ reason: { code: "STORAGE_DISCOVERY_LIMIT" } });
      } finally {
        await first.close();
        await second.close();
      }

      await repository.close();
      await competing.close();
      // Recover the test fixture explicitly before reopening at capacity.
      await reserved.withLock(async () => undefined, { recover: true });
      repository = open();
      expect((await repository.get(acceptedId)).document.id).toBe(acceptedId);
      const restarted = new ModelService(repository, repository.registry);
      try {
        await expect(restarted.createModel({ id: "zz-next", name: "Next" })).rejects.toMatchObject({
          code: "STORAGE_DISCOVERY_LIMIT",
        });
      } finally {
        await restarted.close();
      }
      const entries = await readdir(host.storageParent);
      expect(entries.filter((id) => id.startsWith("zz-final-"))).toEqual([acceptedId]);
      expect(entries).not.toContain("zz-next");
    } finally {
      await repository.close();
      await competing?.close();
    }
  });
}, 60_000);
