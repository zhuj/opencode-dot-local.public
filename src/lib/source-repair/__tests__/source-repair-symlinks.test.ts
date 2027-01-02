import { expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { createSourceRepairSession } from "../index.ts";

test("repairs linked storage and file targets with backups and rollback, preserving authored links", async () => {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-repair-project-"));
  const relocated = await mkdtemp(path.join(homedir(), ".dot-local-repair-"));
  try {
    await mkdir(path.join(relocated, ".structree/notes"), { recursive: true });
    await writeFile(path.join(relocated, "record.md"), "before\n");
    await symlink("../../record.md", path.join(relocated, ".structree/notes/record.md"));
    await symlink(relocated, path.join(project, ".local"));
    const session = await createSourceRepairSession({
      root: path.join(project, ".local/.structree"),
      recoveryRoot: path.join(project, ".local"),
      lockPath: path.join(project, ".local/.object-mcp-lock.sqlite"),
      allowedSymlinkRoots: [project, homedir()],
      driver: "bun",
    });
    try {
      const plan = await session.planReplacement({
        sourcePath: "notes/record.md",
        payload: Buffer.from("after\n"),
      });
      expect((await session.apply(plan, { approved: true })).sourceCommitted).toBe(true);
      expect(await readFile(path.join(relocated, "record.md"), "utf8")).toBe("after\n");
      expect(await readFile(path.join(relocated, plan.backupPath), "utf8")).toBe("before\n");
      expect(
        (await lstat(path.join(relocated, ".structree/notes/record.md"))).isSymbolicLink(),
      ).toBe(true);
      await session.rollbackReplace(plan, { approved: true });
      expect(await readFile(path.join(relocated, "record.md"), "utf8")).toBe("before\n");
    } finally {
      await session.close();
    }
  } finally {
    await rm(project, { recursive: true, force: true });
    await rm(relocated, { recursive: true, force: true });
  }
});

test("an active repair session rejects a retargeted lock route before another source mutation", async () => {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-repair-project-"));
  const relocated = await mkdtemp(path.join(homedir(), ".dot-local-repair-"));
  try {
    const root = path.join(project, "vault");
    await mkdir(root);
    await mkdir(path.join(relocated, "first"));
    await mkdir(path.join(relocated, "second"));
    await symlink(path.join(relocated, "first"), path.join(project, "locks"));
    await writeFile(path.join(root, "record.md"), "before");
    const session = await createSourceRepairSession({
      root,
      driver: "bun",
      lockPath: path.join(project, "locks/coordination.sqlite"),
      allowedSymlinkRoots: [project, homedir()],
    });
    try {
      const first = await session.planReplacement({
        sourcePath: "record.md",
        payload: Buffer.from("first"),
      });
      await session.apply(first, { approved: true });
      const second = await session.planReplacement({
        sourcePath: "record.md",
        payload: Buffer.from("second"),
      });
      await unlink(path.join(project, "locks"));
      await symlink(path.join(relocated, "second"), path.join(project, "locks"));
      await expect(session.apply(second, { approved: true })).rejects.toMatchObject({
        code: "PATH",
      });
      expect(await readFile(path.join(root, "record.md"), "utf8")).toBe("first");
      await expect(lstat(path.join(relocated, "second/coordination.sqlite"))).rejects.toMatchObject(
        { code: "ENOENT" },
      );
    } finally {
      await session.close();
    }
  } finally {
    await rm(project, { recursive: true, force: true });
    await rm(relocated, { recursive: true, force: true });
  }
});

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  test(`repair refuses a coordinator${suffix || " database"} alias to an authored source before SQLite opens`, async () => {
    const project = await mkdtemp(path.join(tmpdir(), "dot-local-repair-project-"));
    const relocated = await mkdtemp(path.join(homedir(), ".dot-local-repair-"));
    try {
      const root = path.join(project, "vault");
      const database = path.join(relocated, "coordination.sqlite");
      const target = `${database}${suffix}`;
      await mkdir(root);
      await writeFile(target, "");
      await symlink(relocated, path.join(project, "locks"));
      await symlink(target, path.join(root, "record.md"));
      const session = await createSourceRepairSession({
        root,
        driver: "bun",
        lockPath: path.join(project, "locks/coordination.sqlite"),
        allowedSymlinkRoots: [project, homedir()],
      });
      try {
        const plan = await session.planReplacement({
          sourcePath: "record.md",
          payload: Buffer.from("after"),
        });
        await expect(session.apply(plan, { approved: true })).rejects.toMatchObject({
          code: "CONFIG",
        });
        expect(await readFile(target, "utf8")).toBe("");
        expect((await lstat(path.join(root, "record.md"))).isSymbolicLink()).toBe(true);
        if (suffix) await expect(lstat(database)).rejects.toMatchObject({ code: "ENOENT" });
      } finally {
        await session.close();
      }
    } finally {
      await rm(project, { recursive: true, force: true });
      await rm(relocated, { recursive: true, force: true });
    }
  });
}
