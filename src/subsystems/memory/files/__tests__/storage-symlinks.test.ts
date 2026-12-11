import { afterEach, describe, expect, test } from "bun:test";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../../../../test/helpers/isolated-home.ts";
import { MemoryFilesCache } from "../cache.ts";
import { parseMemoryFilesConfig } from "../config.ts";
import {
  acquireMutationLock,
  memoryCreate,
  memoryStart,
  memoryTransition,
  releaseMutationLock,
  writeFileAtomic,
} from "../lifecycle.ts";
import { scanMemorySource } from "../records.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function directory(root = tmpdir()) {
  const result = await mkdtemp(path.join(root, "dot-local-memory-links-"));
  directories.push(result);
  return result;
}

const search = { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 };

describe("memory storage links", () => {
  for (const linked of [".local", ".local/.memory", ".local/.memory/lessons"]) {
    test(`creates, reads and transitions through ${linked} relocated inside home`, async () => {
      const project = await directory();
      const target = await directory(homedir());
      const link = path.join(project, linked);
      await mkdir(path.dirname(link), { recursive: true });
      await symlink(target, link);
      const config = parseMemoryFilesConfig({ enabled: true }, project);
      const created = await memoryCreate(config, {
        path: "lessons/nested/linked.md",
        category: "lessons",
        title: "Linked memory",
        summary: "Retain logical paths.",
      });
      const scan = await scanMemorySource(config);
      expect(scan.complete).toBe(true);
      expect(scan.documents).toHaveLength(1);
      const entry = scan.documents[0]!;
      expect(entry.relativePath).toBe(created.path);
      expect(entry.category).toBe("lessons");
      await memoryTransition(config, {
        id: created.id,
        to: "active",
        expectedChecksum: entry.checksum,
      });
      expect((await scanMemorySource(config)).documents[0]?.status).toBe("active");
      expect((await lstat(link)).isSymbolicLink()).toBe(true);
      const cache = new MemoryFilesCache(config, "bun", search);
      try {
        const refreshed = await cache.refresh({ withEmbeddings: false });
        expect(refreshed.complete).toBe(true);
      } finally {
        cache.close();
      }
    });
  }

  test("preserves home-linked record, routing index and mutation lock directory during transition", async () => {
    const project = await directory();
    const target = await directory(homedir());
    const config = parseMemoryFilesConfig({ enabled: true }, project);
    const created = await memoryCreate(config, {
      path: "lessons/linked.md",
      category: "lessons",
      title: "Record link",
      summary: "Keep the link itself.",
    });
    const recordLink = path.join(config.root, created.path);
    const indexLink = path.join(config.root, "lessons/index.md");
    const lockLink = path.join(config.root, ".locks");
    for (const [logical, name] of [
      [recordLink, "record.md"],
      [indexLink, "index.md"],
      [lockLink, "locks"],
    ] as const) {
      const physical = path.join(target, name);
      await cp(logical, physical, { recursive: true });
      await rm(logical, { recursive: true });
      await symlink(physical, logical);
    }
    const entry = (await scanMemorySource(config)).documents[0]!;
    await memoryTransition(config, {
      id: created.id,
      to: "active",
      expectedChecksum: entry.checksum,
    });
    for (const link of [recordLink, indexLink, lockLink])
      expect((await lstat(link)).isSymbolicLink()).toBe(true);
    expect(await readFile(path.join(target, "record.md"), "utf8")).toContain('status: "active"');
    expect(await readFile(path.join(target, "index.md"), "utf8")).toContain("Record link");
    await expect(
      memoryTransition(config, {
        id: created.id,
        to: "obsolete",
        expectedChecksum: entry.checksum,
      }),
    ).rejects.toMatchObject({ code: "STALE_STATE" });
  });

  isolatedHomeTest(
    import.meta.path,
    "rejects an outward home link and directory cycles without hiding safe siblings",
    async () => {
      const project = await directory();
      const home = await directory(homedir());
      const outside = await directory();
      const config = parseMemoryFilesConfig({ enabled: true }, project);
      await memoryCreate(config, {
        path: "lessons/safe.md",
        category: "lessons",
        title: "Safe",
        summary: "Visible sibling.",
      });
      await symlink(outside, path.join(home, "outward"));
      await symlink(path.join(home, "outward"), path.join(config.root, "a-outside"));
      await symlink(config.root, path.join(config.root, "lessons/loop"));
      const scan = await scanMemorySource(config);
      expect(scan.complete).toBe(false);
      expect(scan.truncated).toBe(false);
      expect(scan.documents.map((entry) => entry.relativePath)).toContain("lessons/safe.md");
      expect(scan.issues.filter((issue) => issue.code === "UNSAFE_PATH")).toHaveLength(2);
      expect(await readdir(outside)).toEqual([]);
    },
  );

  isolatedHomeTest(
    import.meta.path,
    "validates source and cache links before a synchronous cache open creates files",
    async () => {
      const project = await directory();
      const outside = await directory();
      const config = parseMemoryFilesConfig({ enabled: true }, project);
      await mkdir(path.join(project, ".local"));
      await symlink(outside, path.join(project, ".local/.cache"));
      expect(() => new MemoryFilesCache(config, "bun", search)).toThrow();
      expect(await readdir(outside)).toEqual([]);
      await rm(path.join(project, ".local/.cache"));
      await symlink(outside, config.root);
      expect(() => new MemoryFilesCache(config, "bun", search)).toThrow();
      expect(await readdir(outside)).toEqual([]);
    },
  );

  test("rejects dangling storage roots without creating a symlink target", async () => {
    const project = await directory();
    const home = await directory(homedir());
    await symlink(path.join(home, "missing"), path.join(project, ".local"));
    const config = parseMemoryFilesConfig({ enabled: true }, project);
    await expect(memoryStart(config)).rejects.toThrow();
    expect(await readdir(home)).toEqual([]);
  });
});

for (const linked of ["source", "cache"]) {
  test(`a live memory cache refuses a ${linked} route retarget instead of splitting storage`, async () => {
    const project = await directory();
    const first = await directory(homedir());
    const second = await directory(homedir());
    const config = parseMemoryFilesConfig({ enabled: true }, project);
    await mkdir(path.join(project, ".local"));
    const logical = linked === "source" ? config.root : path.dirname(config.cachePath);
    await symlink(first, logical);
    const cache = new MemoryFilesCache(config, "bun", search);
    try {
      await cache.refresh({ withEmbeddings: false });
      await unlink(logical);
      await symlink(second, logical);
      expect(() => cache.statistics()).toThrow(/route changed/);
      await expect(cache.refresh({ withEmbeddings: false })).rejects.toThrow(/route changed/);
      expect(await readdir(second)).toEqual([]);
    } finally {
      cache.close();
    }
  });
}

test("a retargeted mutation-lock directory cannot publish to the source under its old lock", async () => {
  const project = await directory();
  const first = await directory(homedir());
  const second = await directory(homedir());
  const config = parseMemoryFilesConfig({ enabled: true }, project);
  const created = await memoryCreate(config, {
    path: "lessons/guarded.md",
    category: "lessons",
    title: "Guarded",
    summary: "Keep lock routing stable.",
  });
  const logical = path.join(config.root, ".locks");
  await rm(logical, { recursive: true });
  await symlink(first, logical);
  const lock = await acquireMutationLock(config.root, undefined, project);
  try {
    const entry = (await scanMemorySource(config)).documents[0]!;
    await unlink(logical);
    await symlink(second, logical);
    await expect(
      writeFileAtomic(
        path.join(config.root, created.path),
        `${entry.raw}\nUnexpected write\n`,
        project,
        entry.checksum,
        config.maxFileBytes,
        lock.verify,
      ),
    ).rejects.toMatchObject({ code: "UNSAFE_PATH" });
    expect(await readFile(path.join(config.root, created.path), "utf8")).toBe(entry.raw);
    expect(await readdir(second)).toEqual([]);
  } finally {
    await releaseMutationLock(lock);
  }
  expect(await readdir(first)).toEqual([]);
});

test("memory cache rejects linked SQLite sidecars before initialization", async () => {
  const project = await directory();
  const outside = await directory();
  const config = parseMemoryFilesConfig({ enabled: true }, project);
  await mkdir(path.dirname(config.cachePath), { recursive: true });
  const target = path.join(outside, "sentinel");
  await writeFile(target, "Preserve me.");
  await symlink(target, `${config.cachePath}-wal`);
  expect(() => new MemoryFilesCache(config, "bun", search)).toThrow(/sidecars/);
  expect(await readFile(target, "utf8")).toBe("Preserve me.");
  await expect(lstat(config.cachePath)).rejects.toMatchObject({ code: "ENOENT" });
});

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  test(`memory cache cannot overwrite an authored alias to SQLite${suffix || " database"}`, async () => {
    const project = await directory();
    const home = await directory(homedir());
    const config = parseMemoryFilesConfig({ enabled: true }, project);
    await mkdir(path.join(config.root, "lessons"), { recursive: true });
    await symlink(home, path.dirname(config.cachePath));
    const physicalDatabase = path.join(home, path.basename(config.cachePath));
    const target = `${physicalDatabase}${suffix}`;
    await writeFile(target, "");
    const authored = path.join(config.root, "lessons/alias.md");
    await symlink(target, authored);
    expect(
      () => new MemoryFilesCache(config, "bun", { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 }),
    ).toThrow(/overlap an authoritative Markdown source/);
    expect(await readFile(authored, "utf8")).toBe("");
    expect(await readFile(target, "utf8")).toBe("");
    if (suffix) await expect(readFile(physicalDatabase)).rejects.toMatchObject({ code: "ENOENT" });
  });
}

test("memory cache rejects an authored alias through a missing directory prefix before mkdir", async () => {
  const project = await directory();
  const home = await directory(homedir());
  const config = parseMemoryFilesConfig(
    {
      enabled: true,
      cachePath: ".local/.cache/new-cache/cache.sqlite",
      cacheLockPath: ".local/.cache/new-cache/cache-lock.sqlite",
    },
    project,
  );
  const authored = path.join(config.root, "lessons/a.md");
  await mkdir(path.dirname(authored), { recursive: true });
  await symlink(home, path.join(project, ".local/.cache"));
  const targetDirectory = path.join(home, "new-cache");
  await symlink(targetDirectory, path.join(home, "alias"));
  await symlink(path.join(home, "alias/cache.sqlite"), authored);
  expect(
    () => new MemoryFilesCache(config, "bun", { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 }),
  ).toThrow(/overlap an authoritative Markdown source/);
  await expect(lstat(targetDirectory)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(readFile(authored)).rejects.toMatchObject({ code: "ENOENT" });
});
