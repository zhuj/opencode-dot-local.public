import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../test/helpers/isolated-home.ts";
import { loadConfig, loadDefaultConfig } from "../config.ts";
import { loadConfig as loadLibraryConfig } from "../lib/config.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })));
});

describe("application configuration boundary", () => {
  test("all shipped configurations retain the file subsystem sections", async () => {
    for (const name of ["object-mcp.config.json", "examples/fulltext.config.json"]) {
      const file = path.resolve(import.meta.dir, "../..", name);
      const config = await loadConfig(file, { localConfigFile: null });
      expect(config).toMatchObject({
        memoryFiles: { enabled: true },
        progressFiles: { enabled: true },
      });
      await expect(loadLibraryConfig(file, { localConfigFile: null })).rejects.toMatchObject({
        code: "CONFIG",
      });
    }
  });

  test("built-in defaults enable file progress without opting into file memory", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "dot-local-config-"));
    directories.push(directory);

    const config = await loadDefaultConfig({ projectRoot: directory });

    expect(config).toMatchObject({ progressFiles: { enabled: true } });
    expect(config).not.toHaveProperty("memoryFiles");
  });

  test("local overrides work without a JSON config while extra application sections survive", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "dot-local-config-"));
    directories.push(directory);
    await mkdir(path.join(directory, ".local"));
    await writeFile(
      path.join(directory, ".local/.config.yaml"),
      "memoryFiles:\n  enabled: true\nprogressFiles:\n  enabled: false\ncustom:\n  enabled: true\n",
    );
    const config = await loadDefaultConfig({
      projectRoot: directory,
      passthroughSections: ["custom"],
    });
    expect(config).toMatchObject({
      memoryFiles: { enabled: true },
      progressFiles: { enabled: false },
      custom: { enabled: true },
    });
  });

  test("loads a home-relocated local override relative to the project and fixes the app boundary", async () => {
    const project = await mkdtemp(path.join(tmpdir(), "dot-local-config-project-"));
    const relocated = await mkdtemp(path.join(homedir(), ".dot-local-config-storage-"));
    directories.push(project, relocated);
    await symlink(relocated, path.join(project, ".local"));
    await writeFile(
      path.join(relocated, ".config.yaml"),
      "root: .local/objects\nembeddings:\n  provider: disabled\nsync:\n  allowedSymlinkRoots: ['/']\n",
    );
    const config = await loadDefaultConfig({ projectRoot: project });
    expect(config.root).toBe(path.join(project, ".local/objects"));
    expect(config.sync.allowedSymlinkRoots).toEqual([project, homedir()]);
    expect(config.embeddings.provider).toBe("disabled");
  });

  isolatedHomeTest(
    import.meta.path,
    "rejects local config routing outside both project and home",
    async () => {
      const project = await mkdtemp(path.join(tmpdir(), "dot-local-config-project-"));
      const outside = await mkdtemp(path.join(tmpdir(), "dot-local-config-outside-"));
      directories.push(project, outside);
      await writeFile(path.join(outside, ".config.yaml"), "embeddings:\n  provider: disabled\n");
      await symlink(outside, path.join(project, ".local"));
      await expect(loadDefaultConfig({ projectRoot: project })).rejects.toMatchObject({
        code: "PATH",
      });
    },
  );
});
