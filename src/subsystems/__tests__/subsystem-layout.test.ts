import { afterEach, expect, test } from "bun:test";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  realpath,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sampleData } from "../../../examples/sample-data.ts";
import { createFramework } from "../../framework.ts";
import { defineConfig } from "../../lib/config.ts";
import { storageSymlinkRoots } from "../../storage-paths.ts";
import {
  confinedMkdir,
  confinedRead,
  scanStorageDocuments,
  writeStorageFileAtomic,
} from "../file-storage.ts";
import { ensureSubsystemLayout } from "../layout.ts";

const scratch: string[] = [];
afterEach(async () => {
  for (const root of scratch.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-layout-"));
  scratch.push(project);
  const config = defineConfig(
    {
      embeddings: { provider: "disabled" },
      sqlite: { driver: "bun" },
      sync: {
        watch: false,
        rescanIntervalMs: 0,
        allowedSymlinkRoots: storageSymlinkRoots(project),
        confineSourceDirectories: true,
      },
    },
    project,
  );
  return { project, config, state: path.join(project, ".local") };
}

test("a fresh default vault persists native objects under their subsystems and reopens one identity", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  for (const [directory, target] of [
    ["memories", ".memory/.objects/memories"],
    ["work-items", ".tasks/work-items"],
    ["task-queues", ".tasks/task-queues"],
    ["safe-portfolios", ".safe/safe-portfolios"],
  ] as const) {
    const link = path.join(config.root, directory);
    expect(path.isAbsolute(await readlink(link))).toBe(false);
    expect(await realpath(link)).toBe(await realpath(path.join(state, target)));
  }
  const item = sampleData.find((record) => record.type === "work_item");
  if (!item) throw new Error("Missing sample work item");
  const open = () => createFramework({ baseDirectory: project, config });
  const writer = await open();
  try {
    await writer.create(item.type, item.object, item.body);
  } finally {
    await writer.close();
  }
  expect(await readFile(path.join(state, ".tasks/work-items/example-work.md"), "utf8")).toContain(
    item.body.trim(),
  );
  await ensureSubsystemLayout(project, config);
  const reader = await open();
  try {
    expect((await reader.get(item.type, item.object.id)).body).toContain(item.body.trim());
  } finally {
    await reader.close();
  }
  await unlink(path.join(config.root, "work-items"));
  await expect(ensureSubsystemLayout(project, config)).rejects.toThrow();
});

test("an existing managed vault gains native planning directories additively and idempotently", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  const planningDirectories = [
    "planning-scopes",
    "planning-phases",
    "planning-milestones",
    "planning-sync-points",
  ] as const;
  // Simulate a vault published before native planning directories existed.
  for (const directory of planningDirectories) {
    await unlink(path.join(config.root, directory));
    await rm(path.join(state, ".tasks", directory), { recursive: true, force: true });
  }
  await ensureSubsystemLayout(project, config);
  for (const directory of planningDirectories) {
    expect(await realpath(path.join(config.root, directory))).toBe(
      await realpath(path.join(state, ".tasks", directory)),
    );
  }
  await ensureSubsystemLayout(project, config);
  // A wrong-target planning symlink still hard-fails instead of being repaired.
  const scopes = path.join(config.root, "planning-scopes");
  await unlink(scopes);
  await symlink(path.join(state, ".memory/.objects/memories"), scopes);
  await expect(ensureSubsystemLayout(project, config)).rejects.toThrow(/incorrect owner/);
});

test("additive adoption accepts empty and initializer-marked dirs but rejects unrelated populated dirs", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  const link = path.join(config.root, "planning-scopes");
  const target = path.join(state, ".tasks", "planning-scopes");
  const marker = path.join(target, ".structree-layout-owner");

  // An empty pre-existing directory at the additive route is adopted and stamped.
  await unlink(link);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  await ensureSubsystemLayout(project, config);
  expect(await realpath(link)).toBe(await realpath(target));
  expect(await readFile(marker, "utf8")).toContain("planning-scopes");

  // A populated directory carrying the initializer marker is adopted as owned.
  await writeFile(path.join(target, "kept.txt"), "keep");
  await unlink(link);
  await ensureSubsystemLayout(project, config);
  expect(await realpath(link)).toBe(await realpath(target));
  expect(await readFile(path.join(target, "kept.txt"), "utf8")).toBe("keep");

  // A populated directory without the marker is never adopted.
  await unlink(link);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  await writeFile(path.join(target, "kept.txt"), "keep");
  await expect(ensureSubsystemLayout(project, config)).rejects.toThrow(/incorrect owner/);
  await expect(ensureSubsystemLayout(project, config)).rejects.toThrow(
    /move its contents aside or remove them/,
  );
  await expect(lstat(link)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(path.join(target, "kept.txt"), "utf8")).toBe("keep");
});

test("pre-existing real or linked vaults and custom roots are not initialized or migrated", async () => {
  const { project, state, config } = await fixture();
  await ensureSubsystemLayout(project, { ...config, root: path.join(project, "custom") });
  await expect(lstat(state)).rejects.toMatchObject({ code: "ENOENT" });
  await mkdir(config.root, { recursive: true });
  await ensureSubsystemLayout(project, config);
  await expect(lstat(path.join(config.root, "work-items"))).rejects.toMatchObject({
    code: "ENOENT",
  });
  await rm(config.root, { recursive: true });
  const legacy = path.join(project, "archived-storage");
  await mkdir(legacy);
  await symlink(legacy, config.root);
  await ensureSubsystemLayout(project, config);
  expect(await readlink(config.root)).toBe(legacy);
  await expect(lstat(path.join(state, ".tasks"))).rejects.toMatchObject({ code: "ENOENT" });
});

test("ambiguous native peer data is rejected before publishing a new vault", async () => {
  const { project, state, config } = await fixture();
  const occupied = path.join(state, ".progress/.objects/work-items");
  await mkdir(occupied, { recursive: true });
  await writeFile(path.join(occupied, "prior.md"), "keep");
  await expect(ensureSubsystemLayout(project, config)).rejects.toThrow();
  expect(await readFile(path.join(occupied, "prior.md"), "utf8")).toBe("keep");
  await expect(lstat(config.root)).rejects.toMatchObject({ code: "ENOENT" });
});

test("mixed hosts use canonical owner routes only with per-source confinement", async () => {
  const { project, config, state } = await fixture();
  const mixedConfig = {
    ...config,
    memoryFiles: { enabled: true },
    progressFiles: { enabled: true },
  };
  await ensureSubsystemLayout(project, mixedConfig);
  expect(await realpath(path.join(config.root, "work-items"))).toBe(
    path.join(state, ".tasks/work-items"),
  );
  expect(await realpath(path.join(config.root, "safe-portfolios"))).toBe(
    path.join(state, ".safe/safe-portfolios"),
  );
  expect(await lstat(path.join(state, ".subsystem-layout-v2/ready"))).toBeDefined();
  await expect(
    ensureSubsystemLayout(project, {
      ...mixedConfig,
      sync: { ...config.sync, confineSourceDirectories: false },
    }),
  ).rejects.toThrow(/file backend/);
});

test("concurrent creation has one layout, and an interrupted claim never becomes a legacy vault", async () => {
  const { project, config } = await fixture();
  const attempts = await Promise.allSettled([
    ensureSubsystemLayout(project, config),
    ensureSubsystemLayout(project, config),
  ]);
  expect(attempts.some((result) => result.status === "fulfilled")).toBe(true);
  await ensureSubsystemLayout(project, config);
  const interrupted = await fixture();
  await mkdir(path.join(interrupted.state, ".subsystem-layout-v1"), { recursive: true });
  await mkdir(interrupted.config.root);
  await expect(ensureSubsystemLayout(interrupted.project, interrupted.config)).rejects.toThrow(
    /incomplete/,
  );
  await expect(lstat(path.join(interrupted.config.root, "memories"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

test("file backends exclude and cannot address the reserved native subtree, even through an alias", async () => {
  const { state, project } = await fixture();
  for (const owner of [".memory", ".progress"]) {
    const root = path.join(state, owner);
    const reserved = path.join(root, ".objects");
    await mkdir(reserved, { recursive: true });
    await writeFile(path.join(reserved, "source.md"), "kept");
    await symlink(".objects", path.join(root, "alias"));
    for (const alias of [".objects", "alias"]) {
      await expect(confinedRead(root, `${alias}/source.md`, 256, project)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      await expect(confinedMkdir(root, [alias, "sub"], project)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      await expect(
        writeStorageFileAtomic(path.join(root, alias, "source.md"), "forbidden", project),
      ).rejects.toMatchObject({ code: "UNSAFE_PATH" });
    }
    expect(
      (
        await scanStorageDocuments({
          root,
          projectRoot: project,
          maxFileBytes: 256,
          maxScanDepth: 5,
          maxScanFiles: 10,
          maxScanBytes: 1024,
        })
      ).files,
    ).toEqual([]);
    expect(await readFile(path.join(reserved, "source.md"), "utf8")).toBe("kept");
  }
});
