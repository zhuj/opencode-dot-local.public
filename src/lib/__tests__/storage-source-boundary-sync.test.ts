import { afterEach, expect, test } from "bun:test";
import { link, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { assertDatabaseSourcesDisjointSync } from "../storage-source-boundary-sync.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function fixture() {
  const root = await mkdtemp(path.join(await realpath(tmpdir()), "source-cache-boundary-"));
  directories.push(root);
  const source = path.join(root, "source");
  const storage = path.join(root, "storage");
  await mkdir(source);
  await mkdir(storage);
  return { root, source, storage, database: path.join(storage, "index.sqlite") };
}

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  test(`rejects an authored file alias to a database${suffix || " file"} using only metadata`, async () => {
    const { root, source, database } = await fixture();
    const target = `${database}${suffix}`;
    await writeFile(target, "");
    await symlink(target, path.join(source, "authored.md"));
    expect(() => assertDatabaseSourcesDisjointSync(source, [database], [root])).toThrow(
      /overlap an authoritative Markdown source/,
    );
    expect(await readFile(target, "utf8")).toBe("");
  });
}

test("rejects hard-linked source files even when their canonical paths differ", async () => {
  const { root, source, database } = await fixture();
  await writeFile(database, "");
  await link(database, path.join(source, "same-inode.md"));
  expect(() => assertDatabaseSourcesDisjointSync(source, [database], [root])).toThrow(/overlap/);
});

test("recognizes dangling authored link chains before SQLite creates their destination", async () => {
  const { root, source, storage, database } = await fixture();
  const intermediate = path.join(storage, "intermediate");
  await symlink(database, intermediate);
  await symlink(intermediate, path.join(source, "future.md"));
  expect(() => assertDatabaseSourcesDisjointSync(source, [database], [root])).toThrow(/overlap/);
  await expect(readFile(database)).rejects.toMatchObject({ code: "ENOENT" });
});

test("resolves missing directory-prefix aliases before SQLite can make them authored source files", async () => {
  const { root, source, storage } = await fixture();
  const targetDirectory = path.join(storage, "new-cache");
  const database = path.join(targetDirectory, "cache.sqlite");
  await symlink(targetDirectory, path.join(storage, "alias"));
  await symlink(path.join(storage, "alias/cache.sqlite"), path.join(source, "future.md"));
  expect(() => assertDatabaseSourcesDisjointSync(source, [database], [root])).toThrow(/overlap/);
  await expect(readFile(database)).rejects.toMatchObject({ code: "ENOENT" });
});

test("checks nested directory aliases without rejecting safe colocated files or cycling", async () => {
  const { root, source, storage, database } = await fixture();
  await writeFile(path.join(storage, "safe.md"), "Authored text.");
  await symlink(storage, path.join(source, "nested"));
  await symlink(source, path.join(storage, "loop"));
  expect(() => assertDatabaseSourcesDisjointSync(source, [database], [root])).not.toThrow();
  await symlink(database, path.join(storage, "collision.md"));
  expect(() => assertDatabaseSourcesDisjointSync(source, [database], [root])).toThrow(/overlap/);
});

test("does not reject unrelated unresolved links or a regular hidden coordinator", async () => {
  const { root, source, database } = await fixture();
  await symlink(path.join(root, "missing"), path.join(source, "unrelated.md"));
  const coordinator = path.join(source, ".coordinator.sqlite");
  await writeFile(coordinator, "");
  expect(() =>
    assertDatabaseSourcesDisjointSync(source, [database, coordinator], [root]),
  ).not.toThrow();
});
