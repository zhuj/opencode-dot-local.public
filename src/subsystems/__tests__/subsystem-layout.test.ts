import { afterEach, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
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

test("native collections use direct directories and reopen one identity", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  expect(config.root).toBe(path.join(state, "objects"));
  for (const directory of ["memories", "work-items", "task-queues", "safe-portfolios"]) {
    expect((await lstat(path.join(config.root, directory))).isDirectory()).toBe(true);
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
  expect(await readFile(path.join(state, "objects/work-items/example-work.md"), "utf8")).toContain(
    item.body.trim(),
  );
  await ensureSubsystemLayout(project, config);
  const reader = await open();
  try {
    expect((await reader.get(item.type, item.object.id)).body).toContain(item.body.trim());
  } finally {
    await reader.close();
  }
});

test("writable startup refuses v2 instead of creating a second empty vault", async () => {
  for (const name of [
    ".structree/projects/kept.md",
    ".diagram/.local.yaml",
    ".tasks/work-items/kept.md",
  ]) {
    const { project, config, state } = await fixture();
    const old = path.join(state, name);
    await mkdir(path.dirname(old), { recursive: true });
    await writeFile(old, "original");
    await expect(ensureSubsystemLayout(project, config)).rejects.toThrow(/offline migration/);
    expect(await readFile(old, "utf8")).toBe("original");
    await expect(lstat(config.root)).rejects.toMatchObject({ code: "ENOENT" });
  }
});

test("writable startup refuses an explicitly configured legacy project root", async () => {
  const { project, config, state } = await fixture();
  const root = path.join(state, ".structree");
  await mkdir(root, { recursive: true });
  const record = path.join(root, "kept.md");
  await writeFile(record, "original");

  await expect(ensureSubsystemLayout(project, { ...config, root })).rejects.toMatchObject({
    code: "CONFIG",
    message: expect.stringContaining("offline migration"),
  });
  expect(await readFile(record, "utf8")).toBe("original");
  await expect(lstat(config.root)).rejects.toMatchObject({ code: "ENOENT" });
});

test("concurrent setup retains existing records and leaves custom roots alone", async () => {
  const { project, config, state } = await fixture();
  await Promise.all([
    ensureSubsystemLayout(project, config),
    ensureSubsystemLayout(project, config),
  ]);
  const file = path.join(config.root, "memories", "kept.md");
  await writeFile(file, "kept");
  await ensureSubsystemLayout(project, config);
  expect(await readFile(file, "utf8")).toBe("kept");
  const custom = path.join(project, "custom");
  await ensureSubsystemLayout(project, { ...config, root: custom });
  await expect(lstat(custom)).rejects.toMatchObject({ code: "ENOENT" });
  for (const old of [".structree", ".tasks", ".safe", ".subsystem-layout-v2"]) {
    await expect(lstat(path.join(state, old))).rejects.toMatchObject({ code: "ENOENT" });
  }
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
