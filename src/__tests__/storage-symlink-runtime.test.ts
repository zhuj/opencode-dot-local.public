import { afterEach, describe, expect, test } from "bun:test";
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
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../test/helpers/isolated-home.ts";
import { createFramework } from "../framework.ts";
import { defineConfig } from "../lib/config.ts";
import { FileStore } from "../lib/filesystem.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import { createSourceAccess } from "../lib/source-access/index.ts";
import { coreDefinitions } from "../registry.ts";
import { storageSymlinkRoots } from "../storage-paths.ts";
import { collectDeletedObjects } from "../subsystems/workflows/object-gc.ts";

const directories: string[] = [];
const resources: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  await Promise.allSettled(resources.splice(0).map((resource) => resource.close()));
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function directory(base: string, label: string): Promise<string> {
  const created = await realpath(await mkdtemp(path.join(base, label)));
  directories.push(created);
  return created;
}

const definitions = coreDefinitions.filter((definition) => definition.name === "project");
const object = {
  id: "linked-project",
  name: "linked-project",
  title: "Relocated project",
  description: "Shared home storage",
  createdAt: new Date("2026-11-12T12:00:00Z"),
  updatedAt: new Date("2026-11-12T12:00:00Z"),
  retiredAt: null,
  tags: {},
  metadata: {},
  relations: { partOf: null },
};

async function framework(project: string) {
  const opened = await createFramework({
    baseDirectory: project,
    definitions,
    config: {
      sqlite: { driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
      writes: { checksumGuard: true },
    },
  });
  resources.push(opened);
  return opened;
}

describe("home-contained structured storage", () => {
  for (const database of ["cache", "coordination"] as const) {
    for (const suffix of ["", "-wal", "-shm", "-journal"]) {
      test(`rejects an authored source alias to the ${database} database${suffix || " main file"} before SQLite writes`, async () => {
        const project = await directory(tmpdir(), "storage-project-");
        const storage = await directory(homedir(), "storage-alias-");
        const sources = path.join(project, ".local", ".structree", "projects");
        await mkdir(sources, { recursive: true });
        await symlink(storage, path.join(project, ".local", ".cache"));
        const targetName = `${database === "cache" ? "index.sqlite" : "lock.sqlite"}${suffix}`;
        const target = path.join(storage, targetName);
        await writeFile(target, "");
        await symlink(target, path.join(sources, "authored.md"));
        await expect(
          createFramework({
            baseDirectory: project,
            definitions,
            config: {
              sqlite: { driver: "bun", lockPath: ".local/.cache/lock.sqlite" },
              embeddings: { provider: "disabled" },
              sync: { watch: false, rescanIntervalMs: 0 },
            },
          }),
        ).rejects.toMatchObject({ code: "CONFIG" });
        expect((await readFile(target)).byteLength).toBe(0);
        expect(await readdir(storage)).toEqual([targetName]);
        expect((await lstat(path.join(sources, "authored.md"))).isSymbolicLink()).toBe(true);
      });
    }
  }

  test("rejects a dangling authored alias before creating its configured database target", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const storage = await directory(homedir(), "storage-alias-");
    const sources = path.join(project, ".local", ".structree", "projects");
    await mkdir(sources, { recursive: true });
    await symlink(storage, path.join(project, ".local", ".cache"));
    await symlink(path.join(storage, "index.sqlite"), path.join(sources, "authored.md"));
    await expect(framework(project)).rejects.toMatchObject({ code: "CONFIG" });
    expect(await readdir(storage)).toEqual([]);
  });

  test("rejects an authored database alias through a dangling directory link before creating its parent", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const storage = await directory(homedir(), "storage-alias-");
    const sources = path.join(project, ".local", ".structree", "projects");
    const destination = path.join(storage, "future-cache");
    await mkdir(sources, { recursive: true });
    await symlink(destination, path.join(storage, "alias"));
    await symlink(path.join(storage, "alias", "index.sqlite"), path.join(sources, "authored.md"));
    await expect(
      createFramework({
        baseDirectory: project,
        definitions,
        config: {
          sqlite: { path: path.join(destination, "index.sqlite"), driver: "bun" },
          embeddings: { provider: "disabled" },
          sync: { watch: false, rescanIntervalMs: 0 },
        },
      }),
    ).rejects.toMatchObject({ code: "CONFIG" });
    expect(await readdir(storage)).toEqual(["alias"]);
    await expect(lstat(destination)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("whole local-state relocation supports guarded CRUD and source-only reads with logical paths", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const storage = await directory(homedir(), "storage-home-");
    await symlink(storage, path.join(project, ".local"));
    const writer = await framework(project);
    const created = await writer.create("project", object, "Original body");
    expect(created.path).toBe("projects/linked-project.md");
    expect(await readFile(path.join(storage, ".structree", created.path), "utf8")).toContain(
      "Original body",
    );
    const updated = await writer.update(
      "project",
      object.id,
      object,
      "Updated body",
      created.checksum,
    );
    await expect(
      writer.update("project", object.id, object, "Stale body", created.checksum),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
    expect((await writer.list("project")).objects.map((entry) => entry.path)).toEqual([
      created.path,
    ]);
    const config = writer.config;
    await writer.close();
    const source = await createSourceAccess({ config, definitions });
    resources.push(source);
    expect((await source.get("project", object.id)).body).toBe("Updated body");
    expect((await source.get("project", object.id)).checksum).toBe(updated.checksum);
    await source.close();
    const deleting = await framework(project);
    await deleting.delete("project", object.id, updated.checksum);
    const physicalSource = path.join(storage, ".structree", created.path);
    expect((await lstat(physicalSource)).isFile()).toBe(true);
    const readOnly = await createSourceAccess({ config, definitions });
    resources.push(readOnly);
    await expect(readOnly.get("project", object.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await readOnly.list("project", { visibility: "hidden" })).objects[0]?.path).toBe(
      created.path,
    );
    await readOnly.close();
    expect(
      await collectDeletedObjects(deleting, {
        enabled: true,
        retentionDays: 7,
        now: new Date(Date.now() + 8 * 86_400_000),
      }),
    ).toBe(1);
    await expect(lstat(physicalSource)).rejects.toMatchObject({ code: "ENOENT" });
    expect((await lstat(path.join(project, ".local"))).isSymbolicLink()).toBe(true);
  });

  test("a relocated registered type directory stays addressable beneath the logical vault", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const storage = await directory(homedir(), "storage-type-");
    await mkdir(path.join(project, ".local", ".structree"), { recursive: true });
    await symlink(storage, path.join(project, ".local", ".structree", "projects"));
    const writer = await framework(project);
    const created = await writer.create("project", object, "Type directory body");
    expect((await writer.get("project", object.id)).path).toBe(created.path);
    expect(await readFile(path.join(storage, "linked-project.md"), "utf8")).toContain(
      "Type directory body",
    );
    expect((await writer.list("project")).total).toBe(1);
  });

  isolatedHomeTest(
    import.meta.path,
    "a rejected source link cannot create a derived cache",
    async () => {
      const project = await directory(tmpdir(), "storage-project-");
      const outside = await directory(tmpdir(), "storage-outside-");
      await mkdir(path.join(project, ".local"));
      await symlink(outside, path.join(project, ".local", ".structree"));
      await expect(framework(project)).rejects.toMatchObject({ code: "PATH" });
      expect(await readdir(outside)).toEqual([]);
      await expect(lstat(path.join(project, ".local", ".cache"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );

  isolatedHomeTest(
    import.meta.path,
    "a rejected cache link cannot create source or external cache files",
    async () => {
      const project = await directory(tmpdir(), "storage-project-");
      const outside = await directory(tmpdir(), "storage-outside-");
      await mkdir(path.join(project, ".local"));
      await symlink(outside, path.join(project, ".local", ".cache"));
      await expect(framework(project)).rejects.toMatchObject({ code: "PATH" });
      expect(await readdir(outside)).toEqual([]);
      await expect(lstat(path.join(project, ".local", ".structree"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );

  test("cache/source aliases are rejected after physical path resolution", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const storage = await directory(homedir(), "storage-overlap-");
    await mkdir(path.join(project, ".local"));
    await symlink(storage, path.join(project, ".local", ".structree"));
    await symlink(storage, path.join(project, ".local", ".cache"));
    await expect(framework(project)).rejects.toMatchObject({ code: "CONFIG" });
    expect(await readdir(storage)).toEqual([]);
  });

  test("a retargeted lock route cannot split source coordination across two live sessions", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const first = await directory(homedir(), "storage-lock-a-");
    const second = await directory(homedir(), "storage-lock-b-");
    const route = path.join(project, "cache");
    await symlink(first, route);
    const config = defineConfig(
      {
        root: "objects",
        sqlite: { path: "cache/index.sqlite", lockPath: "cache/lock.sqlite", driver: "bun" },
        embeddings: { provider: "disabled" },
        sync: {
          watch: false,
          lockTimeoutMs: 100,
          allowedSymlinkRoots: storageSymlinkRoots(project),
        },
      },
      project,
    );
    const a = new FileStore(new ObjectRegistry(definitions), config);
    resources.push(a);
    await a.initialize();
    await expect(
      a.withProcessLock(async () => {
        const staged = await a.files.stage("projects/after-retarget.md", "Must not publish");
        try {
          await unlink(route);
          await symlink(second, route);
          await a.files.publish(staged, { expectedChecksum: null });
        } finally {
          await staged.cleanup();
        }
      }),
    ).rejects.toMatchObject({ code: "PATH" });
    await expect(
      lstat(path.join(project, "objects", "projects", "after-retarget.md")),
    ).rejects.toMatchObject({ code: "ENOENT" });
    const b = new FileStore(new ObjectRegistry(definitions), config);
    resources.push(b);
    await b.initialize();
    let firstEntered = false;
    await expect(
      a.withProcessLock(async () => {
        firstEntered = true;
        return b.withProcessLock(async () => true);
      }),
    ).rejects.toMatchObject({ code: "PATH" });
    expect(firstEntered).toBe(false);
    expect(await b.withProcessLock(async () => "current session")).toBe("current session");
    await unlink(path.join(second, "lock.sqlite"));
    await writeFile(path.join(second, "lock.sqlite"), "replacement inode");
    await expect(b.withProcessLock(async () => true)).rejects.toMatchObject({ code: "PATH" });
  });

  test("a running framework rejects a retargeted cache before returning stale results or mutating source", async () => {
    const project = await directory(tmpdir(), "storage-project-");
    const first = await directory(homedir(), "storage-cache-a-");
    const second = await directory(homedir(), "storage-cache-b-");
    await mkdir(path.join(project, ".local"));
    const route = path.join(project, ".local", ".cache");
    await symlink(first, route);
    const writer = await framework(project);
    await unlink(route);
    await symlink(second, route);
    expect(() => writer.status()).toThrow("route changed");
    await expect(writer.search({ query: "project", mode: "fulltext" })).rejects.toMatchObject({
      code: "PATH",
    });
    await expect(writer.create("project", object, "Must not publish")).rejects.toMatchObject({
      code: "PATH",
    });
    await expect(
      lstat(path.join(project, ".local", ".structree", "projects", "linked-project.md")),
    ).rejects.toMatchObject({ code: "ENOENT" });
    const reopened = await framework(project);
    expect((await reopened.create("project", object, "New route")).body).toBe("New route");
  });
});
