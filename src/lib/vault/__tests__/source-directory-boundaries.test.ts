import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checksum } from "../checksums.ts";
import { ConfinedFilesystem } from "../confined-filesystem.ts";

const roots: string[] = [];
const opened: ConfinedFilesystem[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((files) => files.close()));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture(confinement: "auto" | "portable") {
  const root = await mkdtemp(path.join(tmpdir(), "source-boundary-"));
  roots.push(root);
  const vault = path.join(root, "vault");
  const owner = path.join(root, "owner");
  const other = path.join(root, "other");
  await Promise.all([vault, owner, other].map((directory) => mkdir(directory)));
  await symlink("../owner", path.join(vault, "records"));
  const files = new ConfinedFilesystem(vault, {
    allowedSymlinkRoots: [root],
    confinedDirectories: ["records"],
    confinement,
  });
  opened.push(files);
  return { root, vault, owner, other, files };
}

for (const confinement of ["auto", "portable"] as const) {
  test(`${confinement}: source routes allow same-owner descendants and preserve the canonical file`, async () => {
    const { files, owner } = await fixture(confinement);
    await mkdir(path.join(owner, "nested"));
    await symlink("nested", path.join(owner, "alias"));
    await files.write("records/alias/a.md", "first", { expectedChecksum: null });
    await files.write("records/alias/a.md", "second", { expectedChecksum: checksum("first") });
    expect(await readFile(path.join(owner, "nested/a.md"), "utf8")).toBe("second");
    expect(await files.readText("records/alias/a.md")).toBe("second");
    await files.renameBasename("records/alias/a.md", "b.md", checksum("second"));
    await files.delete("records/alias/b.md", checksum("second"));
    expect((await files.walk("records")).files).toEqual([]);
  });

  test(`${confinement}: directory and file aliases cannot escape an admitted source owner`, async () => {
    const { files, owner, other } = await fixture(confinement);
    await writeFile(path.join(other, "private.md"), "separate-owner");
    await symlink("../other", path.join(owner, "escape"));
    await symlink("../other/private.md", path.join(owner, "file.md"));
    for (const relative of ["records/escape/private.md", "records/file.md"]) {
      await expect(files.readText(relative)).rejects.toMatchObject({ code: "PATH" });
      await expect(
        files.write(relative, "wrong", { expectedChecksum: checksum("separate-owner") }),
      ).rejects.toMatchObject({ code: "PATH" });
      await expect(
        files.renameBasename(relative, "renamed.md", checksum("separate-owner")),
      ).rejects.toMatchObject({ code: "PATH" });
      await expect(files.delete(relative, checksum("separate-owner"))).rejects.toMatchObject({
        code: "PATH",
      });
    }
    const scan = await files.walk();
    expect(scan.complete).toBe(false);
    expect(scan.files).toEqual([]);
    expect(await readFile(path.join(other, "private.md"), "utf8")).toBe("separate-owner");
  });

  test(`${confinement}: source directory retargeting is rejected between operations and staged publication`, async () => {
    const { files, owner, vault } = await fixture(confinement);
    await files.write("records/source.md", "original", { expectedChecksum: null });
    const stage = await files.stage("records/source.md", "changed");
    await unlink(path.join(vault, "records"));
    await symlink("../other", path.join(vault, "records"));
    try {
      await expect(
        files.publish(stage, { expectedChecksum: checksum("original") }),
      ).rejects.toMatchObject({ code: "PATH" });
    } finally {
      await stage.cleanup();
    }
    await expect(
      files.write("records/new.md", "wrong", { expectedChecksum: null }),
    ).rejects.toMatchObject({ code: "PATH" });
    expect(await readFile(path.join(owner, "source.md"), "utf8")).toBe("original");
    expect((await files.walk("records")).complete).toBe(false);
  });

  test(`${confinement}: replacing the owner directory at its original path is rejected`, async () => {
    const { files, owner, root } = await fixture(confinement);
    await files.ensureDirectory("records");
    await rename(owner, path.join(root, "retained"));
    await mkdir(owner);
    await expect(
      files.write("records/new.md", "wrong", { expectedChecksum: null }),
    ).rejects.toMatchObject({ code: "PATH" });
  });
}
