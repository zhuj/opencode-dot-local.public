import { afterEach, expect, test } from "bun:test";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { ProgressFilesCache } from "../cache.ts";
import { parseProgressFilesConfig } from "../config.ts";
import { progressCreate, progressInterview, progressTransition } from "../lifecycle.ts";
import { scanProgressSource } from "../records.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});
async function directory(root = tmpdir()) {
  const value = await mkdtemp(path.join(root, "dot-local-progress-links-"));
  directories.push(value);
  return value;
}

for (const linked of [".local", ".local/.progress", ".local/.progress/backend"]) {
  test(`progress CRUD and cache keep logical paths through home-linked ${linked}`, async () => {
    const project = await directory();
    const target = await directory(homedir());
    const link = path.join(project, linked);
    await mkdir(path.dirname(link), { recursive: true });
    await symlink(target, link);
    const config = parseProgressFilesConfig({ enabled: true }, project);
    const created = await progressCreate(config, {
      path: "backend/service/task",
      title: "Linked progress",
    });
    const scan = await scanProgressSource(config);
    expect(scan.complete).toBe(true);
    expect(scan.documents).toHaveLength(1);
    expect(scan.documents[0]?.relativePath).toBe(created.path);
    const result = await progressTransition(config, {
      id: created.id,
      from: "active",
      to: "blocked",
      note: "Waiting for review",
      expectedChecksum: scan.documents[0]!.checksum,
    });
    expect(result.state).toBe("transitioned");
    await progressInterview(config, {
      id: created.id,
      text: "The linked source is authoritative.",
    });
    expect(await readFile(path.join(config.root, created.path), "utf8")).toContain(
      "The linked source is authoritative.",
    );
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
    const cache = new ProgressFilesCache(config, "bun", {
      fulltextWeight: 1,
      semanticWeight: 1,
      rrfK: 60,
    });
    try {
      expect((await cache.refresh({ withEmbeddings: false })).complete).toBe(true);
    } finally {
      cache.close();
    }
  });
}

test("progress transitions preserve linked record and owning index, with stale checksum rejection", async () => {
  const project = await directory();
  const target = await directory(homedir());
  const config = parseProgressFilesConfig({ enabled: true }, project);
  const created = await progressCreate(config, { path: "topic/task", title: "File links" });
  const record = path.join(config.root, created.path);
  const index = path.join(path.dirname(record), "index.md");
  for (const [logical, name] of [
    [record, "record.md"],
    [index, "index.md"],
  ] as const) {
    await cp(logical, path.join(target, name));
    await rm(logical);
    await symlink(path.join(target, name), logical);
  }
  const before = (await scanProgressSource(config)).documents[0]!;
  expect(
    (
      await progressTransition(config, {
        id: created.id,
        from: "active",
        to: "completed",
        note: "Verified",
        expectedChecksum: before.checksum,
      })
    ).state,
  ).toBe("transitioned");
  expect((await lstat(record)).isSymbolicLink()).toBe(true);
  expect((await lstat(index)).isSymbolicLink()).toBe(true);
  expect(await readFile(path.join(target, "record.md"), "utf8")).toContain("status: completed");
  expect(await readFile(path.join(target, "index.md"), "utf8")).toContain("Verified");
  await expect(
    progressTransition(config, {
      id: created.id,
      from: "active",
      to: "blocked",
      note: "Stale",
      expectedChecksum: before.checksum,
    }),
  ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
});

test("a live progress cache refuses a changed cache destination", async () => {
  const project = await directory();
  const first = await directory(homedir());
  const second = await directory(homedir());
  const config = parseProgressFilesConfig({ enabled: true }, project);
  await mkdir(path.join(project, ".local"));
  const logical = path.dirname(config.cachePath);
  await symlink(first, logical);
  const cache = new ProgressFilesCache(config, "bun", {
    fulltextWeight: 1,
    semanticWeight: 1,
    rrfK: 60,
  });
  try {
    await cache.refresh({ withEmbeddings: false });
    await unlink(logical);
    await symlink(second, logical);
    expect(() => cache.statistics()).toThrow(/route changed/);
    await expect(cache.refresh({ withEmbeddings: false })).rejects.toThrow(/route changed/);
  } finally {
    cache.close();
  }
});

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  test(`progress cache cannot overwrite an authored alias to SQLite${suffix || " database"}`, async () => {
    const project = await directory();
    const home = await directory(homedir());
    const config = parseProgressFilesConfig({ enabled: true }, project);
    await mkdir(path.join(config.root, "topic"), { recursive: true });
    await symlink(home, path.dirname(config.cachePath));
    const physicalDatabase = path.join(home, path.basename(config.cachePath));
    const target = `${physicalDatabase}${suffix}`;
    await writeFile(target, "");
    const authored = path.join(config.root, "topic/alias.md");
    await symlink(target, authored);
    expect(
      () =>
        new ProgressFilesCache(config, "bun", { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 }),
    ).toThrow(/overlap an authoritative Markdown source/);
    expect(await readFile(authored, "utf8")).toBe("");
    expect(await readFile(target, "utf8")).toBe("");
    if (suffix) await expect(readFile(physicalDatabase)).rejects.toMatchObject({ code: "ENOENT" });
  });
}

test("progress cache rejects an authored alias through a missing directory prefix before mkdir", async () => {
  const project = await directory();
  const home = await directory(homedir());
  const config = parseProgressFilesConfig(
    {
      enabled: true,
      cachePath: ".local/.cache/new-cache/cache.sqlite",
      cacheLockPath: ".local/.cache/new-cache/cache-lock.sqlite",
    },
    project,
  );
  const authored = path.join(config.root, "topic/a.md");
  await mkdir(path.dirname(authored), { recursive: true });
  await symlink(home, path.join(project, ".local/.cache"));
  const targetDirectory = path.join(home, "new-cache");
  await symlink(targetDirectory, path.join(home, "alias"));
  await symlink(path.join(home, "alias/cache.sqlite"), authored);
  expect(
    () => new ProgressFilesCache(config, "bun", { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 }),
  ).toThrow(/overlap an authoritative Markdown source/);
  await expect(lstat(targetDirectory)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(readFile(authored)).rejects.toMatchObject({ code: "ENOENT" });
});
