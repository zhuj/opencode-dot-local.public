import { afterEach, expect, test } from "bun:test";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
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
import { domainSourceDirectories, relationAnnotationDirectory } from "../domain-objects/storage.ts";
import { confinedRead, writeStorageFileAtomic } from "../file-storage.ts";
import { ensureSubsystemLayout } from "../layout.ts";

const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(scratch.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function fixture() {
  const project = await mkdtemp(path.join(tmpdir(), "canonical-layout-"));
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

test("all domain and shared collections are direct, with no generated aliases", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  const sources = domainSourceDirectories.map(([directory]) => directory);
  for (const source of [...sources, relationAnnotationDirectory]) {
    const directory = path.join(state, source);
    expect(source).toStartWith("objects/graph/");
    expect((await lstat(directory)).isDirectory()).toBe(true);
    expect(await realpath(directory)).toBe(directory);
  }
  expect(await readdir(config.root)).not.toContain(".domains");
  expect(await readdir(state)).not.toContain(".archimate");
});

test("initialization rejects redirected native and graph paths without writing to the target", async () => {
  for (const relative of ["memories", "graph", "graph/archimate", "graph/archimate/nodes"]) {
    const { project, config } = await fixture();
    const link = path.join(config.root, relative);
    const elsewhere = path.join(project, "elsewhere");
    await mkdir(elsewhere);
    await mkdir(path.dirname(link), { recursive: true });
    await symlink(elsewhere, link);
    await expect(ensureSubsystemLayout(project, config)).rejects.toThrow();
    expect(await readdir(elsewhere)).toEqual([]);
  }
});

test("mixed managed native writers cannot read or update private file records through a descendant alias", async () => {
  const { project, config, state } = await fixture();
  const mixed = { ...config, memoryFiles: { enabled: true }, progressFiles: { enabled: true } };
  const framework = await createFramework({ baseDirectory: project, config: mixed });
  try {
    const sample = sampleData.find((record) => record.type === "work_item");
    if (!sample) throw new Error("Missing sample work item");
    const original = await framework.create(sample.type, sample.object, sample.body);
    const isolated = path.join(state, ".progress/private.md");
    await mkdir(path.dirname(isolated), { recursive: true });
    await writeFile(isolated, await readFile(path.join(config.root, original.path), "utf8"));
    await symlink(isolated, path.join(state, "objects/work-items/private.md"));
    await expect(
      framework.create(sample.type, { ...sample.object, id: "other-work" }, "wrong"),
    ).rejects.toMatchObject({ code: "SOURCE_CONFLICT" });
    expect(await readFile(isolated, "utf8")).toContain(sample.body.trim());
    const graph = await framework.sourceGraph();
    expect(graph.issues.some((issue) => issue.code === "PATH")).toBe(true);
  } finally {
    await framework.close();
  }
});

test("memory and progress file writers cannot adopt native or domain sources through aliases", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  for (const owner of [
    "objects/work-items",
    "objects/safe-portfolios",
    "objects/graph/archimate/nodes",
    "objects/graph/shared/edges",
  ]) {
    const target = path.join(state, owner, "kept.md");
    await writeFile(target, "semantic owner");
    for (const scope of [".memory", ".progress"]) {
      const fileRoot = path.join(state, scope);
      await mkdir(fileRoot, { recursive: true });
      const alias = path.join(fileRoot, "semantic.md");
      await symlink(target, alias);
      await expect(confinedRead(fileRoot, "semantic.md", 256, project)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      await expect(writeStorageFileAtomic(alias, "wrong", project)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      await unlink(alias);
    }
    expect(await readFile(target, "utf8")).toBe("semantic owner");
  }
});
