import { afterEach, expect, test } from "bun:test";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  rmdir,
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
import { confinedRead, writeStorageFileAtomic } from "../file-storage.ts";
import { domainObjectLinks, ensureDomainObjectLinks, ensureSubsystemLayout } from "../layout.ts";
import { memoryDefinitions } from "../memory/registry.ts";
import {
  progressDefinitions as allProgressDefinitions,
  taskQueueDefinition,
} from "../progress/registry.ts";
import { safeDefinitions } from "../safe/registry.ts";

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

test("every domain node and edge directory has one relative Structree alias and no private file-record alias", async () => {
  const { project, config, state } = await fixture();
  await ensureSubsystemLayout(project, config);
  for (const link of domainObjectLinks) {
    const alias = path.join(config.root, link.alias);
    const target = path.join(state, link.source);
    expect(path.isAbsolute(await readlink(alias))).toBe(false);
    expect(await realpath(alias)).toBe(target);
  }
  const archimate = path.join(state, ".archimate/nodes/example.yaml");
  await writeFile(
    archimate,
    "id: example\ntype: archimate4:applicationComponent\nlabel: Shared\nproperties: {}\n",
  );
  await ensureDomainObjectLinks(project, config);
  expect(
    await readFile(path.join(config.root, ".domains/archimate/nodes/example.yaml"), "utf8"),
  ).toBe(await readFile(archimate, "utf8"));
  expect(await readdir(path.join(config.root, ".domains"))).not.toContain("memory");
  expect(await readdir(path.join(config.root, ".domains"))).not.toContain("progress");
});

test("existing flat native sources and existing domain source bytes remain unchanged", async () => {
  const { project, config, state } = await fixture();
  const native = path.join(config.root, "work-items");
  const domain = path.join(state, ".archimate/nodes");
  await mkdir(native, { recursive: true });
  await mkdir(domain, { recursive: true });
  await writeFile(path.join(native, "prior.md"), "native stays here");
  await writeFile(path.join(domain, "prior.yaml"), "id: prior\n");
  await ensureSubsystemLayout(project, config);
  expect((await lstat(native)).isDirectory()).toBe(true);
  expect(await readFile(path.join(native, "prior.md"), "utf8")).toBe("native stays here");
  expect(await readFile(path.join(domain, "prior.yaml"), "utf8")).toBe("id: prior\n");
  expect(await realpath(path.join(config.root, ".domains/archimate/nodes"))).toBe(domain);
});

test("conflicting aliases and symlinked source owners are rejected without moving source data", async () => {
  const { project, config, state } = await fixture();
  await ensureDomainObjectLinks(project, config);
  const alias = path.join(config.root, ".domains/archimate/nodes");
  await unlink(alias);
  await symlink("../../../.planning/nodes", alias);
  await expect(ensureDomainObjectLinks(project, config)).rejects.toThrow(
    /incorrect canonical alias/,
  );
  expect(await readlink(alias)).toBe("../../../.planning/nodes");
  await unlink(alias);
  const owner = path.join(state, ".archimate/nodes");
  await rmdir(owner);
  await symlink(path.join(state, ".planning/nodes"), owner);
  await expect(ensureDomainObjectLinks(project, config)).rejects.toThrow(
    /must be a real directory/,
  );
  expect((await lstat(owner)).isSymbolicLink()).toBe(true);
});

test("v1 managed work items retain their original owner when reopened alongside file backends", async () => {
  const { project, config, state } = await fixture();
  await mkdir(path.join(state, ".subsystem-layout-v1/ready"), { recursive: true });
  await mkdir(config.root);
  for (const [owner, reserved, definitions] of [
    [".memory", true, memoryDefinitions],
    [
      ".progress",
      true,
      allProgressDefinitions.filter((definition) => definition.name !== "task_queue"),
    ],
    [".tasks", false, [taskQueueDefinition]],
    [".safe", false, safeDefinitions],
  ] as const)
    for (const definition of definitions) {
      const target = path.join(
        state,
        owner,
        ...(reserved ? [".objects"] : []),
        definition.directory,
      );
      await mkdir(target, { recursive: true });
      await symlink(
        path.relative(config.root, target),
        path.join(config.root, definition.directory),
      );
    }
  const work = path.join(state, ".progress/.objects/work-items/prior.md");
  await writeFile(work, "retained v1 source");
  const mixed = { ...config, memoryFiles: { enabled: true }, progressFiles: { enabled: true } };
  await ensureSubsystemLayout(project, mixed);
  expect(await realpath(path.join(config.root, "work-items"))).toBe(path.dirname(work));
  expect(await readFile(work, "utf8")).toBe("retained v1 source");
  await expect(lstat(path.join(state, ".tasks/work-items"))).rejects.toMatchObject({
    code: "ENOENT",
  });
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
    await symlink(isolated, path.join(state, ".tasks/work-items/private.md"));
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
    ".tasks/work-items",
    ".safe/safe-portfolios",
    ".archimate/nodes",
    ".relations/edges",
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
